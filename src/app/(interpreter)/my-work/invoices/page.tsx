import { getMyProView } from "@/app/actions/subscription";
import { InvoiceList } from "@/components/invoices/InvoiceList";
import { InvoicesNotice } from "@/components/invoices/InvoicesNotice";
import { ProProvider } from "@/components/subscription/ProContext";
import { loadInvoiceList } from "@/lib/invoicing/load";

export const metadata = { title: "Invoices | terpDESK" };
export const dynamic = "force-dynamic";

export default async function InvoicesPage() {
  const [data, pro] = await Promise.all([loadInvoiceList(), getMyProView()]);
  return (
    <div className="mx-auto w-full max-w-[1000px] space-y-6 p-4 pb-24 antialiased sm:p-6">
      <div className="space-y-2">
        <h1 className="text-[28px] font-semibold tracking-tight text-[var(--ink)]">Invoices</h1>
        <p className="max-w-3xl text-[15px] text-[var(--sage)]">
          Invoices for the work you do on your own, built from your personal jobs. Private to you: agencies never see them.
        </p>
      </div>
      <ProProvider pro={pro}>{data.status === "ok" ? <InvoiceList invoices={data.invoices} /> : <InvoicesNotice problem={data.status} />}</ProProvider>
    </div>
  );
}
