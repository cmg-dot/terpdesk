import Link from "next/link";
import { ChevronLeft } from "lucide-react";

/** The way back from an invoice screen outside the tabs: a quiet button, to the invoices list unless told otherwise (Edit goes back to its draft). */
export function BackToInvoices({ href = "/my-work/invoices", label = "Invoices", ariaLabel = "Back to invoices" }: { href?: string; label?: string; ariaLabel?: string }) {
  return (
    <Link
      href={href}
      aria-label={ariaLabel}
      className="-ml-2 inline-flex min-h-11 items-center gap-1 rounded-full px-3 text-[14px] font-medium text-[var(--forest)] transition-colors hover:bg-[var(--surface)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--forest)] sm:min-h-9"
    >
      <ChevronLeft className="h-4 w-4" aria-hidden="true" />
      {label}
    </Link>
  );
}
