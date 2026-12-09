import type { ReactNode } from "react";
import { BackToInvoices } from "@/components/invoices/BackToInvoices";
import { InvoicesSubNav } from "@/components/invoices/InvoicesSubNav";

/** The Invoices sections (the list, Payers & Rates, Business Details) share one heading, a way back to My work (Jobs, Expenses), and the sub-nav. */
export default function InvoicesTabsLayout({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-[1000px] space-y-6 p-4 pb-24 antialiased sm:p-6">
      <div className="space-y-2">
        <BackToInvoices href="/my-work" label="My work" ariaLabel="Back to My work" />
        <h1 className="text-[28px] font-semibold tracking-tight text-[var(--ink)]">Invoices</h1>
        <p className="max-w-3xl text-[15px] text-[var(--sage)]">Invoices for the work you do on your own, built from your personal jobs. Private to you: agencies never see them.</p>
      </div>
      <InvoicesSubNav />
      {children}
    </div>
  );
}
