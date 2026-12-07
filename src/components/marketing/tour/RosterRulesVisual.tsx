import { Check, Minus } from "lucide-react";
import { ROSTER_RULE } from "@/components/marketing/showcaseData";

/**
 * Row 2's rule card, under the real Interpreters screenshot: the travel-time rule from src/lib/travelEligibility.ts, as real text.
 * (The credentials the screenshot shows on every card are real too.) Server markup.
 */
export function RosterRulesVisual() {
  return (
    <div className="rounded-2xl border border-[var(--banner-edge)] bg-white p-4">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--forest)]">{ROSTER_RULE.title}</p>
      <p className="mt-2 flex items-start gap-2 text-[13px] font-medium text-[var(--mint-ink)]"><Check className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />{ROSTER_RULE.yes}</p>
      <p className="mt-1.5 flex items-start gap-2 text-[13px] text-[var(--tint-ink)]"><Minus className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />{ROSTER_RULE.no}</p>
    </div>
  );
}
