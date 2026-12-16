"use client";

import { useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronDown, CornerDownRight } from "lucide-react";
import { Bubble } from "@/components/questions/Bubble";
import { Composer } from "@/components/questions/Composer";
import { MAX_ANSWER_LENGTH } from "@/lib/clarificationThread";
import { quoteOf, replyTarget } from "@/lib/questionThread";
import type { QuestionThread } from "@/lib/questionThread";

const WHEN = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const when = (iso: string) => WHEN.format(new Date(iso));

interface Props {
  thread: QuestionThread;
  expanded: boolean;
  onToggle: () => void;
  /** The question a deep link landed on, while its ring is showing. */
  flashId: string | null;
  /** Null when there is no request id to answer on (the composer is hidden). */
  onAnswer: ((questionId: string, answer: string) => Promise<string | null>) | null;
}

/**
 * One interpreter's questions on the job, as a conversation: their questions on the left, the agency's answers on the right. Collapses
 * to a summary line; the composer answers the newest open question, or an earlier one picked with Reply.
 */
export function QuestionThreadCard({ thread, expanded, onToggle, flashId, onAnswer }: Props) {
  const [chosen, setChosen] = useState<string | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const target = replyTarget(thread, chosen);
  const first = thread.name.split(/\s+/)[0] || "the interpreter";
  const open = thread.openIds.length > 0;
  const bodyId = `thread-${thread.key.replace(/[^\w-]/g, "")}`;
  const targetText = thread.bubbles.find((b) => b.kind === "question" && b.id === target)?.text ?? "";
  // The box sits under the last message: say which question it answers unless that is the question right above it.
  const last = thread.bubbles[thread.bubbles.length - 1];
  const labelTarget = thread.openIds.length > 1 || !(last?.kind === "question" && last.id === target);

  return (
    <li className="overflow-hidden rounded-2xl border border-gray-200 bg-white" data-thread={thread.key}>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={expanded}
        aria-controls={bodyId}
        className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--tint-ink)] sm:px-5"
      >
        <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gray-100 text-[13px] font-semibold text-gray-700">
          {thread.initials}
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="truncate text-[15px] font-semibold text-gray-900">{thread.name}</span>
            <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${open ? "bg-amber-100 text-amber-900" : "bg-emerald-100 text-emerald-900"}`}>
              {open ? (thread.openIds.length > 1 ? `${thread.openIds.length} open` : "Open") : "Answered"}
            </span>
          </span>
          <span className="text-xs text-gray-600">
            {thread.total === 1 ? "1 question" : `${thread.total} questions`} · Last {when(thread.lastAt)}
          </span>
        </span>
        <ChevronDown aria-hidden="true" className={`h-5 w-5 shrink-0 text-gray-500 transition-transform duration-200 ${expanded ? "rotate-180" : ""}`} />
      </button>

      <AnimatePresence initial={false}>
        {expanded && (
          <motion.div
            id={bodyId}
            key="body"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
          >
            <div className="space-y-4 border-t border-gray-100 px-4 pb-4 pt-4 sm:px-5">
              <ul className="space-y-3">
                <AnimatePresence initial={false}>
                  {thread.bubbles.map((b) =>
                    b.kind === "question" ? (
                      <Bubble
                        key={b.id}
                        side="theirs"
                        dataQuestion={b.id}
                        flash={flashId === b.id}
                        meta={<time dateTime={b.at}>{when(b.at)}</time>}
                        extra={
                          <>
                            {b.beforeAccepting && <span className="rounded-full bg-amber-100 px-2 py-0.5 font-semibold text-amber-900" data-before-accepting="">Asked before accepting</span>}
                            {b.open && onAnswer && thread.openIds.length > 1 && b.id !== target && (
                              <button
                                type="button"
                                onClick={() => {
                                  setChosen(b.id);
                                  box.current?.focus();
                                }}
                                className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold text-[var(--accent-text)] hover:bg-gray-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tint-ink)]"
                              >
                                <CornerDownRight aria-hidden="true" className="h-3.5 w-3.5" />
                                Reply
                              </button>
                            )}
                          </>
                        }
                      >
                        {b.text}
                      </Bubble>
                    ) : (
                      <Bubble
                        key={b.id}
                        side="mine"
                        top={b.quote ? <p className="mb-1 truncate border-l-2 border-current pl-2 text-xs opacity-80">{b.quote}</p> : undefined}
                        meta={
                          <span data-question-answer="">
                            {b.by ? `${b.by} · ` : ""}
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

              {target && onAnswer && (
                <div className="space-y-2">
                  {labelTarget && (
                    <p className="truncate text-xs text-gray-600" data-answering={target}>
                      Answering: <span className="font-medium text-gray-800">{quoteOf(targetText)}</span>
                    </p>
                  )}
                  <Composer
                    ref={box}
                    id={target}
                    label={`Reply to ${first}`}
                    placeholder="Write your answer"
                    max={MAX_ANSWER_LENGTH}
                    hint={`Only ${first} sees your answer, in terpDESK. Their notice and email never include it.`}
                    sendLabel="Send answer"
                    emptyError="Write your answer."
                    onSend={(text) => onAnswer(target, text)}
                  />
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </li>
  );
}
