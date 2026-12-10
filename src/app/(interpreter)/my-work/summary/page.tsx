import { BackToInvoices } from "@/components/invoices/BackToInvoices";
import { QuarterlySummary } from "@/components/myWork/summary/QuarterlySummary";
import { loadQuarterlySummary } from "@/lib/summary/load";

export const metadata = { title: "Quarterly summary | terpDESK" };
export const dynamic = "force-dynamic";

/** Income, expenses and miles by calendar quarter, for the signed-in interpreter. Read only, so it shows whether or not Pro has lapsed. */
export default async function QuarterlySummaryPage({ searchParams }: { searchParams: { year?: string } }) {
  const data = await loadQuarterlySummary(searchParams.year);
  return (
    <div className="mx-auto w-full max-w-[1000px] space-y-6 p-4 pb-24 antialiased sm:p-6">
      <div className="space-y-2">
        <BackToInvoices href="/my-work" label="My work" ariaLabel="Back to My work" />
        <h1 className="text-[28px] font-semibold tracking-tight text-[var(--ink)]">Quarterly summary</h1>
        <p className="max-w-3xl text-[15px] text-[var(--sage)]">Your freelance money by quarter: what you were paid on your invoices, what you spent, and miles driven. Handy when you set money aside for taxes or meet your accountant. Private to you: agencies never see it.</p>
      </div>
      {data.status === "ok" ? (
        <QuarterlySummary data={data} />
      ) : (
        <p role="alert" className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900">Your sign-in is not linked to an interpreter profile yet.</p>
      )}
    </div>
  );
}
