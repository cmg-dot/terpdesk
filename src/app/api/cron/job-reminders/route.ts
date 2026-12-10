import { NextResponse } from "next/server";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { interpreters, requests } from "@/db/schema";
import { getBaseUrl } from "@/lib/baseUrl";
import { isCronAuthorized } from "@/lib/cronAuth";
import { getInterpreterDisplayName } from "@/lib/displayName";
import { checkRecipient } from "@/lib/emailGate";
import { createJobDetailsToken } from "@/lib/jobDetailsToken";
import { loadDueReminders } from "@/lib/jobReminder";
import type { DueReminder } from "@/lib/jobReminder";
import { buildJobReminderEmail } from "@/lib/jobReminderEmail";
import { summarizeJob } from "@/lib/jobSummary";
import { sendEmail } from "@/lib/timesheetEmail";
import { resolveRequestTimes } from "@/utils/timezone";

export const dynamic = "force-dynamic";
/** Up to MAX_PER_RUN emails go out one after the other; the rest go out on the next hourly run. */
export const maxDuration = 60;
const MAX_PER_RUN = 50;

/**
 * The 24-hour job reminder (Vercel Cron, hourly; see vercel.json). Every booked interpreter whose job starts within the next 24 hours
 * (booked at least a day ahead) is emailed once, through sendEmail, so EMAIL_SILENT_MODE, the per-interpreter switch and the allowlist
 * all apply. The send is claimed in `data.jobReminderSent` first, so overlapping runs cannot double-send, and the claim is released
 * unless the email actually went out, so a muted interpreter is still reminded if switched on before the job. Counts only in logs.
 */
export async function GET(request: Request) {
  if (!isCronAuthorized(request.headers.get("authorization"))) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }
  try {
    const due = await loadDueReminders(new Date());
    const counts = { sent: 0, held: 0, skipped: 0, failed: 0 };
    for (const item of due) {
      if (counts.sent + counts.failed >= MAX_PER_RUN) break;
      counts[await remind(item)]++;
    }
    console.info(`[cron:job-reminders] due=${due.length} sent=${counts.sent} held=${counts.held} skipped=${counts.skipped} failed=${counts.failed}`);
    return NextResponse.json({ success: true, due: due.length, ...counts });
  } catch (err) {
    const code = (err as { code?: string } | null)?.code ?? "unknown";
    console.error(`[cron:job-reminders] failed (code: ${code})`);
    return NextResponse.json({ success: false, error: "Cron run failed" }, { status: 500 });
  }
}

// The marker is jobReminderSent (REMINDER_MARKER in lib/jobReminder.ts), written literally so the SQL reads plainly. Its value is the start
// the reminder was for, so the claim succeeds again only when the job has moved to another time.
async function remind(item: DueReminder): Promise<"sent" | "held" | "skipped" | "failed"> {
  let person: { email: string | null; userId: string | null } | undefined;
  try {
    [person] = await db.select({ email: interpreters.email, userId: interpreters.userId }).from(interpreters).where(eq(interpreters.id, item.interpreterId)).limit(1);
    if (!person?.email) return "skipped";
    // Checked before claiming (sendEmail checks again): almost everyone is muted while only testers are switched on, and a muted booking
    // must cost no writes and never use up the run.
    if (process.env.EMAIL_SILENT_MODE === "true" || (await checkRecipient(person.email)) !== "allowed") return "held";
  } catch {
    return "failed";
  }
  const email = person.email;
  const claimed = (await db.execute(sql`
    UPDATE requests
    SET data = jsonb_set(coalesce(data, '{}'::jsonb), '{jobReminderSent}',
      coalesce(data->'jobReminderSent', '{}'::jsonb) || jsonb_build_object(${item.key}::text, ${item.startsAt}::text))
    WHERE id = ${item.requestId} AND (data->'jobReminderSent'->>${item.key}) IS DISTINCT FROM ${item.startsAt}::text
    RETURNING id
  `)) as unknown as unknown[];
  if (claimed.length === 0) return "skipped";
  const release = () => db.execute(sql`
    UPDATE requests SET data = jsonb_set(data, '{jobReminderSent}', (data->'jobReminderSent') - ${item.key}::text) WHERE id = ${item.requestId}
  `);
  try {
    const [job] = await db.select({ id: requests.id, title: requests.title, createdAt: requests.createdAt, data: requests.data }).from(requests).where(eq(requests.id, item.requestId)).limit(1);
    if (!job) {
      await release();
      return "skipped";
    }
    const name = (await getInterpreterDisplayName(item.interpreterId).catch(() => null)) ?? "";
    const message = buildJobReminderEmail({ summary: summarizeJob(job, item.position), name, jobUrl: jobLink(item, job, person.userId) });
    if ((await sendEmail(email, message.subject, message.html, message.text)) === "sent") return "sent";
    await release();
    return "held";
  } catch {
    // Never log the error: it can echo the recipient address. Released so the next run retries.
    await release().catch(() => undefined);
    return "failed";
  }
}

/** The job in terpDESK for an interpreter with a login; otherwise the private details page the booking confirmation links to. */
function jobLink(item: DueReminder, job: { createdAt: Date; data: unknown }, userId: string | null): string | null {
  if (userId) return `${getBaseUrl()}/jobs/${item.offerId}`;
  let endsAt = new Date(NaN);
  try {
    endsAt = new Date(resolveRequestTimes({ createdAt: job.createdAt, data: job.data }).endsAt);
  } catch {
    // The token falls back to its minimum lifetime.
  }
  const token = createJobDetailsToken({ requestId: item.requestId, interpreterId: item.interpreterId }, endsAt);
  return token ? `${getBaseUrl()}/job-details?token=${encodeURIComponent(token)}` : null;
}
