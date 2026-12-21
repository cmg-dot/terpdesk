import "dotenv/config";
import { backfillMode } from "./backfillArgs";
import { runAuditGaps } from "@/lib/auditGapsBackfill";

/**
 * 2026-12-22 parser audit, item 5: upcoming email-parsed jobs whose blank preparation notes the state's form fills, and positions the form
 * asks for (ASL + CDI). Fill-only (see src/lib/auditGapsBackfill.ts): notes or positions staff edited, and jobs staff brought in by
 * Excel import, are never touched. Nothing is emailed or notified.
 *
 *   npx tsx scripts/backfill-audit-gaps.ts                                  dry run: one read-only transaction, writes nothing
 *   npx tsx scripts/backfill-audit-gaps.ts --apply --confirm-db=<name>      writes the fills, each under its row lock
 *
 * It runs against the database in DATABASE_URL and prints that database's NAME first. Output: request ids, SRNs, start times, statuses,
 * lengths and position counts only, never note text, a name or an address.
 */

const PT = new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", month: "short", day: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });

async function main(): Promise<void> {
  const { apply } = backfillMode(process.argv.slice(2));
  const now = new Date();
  console.log(`Jobs starting at or after ${now.toISOString()}`);
  const rows = await runAuditGaps(apply, now);
  const when = (iso: string): string => (Number.isNaN(new Date(iso).getTime()) ? "?" : PT.format(new Date(iso)));
  const verb = apply ? "Filled" : "Would fill";
  const mark = (applied: boolean) => (apply ? (applied ? "  written" : "  NOT WRITTEN (changed since it was read)") : "");
  const fills = rows.filter((r) => r.plan.outcome === "fill");
  const prep = fills.filter((r) => r.plan.prepChars !== null);
  const positions = fills.filter((r) => r.plan.positions !== null);

  console.log(`\n${verb} blank preparation notes: ${prep.length}`);
  for (const r of prep) console.log(`  ${r.requestId}  SRN ${r.srn || "-"}  ${when(r.startsAt)}  ${r.status}  prepNotes 0->${r.plan.prepChars} chars${mark(r.applied)}`);
  console.log(`\n${apply ? "Opened" : "Would open"} positions the form asks for: ${positions.length}`);
  for (const r of positions) console.log(`  ${r.requestId}  SRN ${r.srn || "-"}  ${when(r.startsAt)}  ${r.status}  positions ${r.plan.positions?.from}->${r.plan.positions?.to}${mark(r.applied)}`);
  const imported = rows.filter((r) => r.plan.outcome === "imported");
  console.log(`\nLeft alone, staff brought the job in by Excel import (the email would fill: ${imported.length}): ${imported.map((r) => r.srn || r.requestId.slice(0, 8)).join(", ") || "-"}`);
  const kept = rows.filter((r) => r.plan.outcome !== "imported" && r.plan.keptForStaff.length > 0);
  console.log(`\nLeft alone because staff edited that field: ${kept.length}`);
  for (const r of kept) console.log(`  ${r.requestId}  SRN ${r.srn || "-"}  ${when(r.startsAt)}  ${r.status}  ${r.plan.keptForStaff.join(", ")}`);
  const counts = rows.reduce<Record<string, number>>((acc, r) => ({ ...acc, [r.plan.outcome]: (acc[r.plan.outcome] ?? 0) + 1 }), {});
  console.log(`\nAll upcoming jobs checked: ${rows.length} (${Object.entries(counts).map(([k, v]) => `${k} ${v}`).join(", ")})${apply ? `; written: ${rows.filter((r) => r.applied).length}` : ""}`);
  process.exit(0);
}

main().catch((error: unknown) => {
  console.error("Backfill failed:", error instanceof Error ? error.message : "unknown error");
  process.exit(1);
});
