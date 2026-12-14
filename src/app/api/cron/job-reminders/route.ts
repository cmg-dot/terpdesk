import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { interpreters } from "@/db/schema";
import { getBaseUrl } from "@/lib/baseUrl";
import { isCronAuthorized } from "@/lib/cronAuth";
import { getInterpreterDisplayName } from "@/lib/displayName";
import { checkRecipient } from "@/lib/emailGate";
import { createJobDetailsToken } from "@/lib/jobDetailsToken";
import { claimReminder, loadDueReminders, releaseReminder, stillDue } from "@/lib/jobReminder";
import type { ClaimedJob, DueReminder } from "@/lib/jobReminder";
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
 * all apply. The send is claimed first (lib/jobReminder.ts claimReminder), in the same UPDATE that checks the booking is still live, and
 * the returned row is checked again. The claim is released when the email was muted or suppressed or something failed before the send,
 * and kept when the send itself failed, so a reminder never goes out twice (owner, 2026-12-14). Counts only in logs.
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
      const result = await remind(item);
      if (result === "send_failed") {
        // The send itself failed and its claim is kept, so stop: an SES outage (credentials, a paused account) burns one reminder per run,
        // not every due one. The rest are tried on the next run.
        counts.failed++;
        break;
      }
      counts[result]++;
    }
    console.info(`[cron:job-reminders] due=${due.length} sent=${counts.sent} held=${counts.held} skipped=${counts.skipped} failed=${counts.failed}`);
    return NextResponse.json({ success: true, due: due.length, ...counts });
  } catch (err) {
    const code = (err as { code?: string } | null)?.code ?? "unknown";
    console.error(`[cron:job-reminders] failed (code: ${code})`);
    return NextResponse.json({ success: false, error: "Cron run failed" }, { status: 500 });
  }
}

async function remind(item: DueReminder): Promise<"sent" | "held" | "skipped" | "failed" | "send_failed"> {
  let person: { email: string | null; userId: string | null } | undefined;
  let job: ClaimedJob | null;
  try {
    [person] = await db.select({ email: interpreters.email, userId: interpreters.userId }).from(interpreters).where(eq(interpreters.id, item.interpreterId)).limit(1);
    if (!person?.email) return "skipped";
    // Checked before claiming (sendEmail checks again): almost everyone is muted while only testers are switched on, and a muted booking
    // must cost no writes and never use up the run.
    if (process.env.EMAIL_SILENT_MODE === "true" || (await checkRecipient(person.email)) !== "allowed") return "held";
    job = await claimReminder(item);
  } catch {
    return "failed";
  }
  if (!job) return "skipped";
  const release = () => releaseReminder(item).catch(() => undefined);
  if (!stillDue(job, item, new Date())) {
    await release();
    return "skipped";
  }

  let message: ReturnType<typeof buildJobReminderEmail>;
  try {
    const name = (await getInterpreterDisplayName(item.interpreterId).catch(() => null)) ?? "";
    message = buildJobReminderEmail({ summary: summarizeJob({ id: item.requestId, ...job }, item.position), name, jobUrl: jobLink(item, job, person.userId) });
  } catch {
    // Nothing went out: released so the next run retries. Never log the error: it can echo job details.
    await release();
    return "failed";
  }

  try {
    if ((await sendEmail(person.email, message.subject, message.html, message.text)) === "sent") return "sent";
  } catch {
    // The send may have reached SES before failing, so the claim is kept: a rare missed reminder, never a second one (owner, 2026-12-14).
    // Never log the error: it can echo the recipient address.
    return "send_failed";
  }
  // Muted or suppressed at send time: nothing went out, so a switched-on interpreter is still reminded before the job.
  await release();
  return "held";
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
