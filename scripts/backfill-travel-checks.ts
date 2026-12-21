import "dotenv/config";
import { backfillMode } from "./backfillArgs";
import { clockText } from "@/lib/travelCheck";
import { runTravelChecks } from "@/lib/travelChecksBackfill";

/**
 * 2026-12-22 parser audit: the state hours reports whose travel leg was dropped for an impossible AM/PM before the travel-check fix, read
 * again from the Inbox copy of each email, with the leg as written and the likely correction. --apply adds a "Check travel times" prompt
 * to each still-submitted timesheet that has none (see src/lib/travelChecksBackfill.ts). Nothing is counted as travel or emailed.
 *
 *   npx tsx scripts/backfill-travel-checks.ts                               dry run: one read-only transaction, writes nothing
 *   npx tsx scripts/backfill-travel-checks.ts --apply --confirm-db=<name>   adds the checks, each under the job's row lock
 *
 * It runs against the database in DATABASE_URL and prints that database's NAME first. Output: request and timesheet ids, SRNs and clock
 * times only, never a name or a comment.
 */

async function main(): Promise<void> {
  const { apply } = backfillMode(process.argv.slice(2));
  const rows = await runTravelChecks(apply);
  const short = (id: string | null) => (id ? id.slice(0, 8) : "-");
  const range = (start: string, end: string) => `${clockText(start)} to ${clockText(end)}`;
  console.log(`\nHours reports with a travel leg that cannot be right: ${rows.length}`);
  for (const r of rows) {
    const sheet = r.timesheetId ? `timesheet ${short(r.timesheetId)} (${r.timesheetStatus}, matched by ${r.match}, ${r.savedLegs} leg(s) saved)` : `no timesheet picked (${r.match})`;
    const state = r.alreadyChecked ? "  ALREADY HAS CHECKS" : apply && r.timesheetId ? (r.applied ? "  written" : "  NOT WRITTEN (no longer submitted, or checked since)") : "";
    console.log(`\n  SRN ${r.srn ?? "-"}  job ${short(r.requestId)}  report received ${r.receivedAt.slice(0, 10)}  ${sheet}${state}`);
    for (const c of r.checks) console.log(`    ${c.date}  written ${range(c.writtenStart, c.writtenEnd)}  ->  ${c.suggestion ? `likely ${range(c.suggestion.start, c.suggestion.end)}` : "no likely correction (staff enter the times)"}`);
  }
  const would = rows.filter((r) => r.timesheetId && !r.alreadyChecked);
  console.log(apply
    ? `\nAdded travel checks to ${rows.filter((r) => r.applied).length} timesheet(s); ${rows.length - rows.filter((r) => r.applied).length} not written.`
    : `\nWould add travel checks to ${would.length} timesheet(s) (${would.reduce((n, r) => n + r.checks.length, 0)} leg(s)); ${rows.length - would.length} left out (no timesheet picked, or already checked).`);
  process.exit(0);
}

main().catch((error: unknown) => {
  console.error("Backfill failed:", error instanceof Error ? error.message : "unknown error");
  process.exit(1);
});
