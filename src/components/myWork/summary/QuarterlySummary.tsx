"use client";

import { useRouter } from "next/navigation";
import { MILES_NOTE, TAX_NOTICE } from "@/components/myWork/expenses/TaxSummaryCard";
import { OWN_ESTIMATE, PeriodCard } from "@/components/myWork/summary/PeriodCard";
import { UnpaidHint } from "@/components/myWork/summary/UnpaidHint";
import { Dropdown } from "@/components/ui/Dropdown";
import { inputClass } from "@/components/profile/formParts";
import { useSetAsidePercent } from "@/hooks/useSetAsidePercent";
import type { SummaryData } from "@/lib/summary/load";
import { parseSetAside, yearSetAsideCents } from "@/lib/summary/setAside";

/**
 * The quarterly summary: the year, the optional set-aside percentage (remembered in this browser), four quarter cards and the year's total,
 * then the miles note and the tax notice. Read only: nothing here writes to the server.
 */
export function QuarterlySummary({ data }: { data: Extract<SummaryData, { status: "ok" }> }) {
  const router = useRouter();
  const { text, setText } = useSetAsidePercent();
  const parsed = parseSetAside(text);
  const { summary, sources, year } = data;
  const setAside = parsed.ok && parsed.basisPoints !== null ? { basisPoints: parsed.basisPoints, shown: parsed.shown } : null;
  const yearAmount = setAside ? yearSetAsideCents(summary.quarters.map((q) => q.incomeCents), setAside.basisPoints) : null;
  // "Nothing recorded" only when every source was actually read: a source that failed is not the same as nothing recorded.
  const nothing = summary.quarters.every((q) => q.empty) && Object.values(sources).every((s) => s === "ok");

  return (
    <div className="space-y-5" data-quarterly-summary="">
      <div className="flex flex-col gap-4 rounded-2xl border border-[var(--banner-edge)] bg-white p-4 sm:flex-row sm:items-start sm:gap-6">
        <div className="space-y-1.5">
          <label htmlFor="summary-year" className="block text-[13px] font-medium text-gray-700">Year</label>
          <Dropdown id="summary-year" value={String(year)} options={data.years.map((y) => ({ value: String(y), label: String(y) }))} onChange={(y) => router.push(`/my-work/summary?year=${y}`)} className="min-w-[8rem]" />
        </div>
        <div className="min-w-0 flex-1 space-y-1.5">
          <label htmlFor="summary-set-aside" className="block text-[13px] font-medium text-gray-700">Set aside (optional)</label>
          <div className="flex max-w-[12rem] items-center gap-2">
            <input
              id="summary-set-aside"
              type="text"
              inputMode="decimal"
              autoComplete="off"
              placeholder="25"
              value={text}
              onChange={(e) => setText(e.target.value)}
              aria-invalid={!parsed.ok}
              aria-describedby="summary-set-aside-hint"
              className={inputClass}
            />
            <span aria-hidden="true" className="text-[15px] font-medium text-[var(--sage)]">%</span>
          </div>
          <p id="summary-set-aside-hint" className={`text-[12px] ${parsed.ok ? "text-[var(--sage)]" : "text-red-700"}`} role={parsed.ok ? undefined : "alert"}>
            {parsed.ok ? `Your own percentage, saved in this browser. ${OWN_ESTIMATE}` : parsed.error}
          </p>
        </div>
      </div>

      <UnpaidHint count={data.unpaidSent ?? null} />

      {nothing && <p className="rounded-2xl border border-dashed border-[var(--banner-edge)] bg-white p-4 text-sm text-[var(--sage)]">Nothing recorded for {year} yet.</p>}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {summary.quarters.map((q) => (
          <PeriodCard key={q.quarter} title={q.label} subtitle={q.range} figures={q} state={q.state} empty={q.empty} sources={sources} setAside={setAside} />
        ))}
      </div>
      <PeriodCard title={`${year} total`} subtitle="Whole year" figures={summary.total} sources={sources} setAside={setAside ? { ...setAside, amountCents: yearAmount } : null} strong />

      <div className="space-y-2 text-[12px] leading-relaxed text-[var(--sage)]">
        <p data-miles-note="">{MILES_NOTE}</p>
        <p data-tax-notice="">{TAX_NOTICE}</p>
      </div>
    </div>
  );
}
