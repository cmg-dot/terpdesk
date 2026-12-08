"use client";

import { useRef, useState } from "react";
import { approveEmailChange, confirmEmailChange } from "@/app/actions/emailChange";
import type { EmailChangeStage } from "@/lib/emailChange";

const LABEL: Record<EmailChangeStage, string> = { approve: "Approve the change", confirm: "Confirm this address" };

/**
 * The one button of an email-change page. Pressing it (a POST / Server Action) is what spends the link, never opening the page, so mail
 * scanners cannot use it up. A second press while the first is in flight is ignored.
 */
export function EmailChangeButton({ stage, token }: { stage: EmailChangeStage; token: string }) {
  const [submitting, setSubmitting] = useState(false);
  const sent = useRef(false);
  return (
    <form
      action={stage === "approve" ? approveEmailChange : confirmEmailChange}
      onSubmit={(e) => {
        if (sent.current) {
          e.preventDefault();
          return;
        }
        sent.current = true;
        setSubmitting(true);
      }}
    >
      <input type="hidden" name="token" value={token} />
      <button
        type="submit"
        disabled={submitting}
        className="w-full rounded-full bg-[var(--forest)] px-5 py-2.5 text-sm font-medium text-white hover:bg-[var(--forest-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--forest)] focus-visible:ring-offset-2 disabled:opacity-60"
      >
        {submitting ? "Working…" : LABEL[stage]}
      </button>
    </form>
  );
}
