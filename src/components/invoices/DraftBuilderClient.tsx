"use client";

import { useRouter } from "next/navigation";
import { DraftBuilder } from "@/components/invoices/DraftBuilder";
import { useDraftBuilder } from "@/hooks/useDraftBuilder";
import type { PayerView } from "@/lib/invoicing/types";
import type { PersonalJobView } from "@/lib/personalJobs";

/** The draft builder with its server half: after Save draft it opens the draft's page. */
export function DraftBuilderClient({ payers, jobs, draftId, initialPayerId, initialSelected }: { payers: PayerView[]; jobs: PersonalJobView[]; draftId?: string; initialPayerId: string; initialSelected: string[] }) {
  const router = useRouter();
  const builder = useDraftBuilder({ draftId, initialPayerId, initialSelected, onSaved: (id) => router.push(`/my-work/invoices/${id}`) });
  return <DraftBuilder payers={payers} jobs={jobs} state={builder.state} setPayer={builder.setPayer} toggle={builder.toggle} save={builder.save} />;
}
