import { getMyProView } from "@/app/actions/subscription";
import { InvoicesNotice } from "@/components/invoices/InvoicesNotice";
import { PayersPageClient } from "@/components/invoices/PayersPageClient";
import { ProProvider } from "@/components/subscription/ProContext";
import { loadPayersPage } from "@/lib/invoicing/load";

export const metadata = { title: "Payers & Rates | terpDESK" };
export const dynamic = "force-dynamic";

export default async function PayersPage() {
  const [data, pro] = await Promise.all([loadPayersPage(), getMyProView()]);
  return <ProProvider pro={pro}>{data.status === "ok" ? <PayersPageClient payers={data.payers} invoiceCounts={data.invoiceCounts} /> : <InvoicesNotice problem={data.status} />}</ProProvider>;
}
