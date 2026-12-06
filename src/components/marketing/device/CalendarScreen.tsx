import { CALENDAR_SCREEN } from "@/components/marketing/showcaseData";
import type { CalendarEvent } from "@/components/marketing/showcaseData";

const TONE: Record<CalendarEvent["tone"], string> = {
  booked: "bg-[var(--mint-strong)] text-[var(--mint-ink)] border-[var(--mint-line)]",
  partial: "bg-amber-100 text-amber-900 border-amber-500",
  needs: "bg-red-50 text-red-700 border-red-500",
};
const FIRST_HOUR = 8;
const HOURS = 8;

/** The tablet device: the agency calendar's week in Job View. Invented appointments. */
export function CalendarScreen() {
  const { title, mode, rangeLabel, days, events } = CALENDAR_SCREEN;
  return (
    <div className="flex h-full flex-col gap-2 bg-[var(--canvas)] p-3">
      <p data-ink="" className="truncate text-[13px] font-semibold text-[var(--ink)]">{title}</p>
      <div className="flex items-center gap-1 text-[10px] font-semibold">
        <span data-ink="" className="rounded-full bg-[var(--forest)] px-2.5 py-1 text-white">{mode}</span>
        <span data-ink="" className="rounded-full bg-[#F3F2EE] px-2.5 py-1 text-slate-600">Interpreter View</span>
      </div>
      <p data-ink="" className="truncate text-[10px] text-[var(--sage)]">{rangeLabel}</p>
      <div className="grid min-h-0 flex-1 grid-cols-5 gap-1">
        {days.map((d, i) => (
          <div key={d} className="flex min-h-0 flex-col">
            <p data-ink="" className="pb-1 text-center text-[10px] font-semibold text-[var(--tint-ink)]">{d}</p>
            <div className="relative min-h-0 flex-1 rounded-md border border-[var(--banner-edge)] bg-white">
              {events.filter((e) => e.day === i).map((e) => (
                <span
                  key={e.title}
                  data-ink=""
                  style={{ top: `${((e.startHour - FIRST_HOUR) / HOURS) * 100}%`, height: `${((e.endHour - e.startHour) / HOURS) * 100}%` }}
                  className={`absolute inset-x-0.5 overflow-hidden rounded border-l-2 px-1 py-0.5 text-[10px] font-semibold leading-tight ${TONE[e.tone]}`}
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
