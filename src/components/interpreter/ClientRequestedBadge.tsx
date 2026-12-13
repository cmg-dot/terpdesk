import { Star } from "lucide-react";
import { CLIENT_REQUESTED_LABEL } from "@/lib/clientRequested";

/**
 * "Client requested": the client asked for this interpreter by name (staff marked the offer or assignment, lib/clientRequested.ts).
 * The words carry the meaning; the star is decoration. One line at any width.
 */
export function ClientRequestedBadge({ className = "" }: { className?: string }) {
  return (
    <span
      data-client-requested=""
      className={`inline-flex h-6 shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-amber-200 bg-amber-50 px-2.5 text-xs font-semibold text-amber-900 ${className}`}
    >
      <Star className="h-3.5 w-3.5" aria-hidden="true" />
      {CLIENT_REQUESTED_LABEL}
    </span>
  );
}
