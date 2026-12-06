"use client";

import { useState } from "react";
import { deleteInvoiceDraft, markInvoicePaid, sendInvoiceAction, undoInvoicePaid, voidInvoiceAction } from "@/app/actions/invoices";

export type Confirm = "void" | "delete" | null;
type Outcome = { success: boolean; error?: string };

/**
 * What the buttons on one invoice do. Each calls the Server Action, shows its refusal in words, and tells the page to refresh (or to leave,
 * once a draft is deleted). The server decides everything: a button that should not be there only changes what is shown.
 */
export function useInvoiceActions({ invoiceId, today, onChanged }: { invoiceId: string; today: string; onChanged: (what: "refresh" | "leave") => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [paidOn, setPaidOn] = useState(today);
  const [confirm, setConfirm] = useState<Confirm>(null);

  const run = async (call: () => Promise<Outcome>, after: "refresh" | "leave" = "refresh"): Promise<void> => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await call();
      if (result.success) {
        setConfirm(null);
        onChanged(after);
      } else {
        setError(result.error ?? "We could not do that. Please try again.");
        setConfirm(null);
      }
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return {
    state: { busy, error, paidOn, confirm },
    setPaidOn,
    setConfirm,
    send: () => run(() => sendInvoiceAction(invoiceId)),
    markPaid: () => run(() => markInvoicePaid(invoiceId, paidOn)),
    undoPaid: () => run(() => undoInvoicePaid(invoiceId)),
    voidIt: () => run(() => voidInvoiceAction(invoiceId)),
    deleteDraft: () => run(() => deleteInvoiceDraft(invoiceId), "leave"),
  };
}
export type InvoiceActionsApi = ReturnType<typeof useInvoiceActions>;
