"use client";

import { useState } from "react";
import Link from "next/link";
import { InvoiceStatusPill } from "@/components/invoices/InvoiceStatusPill";
import { useProLocked } from "@/components/subscription/ProContext";
import { ProNotice } from "@/components/subscription/ProNotice";
import { formatCents } from "@/lib/billing/money";
import { usDate } from "@/lib/invoicing/format";
import { formatInvoiceNumber } from "@/lib/invoicing/math";
import { FILTERS, countByFilter, filterInvoices, invoiceTotals } from "@/lib/invoicing/summary";
import type { InvoiceFilter } from "@/lib/invoicing/summary";
import type { InvoiceSummary } from "@/lib/invoicing/types";

const LINK = "inline-flex min-h-11 items-center rounded-full px-5 text-[14px] font-medium transition-colors sm:min-h-10";

/** Every invoice of the interpreter, newest first, with what is outstanding and what is paid. */
export function InvoiceList({ invoices, initialFilter = "all" }: { invoices: InvoiceSummary[]; initialFilter?: InvoiceFilter }) {
  const [filter, setFilter] = useState<InvoiceFilter>(initialFilter);
  const locked = useProLocked();
  const totals = invoiceTotals(invoices);
  const shown = filterInvoices(invoices, filter);

  return (
    <div className="space-y-5" data-invoices="">
      <ProNotice what="invoices" />
      <div className="flex flex-wrap items-center gap-3">
        {!locked && <Link href="/my-work/invoices/new" className={`${LINK} bg-[var(--forest)] text-white hover:opacity-90`}>New invoice</Link>}
        <Link href="/my-work/invoices/payers" className={`${LINK} border border-[var(--banner-edge)] bg-white text-[var(--ink)] hover:bg-[var(--surface)]`}>Payers and business details</Link>
      </div>
      <dl className="grid grid-cols-2 gap-3">
        <div className="rounded-2xl border border-[var(--banner-edge)] bg-white p-4">
          <dt className="text-[12px] font-medium text-[var(--sage)]">Outstanding</dt>
          <dd data-outstanding="" className="mt-1 text-[22px] font-semibold text-[var(--ink)]">{formatCents(totals.outstandingCents)}</dd>
        </div>
        <div className="rounded-2xl border border-[var(--banner-edge)] bg-white p-4">
          <dt className="text-[12px] font-medium text-[var(--sage)]">Paid</dt>
          <dd data-paid="" className="mt-1 text-[22px] font-semibold text-[var(--ink)]">{formatCents(totals.paidCents)}</dd>
        </div>
      </dl>
      <div role="group" aria-label="Show invoices" className="flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            aria-pressed={filter === f.id}
            onClick={() => setFilter(f.id)}
            className={`min-h-11 rounded-full border px-4 text-[13px] font-medium sm:min-h-9 ${filter === f.id ? "border-[var(--forest)] bg-[var(--forest)] text-[var(--canvas)]" : "border-gray-200 bg-white text-gray-700 hover:bg-gray-50"}`}
          >
            {f.label} ({countByFilter(invoices, f.id)})
          </button>
        ))}
      </div>
      {shown.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-[var(--banner-edge)] bg-white p-6 text-sm text-[var(--sage)]">{invoices.length === 0 ? "No invoices yet." : "No invoices with that status."}</p>
      ) : (
        <ul className="space-y-2" role="list">
          {shown.map((i) => (
            <li key={i.id}>
              <Link href={`/my-work/invoices/${i.id}`} className="flex flex-col gap-2 rounded-2xl border border-[var(--banner-edge)] bg-white p-4 hover:bg-[var(--surface)] sm:flex-row sm:items-center sm:justify-between">
                <span className="min-w-0">
                  <span className="block text-[15px] font-semibold text-[var(--ink)]">{i.number === null ? "Draft" : formatInvoiceNumber(i.number)}</span>
                  <span className="block truncate text-[13px] text-[var(--sage)]">{i.payerName}{i.invoiceDate ? ` - ${usDate(i.invoiceDate)}` : ""}</span>
                </span>
                <span className="flex items-center gap-3">
                  <span className="text-[15px] font-semibold text-[var(--ink)]">{formatCents(i.totalCents)}</span>
                  <InvoiceStatusPill status={i.status} />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
