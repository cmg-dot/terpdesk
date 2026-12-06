import { NOT_LINKED, NOT_READY } from "@/lib/invoicing/copy";

const MESSAGES = {
  not_ready: NOT_READY,
  not_linked: NOT_LINKED,
  error: "We could not load your invoices. Please refresh the page.",
  not_found: "That invoice could not be found.",
} as const;

/** The panel that says why an invoicing screen has nothing to show. */
export function InvoicesNotice({ problem }: { problem: keyof typeof MESSAGES }) {
  return (
    <div role="alert" className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900">
      {MESSAGES[problem]}
    </div>
  );
}
