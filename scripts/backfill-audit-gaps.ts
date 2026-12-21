import "dotenv/config";
import { dryRunAuditGaps } from "@/lib/auditGapsBackfill";

/**
 * DRY RUN ONLY (2026-12-22 parser audit, item 5): which upcoming email-parsed jobs would get their blank preparation notes filled from
 * the state's form, and which would get the positions their form asks for (ASL + CDI). Reads in one READ ONLY transaction and writes
 * nothing; there is no apply mode yet (it comes only after the owner reviews this output).
 *
 *   npx tsx scripts/backfill-audit-gaps.ts
 *
 * It runs against the database in DATABASE_URL and prints that database's NAME first. Any argument is refused. Output: request ids, SRNs,
 * start times, statuses, lengths and position counts only, never note text, a name or an address.
 */

const PT = new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", month: "short", day: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });

async function main(): Promise<void> {
  if (process.argv.length > 2) {
    console.error("This script takes no arguments: it is a dry run only and never writes.");
    process.exit(1);
  }
  const databaseName = new URL((process.env.DATABASE_URL ?? "").trim().replace(/^["']|["']$/g, "")).pathname.replace(/^\//, "");
  console.log(`Database: ${databaseName}`);
  console.log("Mode: DRY RUN (one read-only transaction; nothing is written)");

  const now = new Date();
  console.log(`Jobs starting at or after ${now.toISOString()}`);
  const rows = await dryRunAuditGaps(now);
  const when = (iso: string): string => (Number.isNaN(new Date(iso).getTime()) ? "?" : PT.format(new Date(iso)));
  const fills = rows.filter((r) => r.plan.outcome === "fill");
  const prep = fills.filter((r) => r.plan.prepChars !== null);
  const positions = fills.filter((r) => r.plan.positions !== null);

  console.log(`\nWould fill blank preparation notes: ${prep.length}`);
  for (const r of prep) console.log(`  ${r.requestId}  SRN ${r.srn || "-"}  ${when(r.startsAt)}  ${r.status}  prepNotes 0->${r.plan.prepChars} chars`);
  console.log(`\nWould open positions the form asks for: ${positions.length}`);
  for (const r of positions) console.log(`  ${r.requestId}  SRN ${r.srn || "-"}  ${when(r.startsAt)}  ${r.status}  positions ${r.plan.positions?.from}->${r.plan.positions?.to}`);
  const imported = rows.filter((r) => r.plan.outcome === "imported");
  console.log(`\nLeft alone, staff brought the job in by Excel import (the email would fill: ${imported.length}): ${imported.map((r) => r.srn || r.requestId.slice(0, 8)).join(", ") || "-"}`);
  const kept = rows.filter((r) => r.plan.outcome !== "imported" && r.plan.keptForStaff.length > 0);
  console.log(`\nLeft alone because staff edited that field: ${kept.length}`);
  for (const r of kept) console.log(`  ${r.requestId}  SRN ${r.srn || "-"}  ${when(r.startsAt)}  ${r.status}  ${r.plan.keptForStaff.join(", ")}`);
  const counts = rows.reduce<Record<string, number>>((acc, r) => ({ ...acc, [r.plan.outcome]: (acc[r.plan.outcome] ?? 0) + 1 }), {});
  console.log(`\nAll upcoming jobs checked: ${rows.length} (${Object.entries(counts).map(([k, v]) => `${k} ${v}`).join(", ")})`);
  process.exit(0);
}

main().catch((error: unknown) => {
  console.error("Dry run failed:", error instanceof Error ? error.message : "unknown error");
  process.exit(1);
});
