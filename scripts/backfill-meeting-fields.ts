import "dotenv/config";
import { backfillMeetingFields } from "@/lib/meetingFieldsBackfill";

/**
 * Repairs the meeting fields of upcoming email-parsed jobs: a meeting link saved cut at 300 characters, and a blank link, meeting ID or
 * passcode the job's own saved email holds (see src/lib/meetingFieldsBackfill.ts for what is never changed).
 *
 *   npx tsx scripts/backfill-meeting-fields.ts                                  dry run: read-only, writes nothing
 *   npx tsx scripts/backfill-meeting-fields.ts --apply --confirm-db=<name>      saves the repairs
 *
 * It runs against the database in DATABASE_URL and prints that database's NAME first. Writing needs both --apply and the name typed back
 * with --confirm-db. Any other argument is refused (a mistyped flag never falls back to a write). Output: request ids, SRNs, start times,
 * field names and lengths only, never a link, a code, a name or an address.
 */

const KNOWN = /^(?:--apply|--dry-run|--confirm-db=.+)$/;
const PT = new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", month: "short", day: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const unknown = args.filter((a) => !KNOWN.test(a));
  if (unknown.length > 0) {
    console.error(`Unknown argument(s): ${unknown.join(" ")}. Use --dry-run (the default) or --apply --confirm-db=<database name>.`);
    process.exit(1);
  }
  const apply = args.includes("--apply");
  if (apply && args.includes("--dry-run")) {
    console.error("Pass either --apply or --dry-run, not both.");
    process.exit(1);
  }
  const confirm = args.find((a) => a.startsWith("--confirm-db="))?.slice("--confirm-db=".length);
  const databaseName = new URL((process.env.DATABASE_URL ?? "").trim().replace(/^["']|["']$/g, "")).pathname.replace(/^\//, "");
  console.log(`Database: ${databaseName}`);
  if (apply && confirm !== databaseName) {
    console.error(`Refusing to write: pass --confirm-db=${databaseName} to confirm this is the database you mean.`);
    process.exit(1);
  }
  console.log(apply ? "Mode: APPLY (repairs are saved)" : "Mode: DRY RUN (read-only transactions; nothing is written)");

  const now = new Date();
  console.log(`Jobs starting at or after ${now.toISOString()}`);
  const rows = await backfillMeetingFields(apply, now);
  const when = (iso: string): string => (Number.isNaN(new Date(iso).getTime()) ? "?" : PT.format(new Date(iso)));
  const repairs = rows.filter((r) => r.outcome === "repair");
  console.log(`\n${apply ? "Repaired" : "Would repair"}: ${repairs.length}`);
  for (const r of repairs) console.log(`  ${r.requestId}  SRN ${r.srn || "-"}  ${when(r.startsAt)}  ${r.changes.map((c) => `${c.field} ${c.from}->${c.to}`).join(", ")}`);
  const staff = rows.filter((r) => r.outcome === "staff_link_differs");
  console.log(`\nLeft alone, the job has a link staff entered: ${staff.length}`);
  for (const r of staff) console.log(`  ${r.requestId}  SRN ${r.srn || "-"}  ${when(r.startsAt)}`);
  const counts = rows.reduce<Record<string, number>>((acc, r) => ({ ...acc, [r.outcome]: (acc[r.outcome] ?? 0) + 1 }), {});
  console.log(`\nAll upcoming jobs checked: ${rows.length} (${Object.entries(counts).map(([k, v]) => `${k} ${v}`).join(", ")})`);
  process.exit(0);
}

main().catch((error: unknown) => {
  console.error("Backfill failed:", error instanceof Error ? error.message : "unknown error");
  process.exit(1);
});
