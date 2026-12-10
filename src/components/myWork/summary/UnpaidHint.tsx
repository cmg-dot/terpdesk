import Link from "next/link";

/** Why a sent invoice is not in "Collected" yet: it counts once marked paid. Shown only while some are waiting; nothing when none are (or invoices could not be read). */
export function UnpaidHint({ count }: { count: number | null }) {
  if (!count) return null;
  return (
    <p data-unpaid-hint="" className="rounded-2xl bg-[var(--tint)] px-4 py-3 text-[14px] text-[var(--tint-ink)]">
      {`${count} ${count === 1 ? "invoice" : "invoices"} sent but not marked paid. Income counts an invoice once it is marked paid. `}
      <Link href="/my-work/invoices" className="font-semibold underline underline-offset-4">Go to invoices</Link>
    </p>
  );
}
