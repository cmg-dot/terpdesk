import { Check } from "lucide-react";
import type { CSSProperties } from "react";
import { SCREEN_ROOT, screenScale } from "@/components/marketing/device/DeviceFrame";
import { MILEAGE, OFFER, PHONE_WEEK } from "@/components/marketing/showcaseData";

/** The phone device: an interpreter's new offer, the week's jobs and the Mileage page's two totals. Invented data. Drawn in `em` (see DeviceFrame). */
export function PhoneScreen() {
  return (
    <div style={screenScale("phone") as CSSProperties} className={`flex h-full flex-col gap-[0.7em] bg-[var(--canvas)] px-[0.9em] pb-[0.9em] pt-[2.1em] ${SCREEN_ROOT}`}>
      <div className="rounded-[1.1em] border border-[var(--banner-edge)] bg-white p-[0.9em]">
        <p data-ink="" className="text-[0.87em] font-semibold uppercase tracking-wide text-[var(--forest)]">{OFFER.kicker}</p>
        <p data-ink="" className="mt-[0.15em] text-[1.17em] font-semibold text-[var(--ink)]">{OFFER.title}</p>
        <p data-ink="" className="text-[0.92em] text-[var(--sage)]">{OFFER.when}</p>
        <p className="mt-[0.5em] flex items-center gap-[0.3em] text-[0.92em] font-medium text-[var(--mint-ink)]"><Check className="h-[1.2em] w-[1.2em] shrink-0" /><span data-ink="">{OFFER.note}</span></p>
        <div className="mt-[0.7em] flex gap-[0.6em] text-[0.92em] font-semibold">
          <span data-ink="" className="flex-1 rounded-full bg-[var(--forest)] py-[0.5em] text-center text-white">{OFFER.accept}</span>
          <span data-ink="" className="flex-1 rounded-full border border-[var(--banner-edge)] py-[0.5em] text-center text-[var(--ink)]">{OFFER.decline}</span>
        </div>
      </div>
      <ul className="space-y-[0.5em]">
        {PHONE_WEEK.slice(0, 1).map((j) => (
          <li key={j.day} className="flex items-center gap-[0.6em] rounded-[1em] border border-[var(--banner-edge)] bg-white px-[0.8em] py-[0.5em]">
            <span data-ink="" className="w-[2.3em] shrink-0 text-[0.87em] font-semibold text-[var(--forest)]">{j.day}</span>
            <span className="min-w-0"><span data-ink="" className="block truncate text-[0.92em] font-semibold text-[var(--ink)]">{j.title}</span><span data-ink="" className="block truncate text-[0.87em] text-[var(--sage)]">{j.meta}</span></span>
          </li>
        ))}
      </ul>
      <div>
        <p data-ink="" className="text-[1em] font-semibold text-[var(--ink)]">{MILEAGE.heading}</p>
        <div className="mt-[0.3em] grid grid-cols-2 gap-[0.5em]">
          {[MILEAGE.reported, MILEAGE.approved].map((c) => (
            <div key={c.label} className="rounded-[1em] border border-[var(--banner-edge)] bg-white p-[0.6em]">
              <p data-ink="" className="text-[0.87em] leading-tight text-[var(--sage)]">{c.label}</p>
              <p data-ink="" className="text-[1.25em] font-semibold text-[var(--ink)]">{c.miles}</p>
              <p data-ink="" className="text-[0.87em] text-[var(--sage)]">{"jobs" in c ? c.jobs : c.note}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
