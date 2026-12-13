"use client";

import { CLIENT_REQUESTED_LABEL } from "@/lib/clientRequested";

/**
 * "Client requested" on an offer or a direct assignment (lib/clientRequested.ts). Ticked by default only when the picked interpreter's
 * full name matches the request's requested name; staff can change it. The interpreter sees it on the offer email and in the app.
 */
export function ClientRequestedCheckbox({ checked, onChange }: { checked: boolean; onChange: (next: boolean) => void }) {
  return (
    <label className="mt-3 flex min-h-[44px] cursor-pointer items-start gap-3 sm:min-h-0" data-client-requested-toggle="">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 h-4 w-4 rounded border-gray-300 text-[var(--forest)] focus:ring-[var(--forest)]"
      />
      <span className="text-sm text-gray-700">
        <span className="font-medium text-[var(--ink)]">{CLIENT_REQUESTED_LABEL}</span>
        <span className="block text-xs text-[var(--sage)]">The interpreter is told the client asked for them by name.</span>
      </span>
    </label>
  );
}
