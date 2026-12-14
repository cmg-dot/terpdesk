import Link from "next/link";
import { getMyProView } from "@/app/actions/subscription";
import { UpgradePanel } from "@/components/subscription/UpgradePanel";

export const metadata = { title: "Interpreter Pro | terpDESK" };
export const dynamic = "force-dynamic";

/**
 * Interpreter Pro: where the signed-in interpreter stands (trial, subscribed, lapsed) and how to upgrade or manage billing. The middleware
 * requires an interpreter session. Pro is granted only by Stripe's webhook, never by arriving here with `?status=success`.
 */
export default async function UpgradePage({ searchParams }: { searchParams?: { status?: string | string[] } }) {
  const pro = await getMyProView();
  const raw = Array.isArray(searchParams?.status) ? searchParams?.status[0] : searchParams?.status;
  const status = raw === "success" || raw === "cancelled" ? raw : null;

  return (
    <div className="mx-auto w-full max-w-[720px] space-y-6 p-4 pb-24 antialiased sm:p-6">
      <div className="space-y-2">
        <h1 className="text-[28px] font-semibold tracking-tight text-[var(--ink)]">Interpreter Pro</h1>
        <p className="text-[15px] text-[var(--sage)]">
          Your personal jobs and mileage, personal invoices, expenses and tax summary, glossary, renewal tracker, calendar feed and open-times links. Agency work is always free.
        </p>
      </div>
      <UpgradePanel pro={pro} status={status} />
      <Link href="/interpreter-home" className="inline-flex min-h-11 items-center text-[14px] font-medium text-[var(--forest)] underline">
        Back to Home
      </Link>
    </div>
  );
}
