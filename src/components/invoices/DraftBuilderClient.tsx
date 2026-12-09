"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { DraftBuilder } from "@/components/invoices/DraftBuilder";
import { PayerSheet } from "@/components/invoices/PayerSheet";
import { useDraftBuilder } from "@/hooks/useDraftBuilder";
import { pageHeading } from "@/hooks/useModalLock";
import type { PayerView, SettingsView } from "@/lib/invoicing/types";
import type { PersonalJobView } from "@/lib/personalJobs";
import type { SignoffMeta } from "@/lib/signoffs/rules";

interface Props {
  payers: PayerView[];
  jobs: PersonalJobView[];
  settings: SettingsView | null;
  signoffs: Record<string, SignoffMeta>;
  draftId?: string;
  initialPayerId: string;
  initialSelected: string[];
}

/**
 * The draft builder with its server half. Add payer opens the payer sheet in place; a new payer is chosen once the refreshed list holds it,
 * and the ticked jobs stay ticked. After Save draft it opens the draft's page.
 */
export function DraftBuilderClient({ payers, jobs, settings, signoffs, draftId, initialPayerId, initialSelected }: Props) {
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const [pendingPayerId, setPendingPayerId] = useState<string | null>(null);
  // The no-payer screen's Add a payer goes away once the first payer exists, so focus then moves to the page heading.
  const firstPayerSaved = useRef(false);
  const builder = useDraftBuilder({ draftId, initialPayerId, initialSelected, onSaved: (id) => router.push(`/my-work/invoices/${id}`) });
  const { setPayer } = builder;
  useEffect(() => {
    if (pendingPayerId && payers.some((p) => p.id === pendingPayerId)) {
      setPayer(pendingPayerId);
      setPendingPayerId(null);
    }
  }, [pendingPayerId, payers, setPayer]);
  return (
    <>
      <DraftBuilder payers={payers} jobs={jobs} settings={settings} signoffs={signoffs} state={builder.state} setPayer={setPayer} toggle={builder.toggle} save={builder.save} onAddPayer={() => setAdding(true)} />
      <PayerSheet
        open={adding}
        editing={null}
        onClose={() => setAdding(false)}
        returnFocus={() => (firstPayerSaved.current ? pageHeading() : null)}
        onSaved={(id) => {
          firstPayerSaved.current = payers.length === 0;
          setAdding(false);
          setPendingPayerId(id);
          router.refresh();
        }}
      />
    </>
  );
}
