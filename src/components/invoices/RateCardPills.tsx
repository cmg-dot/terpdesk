import { rateCardPills } from "@/lib/invoicing/rateCard";
import type { PayerView } from "@/lib/invoicing/types";

/** A payer's rate card, one pill per term, so the rates can be compared at a glance. */
export function RateCardPills({ payer }: { payer: PayerView }) {
  return (
    <ul className="mt-2 flex flex-wrap gap-1.5" role="list" aria-label={`Rate card for ${payer.name}`}>
      {rateCardPills(payer).map((pill) => (
        <li key={pill} data-rate-pill="" className="inline-flex items-center rounded-full bg-[var(--tint)] px-2.5 py-0.5 text-[12px] font-medium text-[var(--tint-ink)]">
          {pill}
        </li>
      ))}
    </ul>
  );
}
