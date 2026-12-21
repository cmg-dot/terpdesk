import "dotenv/config";
import { clockText } from "@/lib/travelCheck";
import { dryRunTravelChecks } from "@/lib/travelChecksBackfill";

/**
 * DRY RUN ONLY (2026-12-22 parser audit): the state hours reports whose travel leg was dropped for an impossible AM/PM before the
 * travel-check fix, read again from the Inbox copy of each email, with the leg as written and the likely correction. Reads in one READ
 * ONLY transaction and writes nothing; there is no apply mode (it comes only after the owner reviews this output).
 *
 *   npx tsx scripts/backfill-travel-checks.ts
 *
 * It runs against the database in DATABASE_URL and prints that database's NAME first. Any argument is refused. Output: request and
 * timesheet ids, SRNs and clock times only, never a name or a comment.
 */

async function main(): Promise<void> {
  if (process.argv.length > 2) {
    console.error("This script takes no arguments: it is a dry run only and never writes.");
    process.exit(1);
  }
  const databaseName = new URL((process.env.DATABASE_URL ?? "").trim().replace(/^["']|["']$/g, "")).pathname.replace(/^\//, "");
  console.log(`Database: ${databaseName}`);
  console.log("Mode: DRY RUN (one read-only transaction; nothing is written)");

  const rows = await dryRunTravelChecks();
  const short = (id: string | null) => (id ? id.slice(0, 8) : "-");
  const range = (start: string, end: string) => `${clockText(start)} to ${clockText(end)}`;
  console.log(`\nHours reports with a travel leg that cannot be right: ${rows.length}`);
  for (const r of rows) {
    const sheet = r.timesheetId ? `timesheet ${short(r.timesheetId)} (${r.timesheetStatus}, matched by ${r.match}, ${r.savedLegs} leg(s) saved)` : `no timesheet picked (${r.match})`;
    console.log(`\n  SRN ${r.srn ?? "-"}  job ${short(r.requestId)}  report received ${r.receivedAt.slice(0, 10)}  ${sheet}${r.alreadyChecked ? "  ALREADY HAS CHECKS" : ""}`);
    for (const c of r.checks) console.log(`    ${c.date}  written ${range(c.writtenStart, c.writtenEnd)}  ->  ${c.suggestion ? `likely ${range(c.suggestion.start, c.suggestion.end)}` : "no likely correction (staff enter the times)"}`);
  }
  const would = rows.filter((r) => r.timesheetId && !r.alreadyChecked);
  console.log(`\nWould add travel checks to ${would.length} timesheet(s) (${would.reduce((n, r) => n + r.checks.length, 0)} leg(s)); ${rows.length - would.length} left out (no timesheet picked, or already checked).`);
  process.exit(0);
}

main().catch((error: unknown) => {
  console.error("Dry run failed:", error instanceof Error ? error.message : "unknown error");
  process.exit(1);
});
