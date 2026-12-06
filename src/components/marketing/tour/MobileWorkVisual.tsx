import { DeviceFrame } from "@/components/marketing/device/DeviceFrame";
import { INVOICE_PREVIEW, MILEAGE, PHONE_WEEK } from "@/components/marketing/showcaseData";

/** Row 3: an interpreter's phone with the week's jobs, the Mileage totals, and a preview of a personal invoice (coming soon). No amounts. */
export function MobileWorkVisual() {
  return (
    <div className="mx-auto h-[470px] w-[250px]">
      <DeviceFrame kind="phone">
        <div className="flex h-full flex-col gap-2 bg-[var(--canvas)] px-3 pb-3 pt-7">
          <ul className="space-y-1.5">
            {PHONE_WEEK.map((j) => (
              <li key={j.day} className="flex items-center gap-2 rounded-xl border border-[var(--banner-edge)] bg-white px-2.5 py-1.5">
                <span className="w-7 shrink-0 text-[10px] font-semibold text-[var(--forest)]">{j.day}</span>
                <span className="min-w-0"><span className="block truncate text-[11px] font-semibold text-[var(--ink)]">{j.title}</span><span className="block truncate text-[10px] text-[var(--sage)]">{j.meta}</span></span>
              </li>
            ))}
          </ul>
          <div className="grid grid-cols-2 gap-1.5">
            {[MILEAGE.reported, MILEAGE.approved].map((c) => (
              <div key={c.label} className="rounded-xl border border-[var(--banner-edge)] bg-white p-2">
                <p className="text-[10px] leading-tight text-[var(--sage)]">{c.label}</p>
                <p className="text-[15px] font-semibold text-[var(--ink)]">{c.miles}</p>
              </div>
            ))}
          </div>
          <div className="rounded-2xl border border-[var(--banner-edge)] bg-white p-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[13px] font-semibold text-[var(--ink)]">{INVOICE_PREVIEW.number}</p>
              <span className="rounded-full border border-[var(--mint-edge)] bg-[var(--mint)] px-2 py-0.5 text-[10px] font-semibold text-[var(--mint-ink)]">{INVOICE_PREVIEW.chip}</span>
            </div>
            <ul className="mt-2 space-y-1 text-[11px] text-[var(--tint-ink)]">
              {INVOICE_PREVIEW.lines.map((l) => (
                <li key={l.date} className="flex justify-between gap-2"><span>{l.date}</span><span>{l.hours}</span><span>{l.miles}</span></li>
              ))}
            </ul>
            <div className="mt-2 flex items-center justify-between gap-2 border-t border-[var(--banner-edge)] pt-2">
              <span className="text-[11px] font-semibold text-[var(--ink)]">{INVOICE_PREVIEW.totalLabel}</span>
              <span className="h-2.5 w-16 rounded-full bg-[var(--tint)]" />
            </div>
          </div>
        </div>
      </DeviceFrame>
    </div>
  );
}
