"use client";

import { useEffect, useRef, useState } from "react";
import { useParams, useSearchParams } from "next/navigation";
import { MotionConfig, useReducedMotion } from "framer-motion";
import { MessageCircleQuestion } from "lucide-react";
import { answerQuestion } from "@/app/actions/clarificationReply";
import { QuestionThreadCard } from "@/components/requests/QuestionThreadCard";
import { invalidateKey } from "@/lib/clientCache";
import { buildThreads, countLabel, deepLinkTarget, startsExpanded } from "@/lib/questionThread";
import type { SentAnswers } from "@/lib/questionThread";

const FLASH_MS = 1800;

/**
 * Agency request page: questions interpreters sent ("Request clarification" once booked, "Ask a question" on a pending offer), one
 * conversation per interpreter. Shown only here (never emailed), because a question may mention the client. Hidden when there are
 * none. Conversations with an open question (or the one `?question=` names) start open; answered ones start collapsed.
 */
export function ClarificationsCard({ clarifications }: { clarifications: unknown }) {
  const params = useParams<{ id?: string }>();
  const requestId = typeof params?.id === "string" ? params.id : "";
  const search = useSearchParams();
  const reduced = useReducedMotion();
  // Answers sent from this card show at once, before the page's data is reloaded.
  const [sent, setSent] = useState<SentAnswers>({});
  // Only conversations someone opened or closed are kept here; the rest follow startsExpanded.
  const [toggled, setToggled] = useState<Record<string, boolean>>({});
  const [flashId, setFlashId] = useState<string | null>(null);
  const landed = useRef<string | null>(null);

  const threads = buildThreads(clarifications, sent);
  const link = deepLinkTarget(search?.get("question"), threads);
  const linkId = link?.questionId ?? null;

  useEffect(() => {
    if (!linkId || landed.current === linkId) return;
    landed.current = linkId;
    const frame = requestAnimationFrame(() => {
      document.querySelector(`[data-question="${linkId}"]`)?.scrollIntoView({ block: "center", behavior: reduced ? "auto" : "smooth" });
      setFlashId(linkId);
    });
    const timer = window.setTimeout(() => setFlashId(null), FLASH_MS);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, [linkId, reduced]);

  if (threads.length === 0) return null;

  const answer = async (key: string, questionId: string, text: string): Promise<string | null> => {
    const result = await answerQuestion({ requestId, questionId, answer: text });
    if (!result.success) return result.error;
    // Cached counts of open questions (the dashboard's) are now out of date.
    invalidateKey("dashboard-summary");
    setToggled((prev) => ({ ...prev, [key]: true }));
    setSent((prev) => ({ ...prev, [questionId]: { answer: text, at: new Date().toISOString() } }));
    return null;
  };

  return (
    <MotionConfig reducedMotion="user">
      <section id="questions" aria-labelledby="interpreter-questions-heading" className="mb-6 scroll-mt-24 rounded-2xl border border-gray-200 bg-white p-4 shadow-sm sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h2 id="interpreter-questions-heading" className="flex items-center gap-2 text-[17px] font-semibold text-gray-900">
            <span aria-hidden="true" className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--tint)] text-[var(--tint-ink)]">
              <MessageCircleQuestion className="h-[18px] w-[18px]" />
            </span>
            Questions from interpreters
          </h2>
          <span className="rounded-full bg-gray-100 px-2.5 py-1 text-xs font-semibold text-gray-700" data-questions-count="">{countLabel(threads)}</span>
        </div>
        <ul className="space-y-3">
          {threads.map((t) => (
            <QuestionThreadCard
              key={t.key}
              thread={t}
              expanded={toggled[t.key] ?? startsExpanded(t, linkId)}
              onToggle={() => setToggled((prev) => ({ ...prev, [t.key]: !(prev[t.key] ?? startsExpanded(t, linkId)) }))}
              flashId={flashId}
              onAnswer={requestId ? (questionId, text) => answer(t.key, questionId, text) : null}
            />
          ))}
        </ul>
        <p className="mt-4 text-xs text-gray-600">If you change the job, the interpreter is emailed what changed automatically.</p>
      </section>
    </MotionConfig>
  );
}
