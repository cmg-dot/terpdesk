import { getMyProView } from "@/app/actions/subscription";
import { InvoiceList } from "@/components/invoices/InvoiceList";
import { InvoicesNotice } from "@/components/invoices/InvoicesNotice";
import { ProProvider } from "@/components/subscription/ProContext";
import { loadInvoiceList } from "@/lib/invoicing/load";

export const metadata = { title: "Invoices | terpDESK" };
export const dynamic = "force-dynamic";

export default async function InvoicesPage() {
  const [data, pro] = await Promise.all([loadInvoiceList(), getMyProView()]);
  return <ProProvider pro={pro}>{data.status === "ok" ? <InvoiceList invoices={data.invoices} setup={data.setup} /> : <InvoicesNotice problem={data.status} />}</ProProvider>;
}
