import { redirect } from "next/navigation";
import { getMyProView } from "@/app/actions/subscription";
import { BackToInvoices } from "@/components/invoices/BackToInvoices";
import { DraftBuilderClient } from "@/components/invoices/DraftBuilderClient";
import { InvoicesNotice } from "@/components/invoices/InvoicesNotice";
import { ProProvider } from "@/components/subscription/ProContext";
import { loadBuilder } from "@/lib/invoicing/load";

export const metadata = { title: "Edit draft invoice | terpDESK" };
export const dynamic = "force-dynamic";

export default async function EditDraftPage({ params }: { params: { id: string } }) {
  const [data, pro] = await Promise.all([loadBuilder(params.id), getMyProView()]);
  // Only a draft can be changed: a sent invoice is frozen, so its page is the place to be.
  if (data.status === "not_draft") redirect(`/my-work/invoices/${params.id}`);
  return (
    <div className="mx-auto w-full max-w-[1000px] space-y-6 p-4 pb-24 antialiased sm:p-6 xl:max-w-[1200px]">
      <BackToInvoices href={`/my-work/invoices/${params.id}`} label="Draft" ariaLabel="Back to the draft" />
      <h1 className="text-[28px] font-semibold tracking-tight text-[var(--ink)]">Edit draft invoice</h1>
      <ProProvider pro={pro}>
        {data.status === "ok" && data.draft ? (
          <DraftBuilderClient payers={data.payers} jobs={data.jobs} settings={data.settings} signoffs={data.signoffs} draftId={data.draft.id} initialPayerId={data.draft.payerId} initialSelected={data.draft.jobIds} />
        ) : (
          <InvoicesNotice problem={data.status === "ok" ? "error" : data.status} />
        )}
      </ProProvider>
    </div>
  );
}
