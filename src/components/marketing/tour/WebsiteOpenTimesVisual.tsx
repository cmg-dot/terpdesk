import { MapPin, Users } from "lucide-react";
import { OPEN_TIMES, WEBSITE_ROW } from "@/components/marketing/showcaseTourData";

const CHIP = "inline-flex items-center gap-1 rounded-full border border-[var(--banner-edge)] bg-[var(--canvas)] px-2.5 py-0.5 text-[12px] text-[var(--sage)]";

/**
 * Row 4's drawing: the agency's Website requests list with one guest request waiting for review (it arrived from the agency's own website
 * form as a draft), and below it the read-only open-times page an interpreter shares by link. They are two separate things: the open-times
 * page is display only and does not feed the request list. Invented organization and interpreter.
 */
export function WebsiteOpenTimesVisual() {
  const w = WEBSITE_ROW;
  const c = w.card;
  const o = OPEN_TIMES;
  return (
    <div className="space-y-4">
      <div>
        <p className="text-[18px] font-bold text-[var(--ink)]">{w.heading}</p>
        <p className="mt-1 text-[12px] leading-snug text-[var(--sage)]">{w.note}</p>
        <div className="mt-3 flex items-start gap-3 rounded-2xl border border-[var(--banner-edge)] bg-white p-4">
          <span className="flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-xl bg-[var(--tint)] text-[var(--tint-ink)]">
            <span className="text-[10px] font-semibold uppercase leading-none tracking-wider">{c.month}</span>
            <span className="mt-1 text-[20px] font-semibold leading-none">{c.day}</span>
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="min-w-0 break-words text-[16px] font-semibold text-[var(--ink)]">{c.organization}</span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--tint)] px-3 py-1 text-[11px] font-semibold text-[var(--tint-ink)]"><span className="h-1.5 w-1.5 rounded-full bg-[var(--badge)]" aria-hidden="true" />{c.status}</span>
            </span>
            <span className="mt-0.5 block text-[13px] text-[var(--sage)]">{c.when}</span>
            <span className="mt-2 flex flex-wrap items-center gap-1.5">
              {c.chips.map((chip) => <span key={chip} className={CHIP}>{chip}</span>)}
              <span className={CHIP}><MapPin className="h-3.5 w-3.5" aria-hidden="true" />{c.location}</span>
              <span className={CHIP}><Users className="h-3.5 w-3.5" aria-hidden="true" />{c.team}</span>
            </span>
          </span>
          <span className="shrink-0 rounded-full border border-[var(--forest)] px-4 py-1.5 text-[13px] font-medium text-[var(--forest)]">{c.button}</span>
        </div>
      </div>
      <div className="rounded-2xl border border-[var(--banner-edge)] bg-white p-5">
        <p className="break-words text-[20px] font-semibold tracking-tight text-[var(--ink)]">{o.name}</p>
        <p className="mt-1 text-[13px] text-[var(--sage)]">{o.zoneLine}</p>
        <p className="text-[12px] text-[var(--sage)]">{o.expires}</p>
        <dl className="mt-3 divide-y divide-[var(--banner-edge)] border-t border-[var(--banner-edge)]">
          {o.days.map((d) => (
            <div key={d.label} className="flex gap-4 py-2.5">
              <dt className="w-28 shrink-0 text-[13px] font-medium text-[var(--ink)]">{d.label}</dt>
              <dd className="min-w-0 text-[13px]">
                {d.ranges.length === 0 ? <span className="text-[var(--sage)]">{o.none}</span> : <ul className="space-y-0.5">{d.ranges.map((r) => <li key={r} className="text-[var(--ink)]">{r}</li>)}</ul>}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}
