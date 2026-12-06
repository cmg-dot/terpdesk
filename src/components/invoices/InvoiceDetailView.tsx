"use client";

import Link from "next/link";
import { InvoiceActions } from "@/components/invoices/InvoiceActions";
import { InvoicePreview } from "@/components/invoices/InvoicePreview";
import { InvoiceStatusPill } from "@/components/invoices/InvoiceStatusPill";
import { useProLocked } from "@/components/subscription/ProContext";
import { ProNotice } from "@/components/subscription/ProNotice";
import { useInvoiceActions } from "@/hooks/useInvoiceActions";
import { formatInvoiceNumber } from "@/lib/invoicing/math";
import type { InvoiceDetail, SettingsView } from "@/lib/invoicing/types";

const NOTES = {
  draft: "This is a draft. It gets its number and is frozen when you mark it sent. Nothing is emailed.",
  sent: "Download the PDF and send it to the payer yourself. terpDESK does not email invoices.",
  paid: "Marked paid. You can change it back to sent if that was a mistake.",
  void: "Voided. Its number is kept and its jobs can be invoiced again.",
} as const;

interface Props {
  invoice: InvoiceDetail;
  settings: SettingsView | null;
  /** Today in the interpreter's zone (yyyy-MM-dd): the paid date starts here. */
  today: string;
  onChanged: (what: "refresh" | "leave") => void;
}

/** One invoice: its preview, what to do next, and the buttons its status allows. */
export function InvoiceDetailView({ invoice, settings, today, onChanged }: Props) {
  const locked = useProLocked();
  const api = useInvoiceActions({ invoiceId: invoice.id, today, onChanged });
  return (
    <div className="space-y-5" data-invoice={invoice.id}>
      <Link href="/my-work/invoices" className="text-[13px] font-medium text-[var(--forest)] underline">All invoices</Link>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-[24px] font-semibold tracking-tight text-[var(--ink)]">{invoice.frozen ? `Invoice ${formatInvoiceNumber(invoice.frozen.number)}` : "Draft invoice"}</h1>
        <InvoiceStatusPill status={invoice.status} />
      </div>
      <ProNotice what="invoices" />
      <p className="max-w-3xl text-[14px] text-[var(--sage)]">{NOTES[invoice.status]}</p>
      <InvoiceActions invoice={invoice} locked={locked} api={api} />
      <InvoicePreview invoice={invoice} settings={settings} />
    </div>
  );
}
