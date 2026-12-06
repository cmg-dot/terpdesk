import { Check } from "lucide-react";

/**
 * Two small drawings of the product with invented data, used in the hero's layered showcase. They are illustrations (the page says so and
 * hides them from screen readers): no real person, client or organization appears in them.
 */

const ROWS = [
  { title: "Cardiology follow-up", meta: "Tue 9:00 AM · Medical · In person", status: "Booked", tone: "bg-[var(--mint-strong)] text-[var(--mint-ink)]", who: "SR" },
  { title: "Biology 101 lecture", meta: "Wed 1:00 PM · Education · In person", status: "1 of 2 booked", tone: "bg-amber-100 text-amber-900", who: "DW" },
  { title: "Telehealth session", meta: "Thu 10:30 AM · Mental Health · Virtual", status: "Offer sent", tone: "bg-[#F3F2EE] text-slate-600", who: "GO" },
  { title: "Benefits intake", meta: "Fri 3:00 PM · Social Services · Virtual", status: "Needs coverage", tone: "bg-red-50 text-red-700", who: "" },
] as const;

export function RequestsPreview({ className = "" }: { className?: string }) {
  return (
    <div data-preview-card="requests" aria-hidden="true" className={`rounded-2xl border border-[var(--banner-edge)] bg-white p-4 shadow-[0_30px_60px_-30px_rgb(var(--forest-rgb)/0.45)] sm:p-5 ${className}`}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[15px] font-semibold text-[var(--ink)] sm:text-[17px]">Requests &amp; assignments</p>
          <p className="text-[12px] text-[var(--sage)]">Every appointment your agency is staffing</p>
        </div>
        <span className="rounded-full bg-[var(--forest)] px-3.5 py-1.5 text-[12px] font-semibold text-white">New request</span>
      </div>
      <div className="mt-3 flex gap-1 rounded-full bg-[#F3F2EE] p-1 text-[12px] font-semibold">
        <span className="flex-1 rounded-full bg-[var(--forest)] py-1.5 text-center text-white">Upcoming 4</span>
        <span className="flex-1 py-1.5 text-center text-[var(--sage)]">Past 12</span>
      </div>
      <ul className="mt-3 space-y-2">
        {ROWS.map((r) => (
          <li key={r.title} className="flex items-center gap-3 rounded-xl border border-[var(--banner-edge)] bg-[var(--banner)] px-3 py-2.5">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-semibold text-[var(--ink)]">{r.title}</span>
              <span className="block truncate text-[11px] text-[var(--sage)]">{r.meta}</span>
            </span>
            {r.who && <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--forest)] text-[10px] font-semibold text-white">{r.who}</span>}
            <span className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold ${r.tone}`}>{r.status}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function OfferPreview({ className = "" }: { className?: string }) {
  return (
    <div data-preview-card="offer" aria-hidden="true" className={`rounded-2xl border border-[var(--banner-edge)] bg-white p-4 shadow-[0_30px_60px_-28px_rgb(var(--forest-rgb)/0.5)] ${className}`}>
      <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--forest)]">New offer</p>
      <p className="mt-1 text-[15px] font-semibold text-[var(--ink)]">Medical · Virtual</p>
      <p className="text-[12px] text-[var(--sage)]">Thu, 10:30 AM to 11:30 AM</p>
      <p className="mt-2 flex items-center gap-1.5 text-[12px] font-medium text-[var(--mint-ink)]">
        <Check className="h-4 w-4" aria-hidden="true" />
        No conflicts with your calendar
      </p>
      <div className="mt-3 flex gap-2 text-[12px] font-semibold">
        <span className="flex-1 rounded-full bg-[var(--forest)] py-2 text-center text-white">Accept</span>
        <span className="flex-1 rounded-full border border-[var(--banner-edge)] py-2 text-center text-[var(--ink)]">Decline</span>
      </div>
    </div>
  );
}
