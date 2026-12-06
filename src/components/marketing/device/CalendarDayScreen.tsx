import type { CSSProperties } from "react";
import { SCREEN_ROOT, screenScale } from "@/components/marketing/device/DeviceFrame";
import { CALENDAR_DAY } from "@/components/marketing/showcaseData";

/**
 * The tablet device: the agency calendar in Day view (CalendarDayCard.tsx, the Month / Week / Day switch). A Day card has room for the whole
 * title, the time range, the organization and the status, so nothing is cut mid-word. Invented jobs. Drawn in `em` (see DeviceFrame).
 */
export function CalendarDayScreen() {
  const { title, mode, otherMode, views, activeView, dateLine, cards } = CALENDAR_DAY;
  return (
    <div style={screenScale("tablet") as CSSProperties} className={`flex h-full flex-col gap-[0.6em] bg-[var(--canvas)] p-[0.9em] ${SCREEN_ROOT}`}>
      <p data-ink="" className="text-[1.15em] font-semibold text-[var(--ink)]">{title}</p>
      <div className="flex items-center gap-[0.3em] text-[0.87em] font-semibold">
        <span data-ink="" className="rounded-full bg-[var(--forest)] px-[0.9em] py-[0.35em] text-white">{mode}</span>
        <span data-ink="" className="rounded-full bg-[#F3F2EE] px-[0.9em] py-[0.35em] text-slate-600">{otherMode}</span>
      </div>
      <div className="flex gap-[0.3em] rounded-full bg-[#F3F2EE] p-[0.3em] text-[0.87em] font-semibold">
        {views.map((v) => (
          <span key={v} data-ink="" data-view={v} data-view-active={v === activeView ? "true" : undefined} className={`flex-1 rounded-full py-[0.35em] text-center ${v === activeView ? "bg-[var(--forest)] text-white" : "text-[var(--sage)]"}`}>{v}</span>
        ))}
      </div>
      <p data-ink="" className="text-[0.87em] text-[var(--sage)]">{dateLine}</p>
      <ul className="min-h-0 flex-1 space-y-[0.6em]">
        {cards.map((c) => (
          <li key={c.title} className="flex items-start justify-between gap-[0.6em] rounded-[0.8em] border border-[var(--banner-edge)] bg-[var(--banner)] px-[0.9em] py-[0.7em]">
            <div className="min-w-0">
              <p data-ink="" data-card-title="" className="break-words text-[1.05em] font-semibold leading-tight text-[var(--ink)]">{c.title}</p>
              <p data-ink="" className="text-[0.92em] text-[var(--ink)]">{c.time}</p>
              <p data-ink="" className="text-[0.87em] text-[var(--sage)]">Organization: <span className="font-medium">{c.organization}</span></p>
            </div>
            <span data-ink="" className="shrink-0 rounded-full bg-[var(--mint-pale)] px-[0.8em] py-[0.15em] text-[0.87em] font-medium capitalize text-[var(--mint-pale-ink)]">{c.status}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
