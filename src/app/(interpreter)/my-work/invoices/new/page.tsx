import Link from "next/link";
import { getMyProView } from "@/app/actions/subscription";
import { DraftBuilderClient } from "@/components/invoices/DraftBuilderClient";
import { InvoicesNotice } from "@/components/invoices/InvoicesNotice";
import { ProProvider } from "@/components/subscription/ProContext";
import { loadBuilder } from "@/lib/invoicing/load";

export const metadata = { title: "New invoice | terpDESK" };
export const dynamic = "force-dynamic";

export default async function NewInvoicePage() {
  const [data, pro] = await Promise.all([loadBuilder(), getMyProView()]);
  return (
    <div className="mx-auto w-full max-w-[1000px] space-y-6 p-4 pb-24 antialiased sm:p-6">
      <Link href="/my-work/invoices" className="text-[13px] font-medium text-[var(--forest)] underline">All invoices</Link>
      <h1 className="text-[28px] font-semibold tracking-tight text-[var(--ink)]">New invoice</h1>
      <ProProvider pro={pro}>
        {data.status === "ok" ? <DraftBuilderClient payers={data.payers} jobs={data.jobs} initialPayerId={data.payers[0]?.id ?? ""} initialSelected={[]} /> : <InvoicesNotice problem={data.status === "not_draft" ? "error" : data.status} />}
      </ProProvider>
    </div>
  );
}
