import { CalendarDays, Inbox, LayoutList, Users } from "lucide-react";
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
 * another device may cover (showcaseGeometry.ts); below 768px, where the devices stack, both are dropped.
 */
export function RequestsScreen() {
  return (
    <div className="flex h-full bg-[var(--canvas)]">
      <div style={{ width: `${railPct}%` }} className="hidden shrink-0 flex-col items-center gap-4 bg-[var(--forest)] pt-4 md:flex">
        <LayoutList className="h-4 w-4 text-white" /><CalendarDays className="h-4 w-4 text-[var(--sidebar-muted)]" /><Users className="h-4 w-4 text-[var(--sidebar-muted)]" /><Inbox className="h-4 w-4 text-[var(--sidebar-muted)]" />
      </div>
      <div className="min-w-0 flex-1 p-3 sm:p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p data-ink="" className="truncate text-[14px] font-semibold text-[var(--ink)]">{REQUESTS_SCREEN.title}</p>
            <p data-ink="" className="truncate text-[11px] text-[var(--sage)]">{REQUESTS_SCREEN.subtitle}</p>
          </div>
          <span data-ink="" className="shrink-0 rounded-full bg-[var(--forest)] px-3 py-1.5 text-[11px] font-semibold text-white">{REQUESTS_SCREEN.action}</span>
        </div>
        <div className="mt-3 flex gap-1 rounded-full bg-[#F3F2EE] p-1 text-[11px] font-semibold">
          {REQUESTS_SCREEN.tabs.map((t, i) => (
            <span key={t.label} data-ink="" className={`flex-1 rounded-full py-1.5 text-center ${i === 0 ? "bg-[var(--forest)] text-white" : "text-[var(--sage)]"}`}>{t.label} {t.count}</span>
          ))}
        </div>
        <ul className="mt-3 space-y-2">
          {REQUEST_ROWS.map((r) => (
            <li key={r.title} className="flex items-center gap-2 rounded-xl border border-[var(--banner-edge)] bg-white px-3 py-2">
              <span className="min-w-0 flex-1">
                <span data-ink="" className="block truncate text-[12px] font-semibold text-[var(--ink)]">{r.title}</span>
                <span data-ink="" className="block truncate text-[10px] text-[var(--sage)]">{r.meta}</span>
              </span>
              {r.who && <span data-ink="" className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--forest)] text-[10px] font-semibold text-white">{r.who}</span>}
              <span data-ink="" className={`shrink-0 rounded-full px-2 py-1 text-[10px] font-semibold ${TONE[r.tone]}`}>{r.status}</span>
            </li>
          ))}
        </ul>
      </div>
      <div style={{ width: `${gutterPct}%` }} className="hidden shrink-0 md:block" />
    </div>
  );
}
