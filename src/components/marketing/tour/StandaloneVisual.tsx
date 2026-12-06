import { TOUR_STATUS } from "@/components/marketing/content";
import { INVOICE_PREVIEW } from "@/components/marketing/showcaseData";
import { STANDALONE } from "@/components/marketing/showcaseTourData";

const TAB = "rounded-full px-4 py-1.5 text-[13px] font-medium";
const CARD = "rounded-2xl border border-[var(--banner-edge)] bg-white p-4";

/**
 * Row 5's drawing: an interpreter with no agency. My work (Jobs tab, a personal job, the totals tiles), a CEU renewal cycle with its meters,
 * a Prep glossary term, and a personal invoice preview that is Coming soon while it is (hours and miles, never an amount). Invented data.
 */
export function StandaloneVisual({ soon = TOUR_STATUS.invoices === "soon" }: { soon?: boolean }) {
  const s = STANDALONE;
  const inv = INVOICE_PREVIEW;
  return (
    <div className="space-y-3">
      <div className={CARD}>
        <p className="text-[18px] font-bold text-[var(--ink)]">{s.workHeading}</p>
        <p className="mt-1 text-[12px] leading-snug text-[var(--sage)]">{s.workNote}</p>
        <div className="mt-3 flex gap-2">
          {s.tabs.map((t, i) => <span key={t} className={`${TAB} ${i === 0 ? "bg-[var(--forest)] text-white" : "border border-[var(--banner-edge)] text-[var(--ink)]"}`}>{t}</span>)}
        </div>
        <div className="mt-3 flex items-start gap-3 rounded-2xl border border-[var(--banner-edge)] p-3">
          <span className="flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-xl bg-[var(--tint)] text-[var(--tint-ink)]">
            <span className="text-[10px] font-semibold uppercase leading-none tracking-wider">{s.job.month}</span>
            <span className="mt-1 text-[18px] font-semibold leading-none">{s.job.day}</span>
          </span>
          <span className="min-w-0">
            <span className="flex flex-wrap items-center gap-2"><span className="text-[15px] font-semibold text-[var(--ink)]">{s.job.title}</span><span className="rounded-full bg-[var(--tint)] px-2.5 py-0.5 text-[12px] font-semibold text-[var(--tint-ink)]">{s.job.tag}</span></span>
            <span className="mt-0.5 block text-[13px] text-[var(--sage)]">{s.job.when}</span>
            <span className="mt-1.5 flex flex-wrap gap-1.5">{s.job.pills.map((p) => <span key={p} className="rounded-full border border-[var(--banner-edge)] bg-[var(--canvas)] px-2.5 py-0.5 text-[12px] text-[var(--sage)]">{p}</span>)}</span>
          </span>
        </div>
      </div>
      <div className="grid grid-cols-3 gap-2">
        {s.totals.map((o) => (
          <div key={o.label} className="min-w-0 rounded-2xl bg-[var(--tint)] p-3 text-[var(--tint-ink)]">
            <p className="text-[18px] font-semibold leading-none text-[var(--forest)]">{o.hours}</p>
            <p className="mt-1 text-[11px] font-medium">{o.label}</p>
            <p className="mt-0.5 text-[11px] opacity-80">{o.detail}</p>
          </div>
        ))}
      </div>
      <div className={CARD}>
        <p className="text-[15px] font-semibold text-[var(--ink)]">{s.ceu.heading}</p>
        <p className="text-[13px] text-[var(--sage)]">{s.ceu.cycle}</p>
        <div className="mt-2 space-y-2">
          {s.ceu.meters.map((m) => (
            <div key={m.label}>
              <p className="flex justify-between text-[13px]"><span className="font-medium text-[var(--ink)]">{m.label}</span><span className="text-[var(--sage)]">{m.summary}</span></p>
              <div className="mt-1 h-2 overflow-hidden rounded-full bg-[var(--tint)]"><div style={{ width: `${m.pct}%` }} className="h-full rounded-full bg-[var(--forest)]" /></div>
            </div>
          ))}
        </div>
        <p className="mt-2 text-[12px] font-semibold text-[var(--forest)]">{s.ceu.private}</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className={CARD}>
          <p className="text-[15px] font-semibold text-[var(--ink)]">{s.prep.heading}</p>
          <div className="mt-2 flex flex-wrap gap-1.5">{s.prep.tabs.map((t, i) => <span key={t} className={`whitespace-nowrap rounded-full px-3 py-1 text-[12px] font-medium ${i === 1 ? "bg-[var(--forest)] text-white" : "border border-[var(--banner-edge)] text-[var(--ink)]"}`}>{t}</span>)}</div>
          <p className="mt-3 text-[15px] font-semibold text-[var(--ink)]">{s.prep.term.term}</p>
          <p className="text-[14px] font-medium text-[var(--forest)]">{s.prep.term.rendering}</p>
          <p className="mt-1.5 flex flex-wrap gap-1.5"><span className="rounded-full bg-[var(--tint)] px-2.5 py-0.5 text-[12px] font-semibold text-[var(--tint-ink)]">{s.prep.term.pair}</span><span className="rounded-full border border-[var(--banner-edge)] bg-[var(--canvas)] px-2.5 py-0.5 text-[12px] text-[var(--sage)]">{s.prep.term.setting}</span></p>
        </div>
        <div className={CARD}>
          <div className="flex items-center justify-between gap-2">
            <p className="text-[15px] font-semibold text-[var(--ink)]">{inv.number}</p>
            {soon && <span className="rounded-full border border-[var(--mint-edge)] bg-[var(--mint)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--mint-ink)]">{inv.chip}</span>}
          </div>
          <ul className="mt-2 space-y-1 text-[12px] text-[var(--tint-ink)]">{inv.lines.map((l) => <li key={l.date} className="flex justify-between gap-2"><span>{l.date}</span><span>{l.hours}</span><span>{l.miles}</span></li>)}</ul>
          <div className="mt-2 flex items-center justify-between gap-2 border-t border-[var(--banner-edge)] pt-2"><span className="text-[12px] font-semibold text-[var(--ink)]">{inv.totalLabel}</span><span className="h-2.5 w-16 rounded-full bg-[var(--tint)]" /></div>
        </div>
      </div>
    </div>
  );
}
