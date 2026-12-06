import Image from "next/image";
import { Check, Minus } from "lucide-react";
import { ASSETS } from "@/components/marketing/assets";
import { ROSTER_RULE } from "@/components/marketing/showcaseData";
import { ROSTER_CALLOUT } from "@/components/marketing/showcaseTourData";

/**
 * Row 2: the agency's real Interpreters page (a demo screenshot, names changed; it is real content, so it has alt text) above the
 * travel-time rule, which comes from src/lib/travelEligibility.ts. The rule is real text too.
 */
export function RosterRulesVisual() {
  const shot = ASSETS.roster;
  return (
    <div className="space-y-3">
      <div className="overflow-hidden rounded-2xl border border-[var(--banner-edge)] bg-white shadow-[0_24px_50px_-30px_rgb(var(--forest-rgb)/0.5)]">
        <Image src={shot.src} alt={shot.alt} width={shot.width} height={shot.height} sizes="(min-width: 768px) 540px, 90vw" className="h-auto w-full" />
      </div>
      <div className="rounded-2xl border border-[var(--banner-edge)] bg-white p-4">
        <p className="text-[15px] font-semibold text-[var(--ink)]">{ROSTER_CALLOUT.line}</p>
        <p className="mt-0.5 text-[13px] text-[var(--tint-ink)]">{ROSTER_CALLOUT.note}</p>
      </div>
      <div className="rounded-2xl border border-[var(--banner-edge)] bg-white p-4">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--forest)]">{ROSTER_RULE.title}</p>
        <p className="mt-2 flex items-start gap-2 text-[13px] font-medium text-[var(--mint-ink)]"><Check className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />{ROSTER_RULE.yes}</p>
        <p className="mt-1.5 flex items-start gap-2 text-[13px] text-[var(--tint-ink)]"><Minus className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />{ROSTER_RULE.no}</p>
      </div>
    </div>
  );
}
