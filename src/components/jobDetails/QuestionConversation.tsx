"use client";

import { useState } from "react";
import { AnimatePresence, MotionConfig } from "framer-motion";
import { MessageCircleQuestion } from "lucide-react";
import { Bubble } from "@/components/questions/Bubble";
import { Composer } from "@/components/questions/Composer";
import { ASK_HINT, MAX_QUESTION_LENGTH, askAgency } from "@/components/jobDetails/ClarificationButton";
import type { ClarificationTarget } from "@/components/jobDetails/ClarificationButton";
import { interpreterConversation } from "@/lib/questionThread";
import type { OwnQuestion } from "@/lib/clarificationThread";
import type { AgencyMessage } from "@/lib/requestActivity";

interface Props {
  /** Null while loading. */
  questions: OwnQuestion[] | null;
  messages: AgencyMessage[] | null;
  error?: string | null;
  timeZone?: string;
  target: ClarificationTarget;
  /** A pending offer: asking keeps it open. */
  pending?: boolean;
}

function whenIn(timeZone?: string) {
  return (iso: string): string => {
    try {
      return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", ...(timeZone ? { timeZone, timeZoneName: "short" } : {}) }).format(new Date(iso));
    } catch {
      return new Date(iso).toLocaleString();
    }
  };
}

/**
 * The interpreter's side of the conversation about one job (the app's job page and the secure job-details page): their own questions
 * on the right, the agency's messages and answers on the left, and the "Ask the agency" box.
 */
export function QuestionConversation({ questions, messages, error = null, timeZone, target, pending = false }: Props) {
  const [asked, setAsked] = useState<OwnQuestion[]>([]);
  const when = whenIn(timeZone);
  const loading = !error && (questions === null || messages === null);
  const bubbles = loading || error ? [] : interpreterConversation([...(questions ?? []), ...asked], messages ?? []);

  return (
    <MotionConfig reducedMotion="user">
      <section aria-labelledby="job-conversation-heading" className="rounded-2xl border border-gray-200 bg-white p-5 sm:p-6" data-job-conversation="">
        <h2 id="job-conversation-heading" className="mb-4 flex items-center gap-2 text-[17px] font-semibold text-[var(--ink)]">
          <span aria-hidden="true" className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--tint)] text-[var(--tint-ink)]">
            <MessageCircleQuestion className="h-[18px] w-[18px]" />
          </span>
          Questions and messages
        </h2>
        {error ? (
          <p role="alert" className="mb-4 text-sm text-red-700">{error}</p>
        ) : loading ? (
          <p className="mb-4 text-sm text-gray-600">Loading messages…</p>
        ) : bubbles.length === 0 ? (
          <p className="mb-4 text-[14px] text-gray-600">No messages about this job yet.</p>
        ) : (
          <ul className="mb-5 space-y-3">
            <AnimatePresence initial={false}>
              {bubbles.map((b) =>
                b.side === "me" ? (
                  <Bubble key={b.id} side="mine" meta={<span>You · <time dateTime={b.at}>{when(b.at)}</time></span>}>
                    {b.text}
                  </Bubble>
                ) : (
                  <Bubble
                    key={b.id}
                    side="theirs"
                    top={b.kind === "answer" ? <span className="mb-1 inline-block rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-900">Answer</span> : undefined}
                    meta={
                      <span>
                        {b.from ? `${b.from} · ` : "The agency · "}
                        <time dateTime={b.at}>{when(b.at)}</time>
                      </span>
                    }
                  >
                    {b.text}
                  </Bubble>
                ),
              )}
            </AnimatePresence>
          </ul>
        )}
        <Composer
          id={target.kind === "app" ? target.offerId : "link"}
          label="Ask the agency"
          placeholder="For example: What is the suite number?"
          max={MAX_QUESTION_LENGTH}
          minLength={3}
          hint={pending ? `${ASK_HINT} The offer stays open.` : ASK_HINT}
          sendLabel="Send question"
          emptyError="Please write your question."
          onSend={async (text) => {
            const result = await askAgency(target, text);
            if (!result.success) return result.error;
            setAsked((prev) => [...prev, { id: `sent-${prev.length}`, question: text, askedAt: new Date().toISOString() }]);
            return null;
          }}
        />
      </section>
    </MotionConfig>
  );
}
