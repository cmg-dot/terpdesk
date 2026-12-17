import { ShieldAlert } from "lucide-react";
import { CLIENT_BLOCK_REASON_LABEL } from "@/lib/clientConflict";
import type { ClientBlockReason, ClientConflicts } from "@/lib/clientConflict";

/** "Client conflict" after a name in the recipient lists, or "" when they are not on this client's do-not-assign list. Pure. */
export const clientConflictTag = (conflicts: ClientConflicts | undefined, interpreterId: string): string =>
  conflicts && interpreterId in conflicts ? "Client conflict" : "";

/**
 * The picked interpreter is on this client's do-not-assign list (lib/clientConflict.ts): warn-only, like "Do not book". Shown in the offer
 * form (above Auto-book, which uses the same pick) and in Directly assign / Record past booking.
 */
export function ClientConflictWarning({ name, reason }: { name: string; reason: ClientBlockReason | null }) {
  return (
    <p role="status" data-client-conflict="" className="mt-3 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-xs leading-relaxed text-amber-900">
      <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>
        <strong className="font-semibold">Client conflict:</strong> {name} is on this client&apos;s do-not-assign list
        {reason ? ` (${CLIENT_BLOCK_REASON_LABEL[reason]})` : ""}. You can still go ahead.
      </span>
    </p>
  );
}
