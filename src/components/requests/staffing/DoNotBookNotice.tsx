import { AlertTriangle } from "lucide-react";

/**
 * "Please do not book ..." on the request (lib/interpreterRequestText.ts). Warn-only (owner, 2026-12-14): Staffing shows who not to book,
 * and picking that person in the offer composer (which holds Auto-book) or in Directly assign shows a warning. Staff can still go ahead.
 */
export function DoNotBookBadge({ names }: { names: readonly string[] }) {
  if (names.length === 0) return null;
  return (
    <div data-do-not-book="" className="mb-4 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
      <span className="font-semibold">Do not book: {names.join(", ")}</span>
    </div>
  );
}

export function DoNotBookWarning({ name }: { name: string }) {
  return (
    <p role="alert" data-do-not-book-warning="" className="mt-3 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-950">
      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" aria-hidden="true" />
      <span>
        <span className="font-semibold">The request asks not to book {name}.</span> You can still go ahead if you have checked with the requester.
      </span>
    </p>
  );
}
