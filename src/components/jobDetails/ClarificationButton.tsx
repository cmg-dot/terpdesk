"use client";

import { useState } from "react";
import { MessageCircleQuestion } from "lucide-react";
import { requestJobClarification, requestJobClarificationInApp } from "@/app/actions/jobClarification";
import type { ClarificationResult } from "@/app/actions/jobClarification";
import { Composer } from "@/components/questions/Composer";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export const MAX_QUESTION_LENGTH = 500;
export const ASK_HINT = "Only agency staff see your question, in terpDESK. Their reply shows on this job.";

/**
 * "Ask a question": a short question for the agency (e.g. "Suite number?"). From the secure job-details page (the signed link
 * authorizes it) or the app (the session does). Either way the question is only shown to agency staff inside terpDESK, and their
 * reply comes back to this interpreter only.
 */
export type ClarificationTarget = { kind: "link"; token: string } | { kind: "app"; offerId: string };

export const askAgency = (target: ClarificationTarget, question: string): Promise<ClarificationResult> =>
  target.kind === "link" ? requestJobClarification({ token: target.token, question }) : requestJobClarificationInApp({ offerId: target.offerId, question });

interface Props {
  target: ClarificationTarget;
  /** The button's words ("Ask a question" on a pending offer). */
  label?: string;
  /** Home's offer card: a small button that sits beside Review / Accept. */
  compact?: boolean;
}

/** Home's offer card: the question box in a dialog (the job pages have it inline, see QuestionConversation). */
export function ClarificationButton({ target, label = "Ask a question", compact = false }: Props) {
  const [open, setOpen] = useState(false);
  const [sent, setSent] = useState(false);

  return (
    // Compact (Home's offer card): the button is one item of the card's button row (display: contents), and the "sent" note below
    // takes a full row of its own at the end of that row, so nothing is squeezed or pushed past the card.
    <div className={compact ? "contents" : "flex flex-col items-center gap-2"}>
      <button
        type="button"
        onClick={() => {
          setSent(false);
          setOpen(true);
        }}
        className={
          compact
            ? "inline-flex items-center justify-center gap-1.5 rounded-full border border-gray-200 bg-white px-4 py-2 text-[13px] font-medium text-gray-700 transition-colors hover:text-[var(--ink)]"
            : "inline-flex items-center gap-2 rounded-full border border-gray-300 bg-white px-5 py-2.5 text-sm font-medium text-gray-800 hover:bg-gray-50"
        }
      >
        <MessageCircleQuestion className="h-4 w-4" aria-hidden="true" />
        {label}
      </button>
      {sent && (
        <p role="status" className={`${compact ? "order-last w-full basis-full text-xs" : "text-sm"} font-medium text-emerald-700`}>
          Sent. The agency&apos;s reply will show on this job.
        </p>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Ask the agency</DialogTitle>
            <DialogDescription>A short question about this offer. It stays open while you wait.</DialogDescription>
          </DialogHeader>
          <Composer
            id={`dialog-${target.kind === "app" ? target.offerId : "link"}`}
            label="Your question"
            placeholder="For example: What is the suite number?"
            max={MAX_QUESTION_LENGTH}
            minLength={3}
            hint={ASK_HINT}
            sendLabel="Send question"
            emptyError="Please write your question."
            onSend={async (text) => {
              const result = await askAgency(target, text);
              if (!result.success) return result.error;
              setSent(true);
              setOpen(false);
              return null;
            }}
          />
        </DialogContent>
      </Dialog>
    </div>
  );
}
