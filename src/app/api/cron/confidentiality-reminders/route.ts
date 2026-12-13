import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { confidentialityReminders } from "@/db/confidentialitySchema";
import { DEFAULT_AGENCY_ID } from "@/lib/agency";
import { getBaseUrl } from "@/lib/baseUrl";
import { buildConfidentialityReminderEmail } from "@/lib/confidentiality/email";
import { periodKeyFor, periodLabel, statusFor, versionInForce } from "@/lib/confidentiality/rules";
import { loadRoster, loadSignatures, loadVersions } from "@/lib/confidentiality/store";
import type { RosterMember } from "@/lib/confidentiality/store";
import { isCronAuthorized } from "@/lib/cronAuth";
import { checkRecipient } from "@/lib/emailGate";
import { logError } from "@/lib/logError";
import { sendEmail } from "@/lib/timesheetEmail";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_PER_RUN = 50;

/**
 * Daily (vercel.json): reminds each roster interpreter with a login who is Due or Overdue for this period's confidentiality agreement, once
 * per interpreter, period and text (a new "immediate" text asks again). Silent mode and the per-interpreter switch are checked before any
 * claim, so a muted interpreter costs no writes; the claim is released unless the email really went. Logs hold counts only.
 */
export async function GET(request: Request) {
  if (!isCronAuthorized(request.headers.get("authorization"))) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }
  const counts = { due: 0, sent: 0, held: 0, failed: 0 };
  try {
    const now = new Date();
    const key = periodKeyFor(now);
    const versions = await loadVersions(DEFAULT_AGENCY_ID);
    const version = versions ? versionInForce(versions, key) : null;
    if (!version) return NextResponse.json({ success: true, ...counts });

    const roster = (await loadRoster(DEFAULT_AGENCY_ID)).filter((m) => m.userId);
    const signatures = await loadSignatures(DEFAULT_AGENCY_ID, key, roster.map((m) => m.interpreterId));
    const due = roster
      .map((member) => ({ member, status: statusFor({ now, version, signatures: signatures.filter((s) => s.interpreterId === member.interpreterId), rosterSince: member.createdAt }) }))
      .filter((d) => d.status === "due" || d.status === "overdue");
    counts.due = due.length;

    for (const { member, status } of due) {
      if (counts.sent + counts.failed >= MAX_PER_RUN) break;
      const result = await remind(member, key, version.id, status === "overdue");
      if (result !== "skipped") counts[result] += 1;
    }
    console.info(`[confidentiality-reminders] due=${counts.due} sent=${counts.sent} held=${counts.held} failed=${counts.failed}`);
    return NextResponse.json({ success: true, ...counts });
  } catch (err) {
    logError("confidentiality-reminders", err);
    return NextResponse.json({ success: false, ...counts }, { status: 500 });
  }
}

async function remind(member: RosterMember, periodKey: string, formVersionId: string, overdue: boolean): Promise<"sent" | "held" | "failed" | "skipped"> {
  if (process.env.EMAIL_SILENT_MODE === "true" || (await checkRecipient(member.email)) !== "allowed") return "held";

  const claimed = await db
    .insert(confidentialityReminders)
    .values({ interpreterId: member.interpreterId, periodKey, formVersionId })
    .onConflictDoNothing()
    .returning({ interpreterId: confidentialityReminders.interpreterId });
  if (claimed.length === 0) return "skipped";

  const release = () =>
    db.delete(confidentialityReminders).where(and(
      eq(confidentialityReminders.interpreterId, member.interpreterId),
      eq(confidentialityReminders.periodKey, periodKey),
      eq(confidentialityReminders.formVersionId, formVersionId),
    ));
  try {
    const email = buildConfidentialityReminderEmail({ name: member.name.split(/\s+/)[0] ?? "", periodLabel: periodLabel(periodKey), url: `${getBaseUrl()}/confidentiality`, overdue });
    const outcome = await sendEmail(member.email, email.subject, email.html, email.text);
    if (outcome === "sent") return "sent";
    await release();
    return "held";
  } catch (err) {
    logError("confidentiality-reminders send", err);
    try {
      await release();
    } catch (releaseErr) {
      logError("confidentiality-reminders release", releaseErr);
    }
    return "failed";
  }
}
