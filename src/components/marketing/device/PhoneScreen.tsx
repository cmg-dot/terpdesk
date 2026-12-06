import { Check } from "lucide-react";
import { MILEAGE, OFFER, PHONE_WEEK } from "@/components/marketing/showcaseData";

/** The phone device: an interpreter's new offer, the week's jobs and the Mileage page's two totals. Invented data. */
export function PhoneScreen() {
  return (
    <div className="flex h-full flex-col gap-2.5 bg-[var(--canvas)] px-3 pb-3 pt-7">
      <div className="rounded-2xl border border-[var(--banner-edge)] bg-white p-3">
        <p data-ink="" className="text-[10px] font-semibold uppercase tracking-wide text-[var(--forest)]">{OFFER.kicker}</p>
        <p data-ink="" className="mt-0.5 text-[14px] font-semibold text-[var(--ink)]">{OFFER.title}</p>
        <p data-ink="" className="text-[11px] text-[var(--sage)]">{OFFER.when}</p>
        <p className="mt-1.5 flex items-center gap-1 text-[11px] font-medium text-[var(--mint-ink)]"><Check className="h-3.5 w-3.5 shrink-0" /><span data-ink="">{OFFER.note}</span></p>
        <div className="mt-2 flex gap-2 text-[11px] font-semibold">
          <span data-ink="" className="flex-1 rounded-full bg-[var(--forest)] py-1.5 text-center text-white">{OFFER.accept}</span>
          <span data-ink="" className="flex-1 rounded-full border border-[var(--banner-edge)] py-1.5 text-center text-[var(--ink)]">{OFFER.decline}</span>
        </div>
      </div>
      <ul className="space-y-1.5">
        {PHONE_WEEK.map((j) => (
          <li key={j.day} className="flex items-center gap-2 rounded-xl border border-[var(--banner-edge)] bg-white px-2.5 py-1.5">
            <span data-ink="" className="w-7 shrink-0 text-[10px] font-semibold text-[var(--forest)]">{j.day}</span>
            <span className="min-w-0"><span data-ink="" className="block truncate text-[11px] font-semibold text-[var(--ink)]">{j.title}</span><span data-ink="" className="block truncate text-[10px] text-[var(--sage)]">{j.meta}</span></span>
          </li>
        ))}
      </ul>
      <div>
        <p data-ink="" className="text-[12px] font-semibold text-[var(--ink)]">{MILEAGE.heading}</p>
        <div className="mt-1 grid grid-cols-2 gap-1.5">
          <div className="rounded-xl border border-[var(--banner-edge)] bg-white p-2">
            <p data-ink="" className="text-[10px] leading-tight text-[var(--sage)]">{MILEAGE.reported.label}</p>
            <p data-ink="" className="text-[15px] font-semibold text-[var(--ink)]">{MILEAGE.reported.miles}</p>
            <p data-ink="" className="text-[10px] text-[var(--sage)]">{MILEAGE.reported.jobs}</p>
          </div>
          <div className="rounded-xl border border-[var(--banner-edge)] bg-white p-2">
            <p data-ink="" className="text-[10px] leading-tight text-[var(--sage)]">{MILEAGE.approved.label}</p>
            <p data-ink="" className="text-[15px] font-semibold text-[var(--ink)]">{MILEAGE.approved.miles}</p>
            <p data-ink="" className="text-[10px] text-[var(--sage)]">{MILEAGE.approved.note}</p>
          </div>
        </div>
      </div>
    </div>
  );
}
