import { getMyProView } from "@/app/actions/subscription";
import { BusinessDetailsClient } from "@/components/invoices/BusinessDetailsClient";
import { InvoicesNotice } from "@/components/invoices/InvoicesNotice";
import { ProProvider } from "@/components/subscription/ProContext";
import { loadBusinessPage } from "@/lib/invoicing/load";

export const metadata = { title: "Business Details | terpDESK" };
export const dynamic = "force-dynamic";

export default async function BusinessDetailsPage() {
  const [data, pro] = await Promise.all([loadBusinessPage(), getMyProView()]);
  return (
    <ProProvider pro={pro}>
      {data.status === "ok" ? <BusinessDetailsClient settings={data.settings} numberingStarted={data.numberingStarted} /> : <InvoicesNotice problem={data.status} />}
    </ProProvider>
  );
}
