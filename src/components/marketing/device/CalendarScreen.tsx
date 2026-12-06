import type { CSSProperties } from "react";
import { SCREEN_ROOT, screenScale } from "@/components/marketing/device/DeviceFrame";
import { CALENDAR_SCREEN } from "@/components/marketing/showcaseData";
import type { CalendarEvent } from "@/components/marketing/showcaseData";

const TONE: Record<CalendarEvent["tone"], string> = {
  booked: "bg-[var(--mint-strong)] text-[var(--mint-ink)] border-[var(--mint-line)]",
  partial: "bg-amber-100 text-amber-900 border-amber-500",
  needs: "bg-red-50 text-red-700 border-red-500",
};
const FIRST_HOUR = 8;
const HOURS = 8;

/** The tablet device: the agency calendar's week in Job View. Invented appointments. Drawn in `em` (see DeviceFrame). */
export function CalendarScreen() {
  const { title, mode, otherMode, rangeLabel, days, events } = CALENDAR_SCREEN;
  return (
    <div style={screenScale("tablet") as CSSProperties} className={`flex h-full flex-col gap-[0.6em] bg-[var(--canvas)] p-[0.9em] ${SCREEN_ROOT}`}>
      <p data-ink="" className="truncate text-[1.1em] font-semibold text-[var(--ink)]">{title}</p>
      <div className="flex items-center gap-[0.3em] text-[0.87em] font-semibold">
        <span data-ink="" className="rounded-full bg-[var(--forest)] px-[0.8em] py-[0.3em] text-white">{mode}</span>
        <span data-ink="" className="rounded-full bg-[#F3F2EE] px-[0.8em] py-[0.3em] text-slate-600">{otherMode}</span>
      </div>
      <p data-ink="" className="truncate text-[0.87em] text-[var(--sage)]">{rangeLabel}</p>
      <div className="grid min-h-0 flex-1 grid-cols-5 gap-[0.3em]">
        {days.map((d, i) => (
          <div key={d} className="flex min-h-0 flex-col">
            <p data-ink="" className="pb-[0.3em] text-center text-[0.87em] font-semibold text-[var(--tint-ink)]">{d}</p>
            <div className="relative min-h-0 flex-1 rounded-[0.5em] border border-[var(--banner-edge)] bg-white">
              {events.filter((e) => e.day === i).map((e) => (
                <span
                  key={e.title}
                  data-ink=""
                  style={{ top: `${((e.startHour - FIRST_HOUR) / HOURS) * 100}%`, height: `${((e.endHour - e.startHour) / HOURS) * 100}%` }}
                  className={`absolute inset-x-[0.2em] overflow-hidden rounded-[0.3em] border-l-2 px-[0.3em] py-[0.15em] text-[0.87em] font-semibold leading-tight ${TONE[e.tone]}`}
                >
                  <span className="block truncate">{e.title}</span>
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
