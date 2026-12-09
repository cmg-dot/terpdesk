import { formatCents, formatRate } from "@/lib/billing/money";
import { TERMS_LABELS } from "@/lib/invoicing/limits";
import type { PayerView } from "@/lib/invoicing/types";
import { hoursLabel } from "@/lib/personalJobs";

/** A payer's rate card as short pills, in reading order: rate, minimum, rounding, mileage, terms. Pure. */
export function rateCardPills(p: Pick<PayerView, "hourlyCents" | "minimumMinutes" | "roundingMinutes" | "mileageRateTenths" | "terms">): string[] {
  return [
    `${formatCents(p.hourlyCents)} / hr`,
    p.minimumMinutes === 0 ? "No minimum" : `${hoursLabel(p.minimumMinutes)} minimum`,
    p.roundingMinutes === 1 ? "Billed to the minute" : `Rounds up to ${p.roundingMinutes} min`,
    p.mileageRateTenths > 0 ? `${formatRate(p.mileageRateTenths / 10)} / mi` : "No mileage",
    TERMS_LABELS[p.terms],
  ];
}
