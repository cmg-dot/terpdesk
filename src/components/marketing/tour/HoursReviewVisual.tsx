import { Check } from "lucide-react";
import { TOUR_STATUS } from "@/components/marketing/content";
import { HOURS_ROW } from "@/components/marketing/showcaseTourData";

/**
 * Row 3's drawing: one record on the real Hours review page (scheduled time over actual time with the difference, mileage, signature,
 * status), the approve and correction buttons, and the page's own footnote that approval is not a payment. Billing preparation is a
 * separate chip marked Coming soon while it is (content.ts decides). Invented job and interpreter.
 */
export function HoursReviewVisual({ soon = TOUR_STATUS.billing === "soon" }: { soon?: boolean }) {
  const h = HOURS_ROW;
  const r = h.record;
  return (
    <div className="space-y-3">
      <div>
        <p className="text-[18px] font-bold text-[var(--ink)]">{h.heading}</p>
        <p className="mt-1 text-[12px] leading-snug text-[var(--sage)]">{h.note}</p>
      </div>
      <div className="rounded-2xl border border-[var(--banner-edge)] bg-white">
        <div className="flex flex-col gap-3 p-4">
          <div>
            <p className="text-[15px] font-semibold text-[var(--ink)]">{r.title}</p>
            <p className="text-[13px] text-[var(--tint-ink)]">{r.interpreter} · {r.date}</p>
          </div>
          <div className="text-[13px] text-[var(--ink)]">
            <p><span className="text-[var(--sage)]">Scheduled</span> {r.scheduled}</p>
            <p><span className="text-[var(--sage)]">Actual</span> {r.actual} <span className="ml-1 text-[11px] font-medium text-amber-700">{r.difference}</span></p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 text-[12px] font-medium">
            <span className="rounded-full bg-[#F3F2EE] px-2.5 py-1 text-slate-600">{r.mileage}</span>
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-emerald-800"><Check className="h-3.5 w-3.5" aria-hidden="true" />{r.signed}</span>
            <span className="rounded-full bg-purple-100 px-2.5 py-1 text-purple-700">{r.status}</span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 border-t border-[var(--banner-edge)] p-4">
          <span className="rounded-full bg-[var(--forest)] px-4 py-2 text-[13px] font-medium text-white">{h.actions.approve}</span>
          <span className="rounded-full border border-[var(--banner-edge)] bg-white px-4 py-2 text-[13px] font-medium text-[var(--ink)]">{h.actions.correction}</span>
        </div>
        <p className="border-t border-[var(--banner-edge)] px-4 py-3 text-[12px] text-[var(--sage)]">{h.footnote}</p>
      </div>
      {soon && (
        <div className="flex items-center gap-2 rounded-2xl border border-dashed border-[var(--mint-edge)] bg-white/60 px-4 py-3">
          <p className="text-[13px] font-semibold text-[var(--ink)]">{h.billing.label}</p>
          <span className="rounded-full border border-[var(--mint-edge)] bg-[var(--mint)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--mint-ink)]">{h.billing.chip}</span>
        </div>
      )}
    </div>
  );
}
