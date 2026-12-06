import { getMyProView } from "@/app/actions/subscription";
import { InvoiceDetailClient } from "@/components/invoices/InvoiceDetailClient";
import { InvoicesNotice } from "@/components/invoices/InvoicesNotice";
import { ProProvider } from "@/components/subscription/ProContext";
import { loadInvoiceDetail } from "@/lib/invoicing/load";

export const metadata = { title: "Invoice | terpDESK" };
export const dynamic = "force-dynamic";

export default async function InvoicePage({ params }: { params: { id: string } }) {
  const [data, pro] = await Promise.all([loadInvoiceDetail(params.id), getMyProView()]);
  return (
    <div className="mx-auto w-full max-w-[1000px] space-y-6 p-4 pb-24 antialiased sm:p-6">
      <ProProvider pro={pro}>
        {data.status === "ok" ? <InvoiceDetailClient invoice={data.invoice} settings={data.settings} today={data.today} /> : <InvoicesNotice problem={data.status} />}
      </ProProvider>
    </div>
  );
}
