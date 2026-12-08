"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { BusinessDetailsForm } from "@/components/invoices/BusinessDetailsForm";
import { EMPTY_PAYER, PayerForm } from "@/components/invoices/PayerForm";
import type { PayerFormValues } from "@/components/invoices/PayerForm";
import { PayerList } from "@/components/invoices/PayerList";
import { useProLocked } from "@/components/subscription/ProContext";
import { payerFormValues } from "@/lib/invoicing/payerForm";
import type { PayerView, SettingsView } from "@/lib/invoicing/types";

/** Business details, the payers and their rate cards. After any change the server-rendered page is refreshed. */
export function PayersPageClient({ payers, settings, invoiceCounts, numberingStarted }: { payers: PayerView[]; settings: SettingsView | null; invoiceCounts: Record<string, number>; numberingStarted: boolean }) {
  const router = useRouter();
  const locked = useProLocked();
  const [form, setForm] = useState<{ id?: string; values: PayerFormValues } | null>(null);
  const refresh = (): void => router.refresh();

  return (
    <div className="space-y-6">
      <BusinessDetailsForm initial={{ businessName: settings?.businessName ?? "", address: settings?.address ?? "", contact: settings?.contact ?? "", paymentInstructions: settings?.paymentInstructions ?? "" }} nextNumber={settings?.nextNumber ?? 1} numberingStarted={numberingStarted} onSaved={refresh} />
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-[18px] font-semibold text-[var(--ink)]">Payers</h2>
          {!locked && !form && (
            <button type="button" onClick={() => setForm({ values: EMPTY_PAYER })} className="inline-flex min-h-11 items-center rounded-full bg-[var(--forest)] px-5 text-[14px] font-medium text-white hover:opacity-90 sm:min-h-10">Add a payer</button>
          )}
        </div>
        {form && (
          <PayerForm
            key={form.id ?? "new"}
            initial={form.values}
            editingId={form.id}
            onSaved={() => { setForm(null); refresh(); }}
            onCancel={() => setForm(null)}
          />
        )}
        <PayerList payers={payers} invoiceCounts={invoiceCounts} onEdit={(p) => setForm({ id: p.id, values: payerFormValues(p) as PayerFormValues })} onChanged={refresh} />
      </section>
    </div>
  );
}
