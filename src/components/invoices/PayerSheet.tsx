"use client";

import { useRef } from "react";
import { EMPTY_PAYER, PayerForm } from "@/components/invoices/PayerForm";
import type { PayerFormValues } from "@/components/invoices/PayerForm";
import { Sheet } from "@/components/ui/Sheet";
import { payerFormValues } from "@/lib/invoicing/payerForm";
import type { PayerView } from "@/lib/invoicing/types";

interface Props {
  open: boolean;
  /** The payer being edited, or null to add one. */
  editing: PayerView | null;
  onClose: () => void;
  onSaved: (id: string) => void;
  /** Passed to the sheet: where focus goes on close (see Sheet). */
  returnFocus?: () => HTMLElement | null;
}

/** Adding or editing a payer, in the shared sheet. A stray Escape or tap outside never throws away what was typed. */
export function PayerSheet({ open, editing, onClose, onSaved, returnFocus }: Props) {
  const dirty = useRef(false);
  const close = (): void => {
    dirty.current = false;
    onClose();
  };
  return (
    <Sheet open={open} onClose={close} canDismiss={() => !dirty.current} title={editing ? "Edit payer" : "Add a payer"} description="The organization you bill, and the rate you charge it." size="md" returnFocus={returnFocus}>
      {open && (
        <PayerForm
          key={editing?.id ?? "new"}
          embedded
          initial={editing ? (payerFormValues(editing) as PayerFormValues) : EMPTY_PAYER}
          editingId={editing?.id}
          onDirty={(d) => (dirty.current = d)}
          onSaved={(id) => {
            dirty.current = false;
            onSaved(id);
          }}
          onCancel={close}
        />
      )}
    </Sheet>
  );
}
