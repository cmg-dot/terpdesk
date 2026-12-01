"use client";

import { useState } from "react";
import { format } from "date-fns";
import { CARD_BUTTON, CARD_OUTLINE } from "@/components/calendar/interpreter/cardStyles";
import type { ShareBusy } from "@/hooks/useShareLinks";
import type { ShareLinkSummary } from "@/lib/availabilityShare/store";

/** One link that is on: its private label, when it ends, when it was last opened, and Revoke (asked twice). */

const shortDate = (iso: string): string => format(new Date(iso), "MMM d");

export function ShareLinkRow({ link, busy, onRevoke }: { link: ShareLinkSummary; busy: ShareBusy; onRevoke: (linkId: string) => void }) {
  const [confirming, setConfirming] = useState(false);
  return (
    <li className="space-y-3 py-3" data-share-link={link.id}>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="break-words text-[14px] font-semibold text-[var(--ink)]">{link.label}</p>
          <p className="text-[12px] text-[var(--sage)]">
            {`expires ${shortDate(link.expiresAt)}`} · {link.lastViewedAt ? `last opened ${shortDate(link.lastViewedAt)}` : "not opened yet"}
          </p>
        </div>
        {!confirming && (
          <button type="button" disabled={busy !== null} onClick={() => setConfirming(true)} className={`${CARD_OUTLINE} shrink-0 self-start text-red-700 hover:bg-red-50 sm:self-auto`} aria-label={`Revoke ${link.label}`}>
            {busy === link.id ? "Revoking..." : "Revoke"}
          </button>
        )}
      </div>
      {confirming && (
        <div className="space-y-3 rounded-xl border border-[var(--banner-edge)] bg-[var(--canvas)] p-4" role="alertdialog" aria-label={`Revoke ${link.label}`}>
          <p className="text-[13px] text-[var(--ink)]">Turn this link off? Anyone using it will see that it is not available.</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy !== null} onClick={() => { setConfirming(false); onRevoke(link.id); }} className={`${CARD_BUTTON} bg-red-600 text-white hover:bg-red-700`}>
              Yes, revoke
            </button>
            <button type="button" onClick={() => setConfirming(false)} className={CARD_OUTLINE}>Keep it</button>
          </div>
        </div>
      )}
    </li>
  );
}
