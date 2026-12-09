"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { PayerList } from "@/components/invoices/PayerList";
import { PayerSheet } from "@/components/invoices/PayerSheet";
import { useProLocked } from "@/components/subscription/ProContext";
import type { PayerView } from "@/lib/invoicing/types";

/** The payers and their rate cards. Adding and editing open the payer sheet; after any change the server-rendered page is refreshed. */
export function PayersPageClient({ payers, invoiceCounts }: { payers: PayerView[]; invoiceCounts: Record<string, number> }) {
  const router = useRouter();
  const locked = useProLocked();
  const [sheet, setSheet] = useState<{ open: boolean; editing: PayerView | null }>({ open: false, editing: null });
  const refresh = (): void => router.refresh();
  const close = (): void => setSheet((s) => ({ ...s, open: false }));

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-[18px] font-semibold text-[var(--ink)]">Payers</h2>
        {!locked && (
          <button type="button" onClick={() => setSheet({ open: true, editing: null })} className="inline-flex min-h-11 items-center rounded-full bg-[var(--forest)] px-5 text-[14px] font-medium text-white hover:opacity-90 sm:min-h-10">
            Add a payer
          </button>
        )}
      </div>
      <PayerList payers={payers} invoiceCounts={invoiceCounts} onEdit={(p) => setSheet({ open: true, editing: p })} onChanged={refresh} />
      {!locked && (
        <PayerSheet
          open={sheet.open}
          editing={sheet.editing}
          onClose={close}
          onSaved={() => {
            close();
            refresh();
          }}
        />
      )}
    </section>
  );
}
