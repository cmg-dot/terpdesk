import { CalendarDays, Inbox, LayoutList, Users } from "lucide-react";
import type { CSSProperties } from "react";
import { SCREEN_ROOT, screenScale } from "@/components/marketing/device/DeviceFrame";
import { DESKTOP_SAFE, DEVICES } from "@/components/marketing/showcaseGeometry";
import { REQUESTS_SCREEN, REQUEST_ROWS } from "@/components/marketing/showcaseData";
import type { Tone } from "@/components/marketing/showcaseData";

const TONE: Record<Tone, string> = {
  booked: "bg-[var(--mint-strong)] text-[var(--mint-ink)]",
  partial: "bg-amber-100 text-amber-900",
  offered: "bg-[#F3F2EE] text-slate-600",
  needs: "bg-red-50 text-red-700",
};
const railPct = (DESKTOP_SAFE.rail.w / DEVICES.desktop.box.w) * 100;
const gutterPct = (DESKTOP_SAFE.gutter.w / DEVICES.desktop.box.w) * 100;

/**
 * The desktop device: the agency's "Requests & assignments". The icon-only rail (left) and the empty gutter (right) are the only parts
 * another device may cover (showcaseGeometry.ts); where the devices stack (below 1024px) both are dropped. Drawn in `em` (see DeviceFrame).
 */
export function RequestsScreen() {
  return (
    <div style={screenScale("browser") as CSSProperties} className={`flex h-full bg-[var(--canvas)] ${SCREEN_ROOT}`}>
      <div style={{ width: `${railPct}%` }} className="hidden shrink-0 flex-col items-center gap-[1.3em] bg-[var(--forest)] pt-[1.3em] lg:flex">
        <LayoutList className="h-[1.4em] w-[1.4em] text-white" /><CalendarDays className="h-[1.4em] w-[1.4em] text-[var(--sidebar-muted)]" /><Users className="h-[1.4em] w-[1.4em] text-[var(--sidebar-muted)]" /><Inbox className="h-[1.4em] w-[1.4em] text-[var(--sidebar-muted)]" />
      </div>
      <div className="min-w-0 flex-1 p-[1.1em]">
        <div className="flex items-start justify-between gap-[0.7em]">
          <div className="min-w-0">
            <p data-ink="" className="truncate text-[1.17em] font-semibold text-[var(--ink)]">{REQUESTS_SCREEN.title}</p>
            <p data-ink="" className="truncate text-[0.92em] text-[var(--sage)]">{REQUESTS_SCREEN.subtitle}</p>
          </div>
          <span data-ink="" className="shrink-0 rounded-full bg-[var(--forest)] px-[1em] py-[0.5em] text-[0.92em] font-semibold text-white">{REQUESTS_SCREEN.action}</span>
        </div>
        <div className="mt-[0.9em] flex gap-[0.3em] rounded-full bg-[#F3F2EE] p-[0.3em] text-[0.92em] font-semibold">
          {REQUESTS_SCREEN.tabs.map((t, i) => (
            <span key={t.label} data-ink="" className={`flex-1 rounded-full py-[0.45em] text-center ${i === 0 ? "bg-[var(--forest)] text-white" : "text-[var(--sage)]"}`}>{t.label} {t.count}</span>
          ))}
        </div>
        <ul className="mt-[0.9em] space-y-[0.6em]">
          {REQUEST_ROWS.map((r) => (
            <li key={r.title} className="flex items-center gap-[0.6em] rounded-[1em] border border-[var(--banner-edge)] bg-white px-[0.9em] py-[0.6em]">
              <span className="min-w-0 flex-1">
                <span data-ink="" className="block truncate text-[1em] font-semibold text-[var(--ink)]">{r.title}</span>
                <span data-ink="" className="block truncate text-[0.87em] text-[var(--sage)]">{r.meta}</span>
              </span>
              {r.who && <span data-ink="" className="flex h-[2em] w-[2em] shrink-0 items-center justify-center rounded-full bg-[var(--forest)] text-[0.87em] font-semibold text-white">{r.who}</span>}
              <span data-ink="" className={`shrink-0 rounded-full px-[0.7em] py-[0.35em] text-[0.87em] font-semibold ${TONE[r.tone]}`}>{r.status}</span>
            </li>
          ))}
        </ul>
      </div>
      <div style={{ width: `${gutterPct}%` }} className="hidden shrink-0 lg:block" />
    </div>
  );
}
