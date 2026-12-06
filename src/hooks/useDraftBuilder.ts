"use client";

import { useState } from "react";
import { saveInvoiceDraft } from "@/app/actions/invoices";

export interface DraftBuilderState {
  payerId: string;
  selected: string[];
  saving: boolean;
  error: string;
}

/** The draft builder's choices: the payer, the ticked jobs, and Save draft. The server's answer (and its refusals) is what counts. */
export function useDraftBuilder({ draftId, initialPayerId, initialSelected, onSaved }: { draftId?: string; initialPayerId: string; initialSelected: string[]; onSaved: (id: string) => void }) {
  const [state, setState] = useState<DraftBuilderState>({ payerId: initialPayerId, selected: initialSelected, saving: false, error: "" });
  const setPayer = (payerId: string): void => setState((s) => ({ ...s, payerId, error: "" }));
  const toggle = (jobId: string): void =>
    setState((s) => ({ ...s, error: "", selected: s.selected.includes(jobId) ? s.selected.filter((id) => id !== jobId) : [...s.selected, jobId] }));

  const save = async (): Promise<void> => {
    if (state.saving || state.selected.length === 0 || !state.payerId) return;
    setState((s) => ({ ...s, saving: true, error: "" }));
    try {
      const result = await saveInvoiceDraft({ id: draftId, payerId: state.payerId, jobIds: state.selected });
      if (result.success) onSaved(result.id);
      else setState((s) => ({ ...s, saving: false, error: result.error }));
    } catch {
      setState((s) => ({ ...s, saving: false, error: "Something went wrong. Please try again." }));
    }
  };
  return { state, setPayer, toggle, save };
}
