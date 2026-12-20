import { NextResponse } from "next/server";
import { and, eq, inArray, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { agencyInbox, interpreters, offers, requests, timesheets } from "@/db/schema";
import { stateHoursReported } from "@/lib/odhhHoursReceived";
import { srnOf } from "@/utils/statusEngine";
import { isCronAuthorized } from "@/lib/cronAuth";
import { loadCancellationRules } from "@/lib/cancellationRules";
import { getInterpreterDisplayName } from "@/lib/displayName";
import { markBillableCancelled } from "@/lib/hoursOverdue";
import { DEFAULT_CANCELLATION_RULES } from "@/lib/interpreterCancellation";
import { sendOdhhPostJobReminder } from "@/lib/jobEmails";
import { summarizeJob } from "@/lib/jobSummary";
import { odhhPostJobDue } from "@/lib/odhhPostJobReminder";
import { logError } from "@/lib/logError";

export const dynamic = "force-dynamic";

/** Only jobs that ended within this window are considered, so a first run never emails old history. */
const LOOKBACK_DAYS = Number(process.env.CRON_ODHH_LOOKBACK_DAYS) || 2;
/** Upper bound per run to stay inside serverless time limits; the rest go out on the next run. */
const MAX_PER_RUN = 50;

/**
 * ODHH post-job reminder (Vercel Cron, see vercel.json). For every ODHH job whose scheduled end has passed, emails each
 * booked interpreter once: "Post-Job Action Required" with the ODHH Assignment Report link. A booking cancelled with a billable outcome
 * gets the same reminder, worded for reporting the cancellation (lib/odhhPostJobReminder.ts).
 *
 * Skipped: cancellations that are not billable (and voided or returned jobs), other programs (Apple Health / agency), jobs whose hours are already logged in terpDESK, jobs whose
 * hours the state already has (staff marked them received, or its reports are in: lib/odhhHoursReceived.ts), and interpreters
 * already reminded for that job. Each send is claimed in the database first, so overlapping runs
 * cannot double-send; a failed send releases the claim and is retried on the next run.
 */
export async function GET(request: Request) {
  if (!isCronAuthorized(request.headers.get("authorization"))) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }

  const nowMs = Date.now();
  const earliestEndMs = nowMs - LOOKBACK_DAYS * 24 * 60 * 60 * 1000;

  try {
    // Live bookings, and cancelled ones whose cancellation is billable (reported on the same form; Option B, 2026-12-20).
    const read = await db
      .select({ requestId: offers.requestId, interpreterId: offers.interpreterId, offerStatus: offers.status, status: requests.status, canceledAt: requests.canceledAt, billingStatus: requests.billingStatus, createdAt: requests.createdAt, data: requests.data, title: requests.title })
      .from(offers)
      .innerJoin(requests, eq(offers.requestId, requests.id))
      .where(inArray(offers.status, ["accepted", "cancelled"]));
    const anyCancelled = read.some((r) => r.offerStatus === "cancelled" || Boolean(r.canceledAt));
    const booked = markBillableCancelled(read, anyCancelled ? await loadCancellationRules() : DEFAULT_CANCELLATION_RULES);
    const { jobs: due, bookedOn } = odhhPostJobDue(booked, nowMs, earliestEndMs, MAX_PER_RUN);

    let sentCount = 0;
    let skipped = 0;
    let failed = 0;
    for (const job of due) {
      // Hours already logged in terpDESK for this job: nothing to remind about.
      const [logged] = await db
        .select({ id: timesheets.id })
        .from(timesheets)
        .where(and(eq(timesheets.requestId, job.requestId), eq(timesheets.interpreterId, job.interpreterId)))
        .limit(1);
      if (logged) {
        skipped++;
        continue;
      }

      // The state already has the hours: staff marked them received, or its reports (waiting on the job, or in the Inbox with this
      // job's SRN) cover everyone booked (lib/odhhHoursReceived.ts).
      const srn = srnOf(job.row.data);
      const [inbox] = await db
        .select({ total: sql<number>`count(distinct ${agencyInbox.messageId})::int` })
        .from(agencyInbox)
        .where(and(eq(agencyInbox.outcome, "hours_report"), srn ? or(eq(agencyInbox.requestId, job.requestId), eq(agencyInbox.srn, srn)) : eq(agencyInbox.requestId, job.requestId)));
      if (stateHoursReported({ data: job.row.data, bookedCount: bookedOn.get(job.requestId) ?? 1, inboxReports: Number(inbox?.total ?? 0) })) {
        skipped++;
        continue;
      }

      const [interpreter] = await db.select({ email: interpreters.email }).from(interpreters).where(eq(interpreters.id, job.interpreterId)).limit(1);
      if (!interpreter?.email) {
        skipped++;
        continue;
      }

      // Claim first (atomic): only one run can mark this interpreter as reminded for this job.
      const claimed = (await db.execute(sql`
        UPDATE requests
        SET data = jsonb_set(coalesce(data, '{}'::jsonb), '{odhhRemindersSent}',
          coalesce(data->'odhhRemindersSent', '{}'::jsonb) || jsonb_build_object(${job.interpreterId}::text, ${new Date(nowMs).toISOString()}::text))
        WHERE id = ${job.requestId} AND NOT (coalesce(data->'odhhRemindersSent', '{}'::jsonb) ? ${job.interpreterId})
        RETURNING id
      `)) as unknown as unknown[];
      if (claimed.length === 0) {
        skipped++;
        continue;
      }

      try {
        const name = (await getInterpreterDisplayName(job.interpreterId).catch(() => null)) ?? "";
        await sendOdhhPostJobReminder({ to: interpreter.email, name, summary: summarizeJob({ id: job.requestId, ...job.row }), cancelled: job.cancelled });
        sentCount++;
      } catch {
        // Release the claim so the next run retries. Never log the error: it can echo the recipient address.
        console.error("[cron:odhh-reminders] could not send a reminder; it will be retried");
        await db.execute(sql`
          UPDATE requests SET data = jsonb_set(data, '{odhhRemindersSent}', (data->'odhhRemindersSent') - ${job.interpreterId}::text)
          WHERE id = ${job.requestId}
        `);
        failed++;
      }
    }

    return NextResponse.json({ success: true, considered: due.length, sent: sentCount, skipped, failed });
  } catch (err) {
    logError("cron:odhh-reminders", err);
    return NextResponse.json({ success: false, error: "Reminder run failed." }, { status: 500 });
  }
}
