import Link from "next/link";
import { getMyProView } from "@/app/actions/subscription";
import { InvoicesNotice } from "@/components/invoices/InvoicesNotice";
import { PayersPageClient } from "@/components/invoices/PayersPageClient";
import { ProProvider } from "@/components/subscription/ProContext";
import { loadPayersPage } from "@/lib/invoicing/load";

export const metadata = { title: "Payers | terpDESK" };
export const dynamic = "force-dynamic";

export default async function PayersPage() {
  const [data, pro] = await Promise.all([loadPayersPage(), getMyProView()]);
  return (
    <div className="mx-auto w-full max-w-[1000px] space-y-6 p-4 pb-24 antialiased sm:p-6">
      <Link href="/my-work/invoices" className="text-[13px] font-medium text-[var(--forest)] underline">All invoices</Link>
      <h1 className="text-[28px] font-semibold tracking-tight text-[var(--ink)]">Payers and business details</h1>
      <ProProvider pro={pro}>{data.status === "ok" ? <PayersPageClient payers={data.payers} settings={data.settings} invoiceCounts={data.invoiceCounts} numberingStarted={data.numberingStarted} /> : <InvoicesNotice problem={data.status} />}</ProProvider>
    </div>
  );
}
