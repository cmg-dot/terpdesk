import { MAX_INVOICE_CENTS, MAX_LINES } from "@/lib/invoicing/limits";
import { TOO_MANY_LINES, TOTAL_RANGE, ZERO_LINE } from "@/lib/invoicing/copy";
import { lineAmounts, totalsOf } from "@/lib/invoicing/math";
import type { LineAmounts, RateTerms } from "@/lib/invoicing/math";
import type { PersonalJobView } from "@/lib/personalJobs";

/** What a draft will be worth, live, as jobs are ticked: the same arithmetic the server uses when it saves and sends. Pure. */

export interface DraftPreview {
  lines: { job: PersonalJobView; amounts: LineAmounts }[];
  totals: { serviceCents: number; mileageCents: number; totalCents: number };
  /** Why this selection cannot be saved, or null. */
  problem: string | null;
}

export function draftPreview(payer: RateTerms | null, jobs: readonly PersonalJobView[], selectedIds: readonly string[]): DraftPreview {
  const chosen = new Set(selectedIds);
  const lines = payer
    ? jobs
        .filter((j) => chosen.has(j.id))
        .sort((a, b) => a.startsAt.localeCompare(b.startsAt) || a.id.localeCompare(b.id))
        .flatMap((job) => {
          const amounts = lineAmounts(job, payer);
          return amounts ? [{ job, amounts }] : [];
        })
    : [];
  const totals = totalsOf(lines.map((l) => l.amounts));
  let problem: string | null = null;
  if (lines.length > MAX_LINES) problem = TOO_MANY_LINES;
  else if (lines.some((l) => l.amounts.amountCents < 1)) problem = ZERO_LINE;
  else if (lines.length > 0 && (totals.totalCents < 1 || totals.totalCents > MAX_INVOICE_CENTS)) problem = TOTAL_RANGE;
  return { lines, totals, problem };
}
