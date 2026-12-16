"use client";

import { useEffect, useState } from "react";
import { getMyJobMessages, getMyJobQuestions } from "@/app/actions/jobMessages";
import type { OwnQuestion } from "@/lib/clarificationThread";
import type { AgencyMessage } from "@/lib/requestActivity";
import { QuestionConversation } from "@/components/jobDetails/QuestionConversation";
import { getIanaZone } from "@/utils/timezone";

/**
 * App job page: the conversation with the agency about this job (their messages and answers, this interpreter's own questions) and
 * the "Ask the agency" box: on a booking, or on a pending offer before accepting or declining.
 */
export function JobQuestionsAndMessages({ offerId, timeZone, pending = false }: { offerId: string; timeZone?: string; pending?: boolean }) {
  const [messages, setMessages] = useState<AgencyMessage[] | null>(null);
  const [questions, setQuestions] = useState<OwnQuestion[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([getMyJobMessages(offerId), getMyJobQuestions(offerId)])
      .then(([m, q]) => {
        if (cancelled) return;
        if (!m.success) return setError(m.error);
        setMessages(m.messages);
        // Their own questions are a nicety: if they cannot be read, the agency's messages still show.
        setQuestions(q.success ? q.questions : []);
      })
      .catch(() => !cancelled && setError("We could not load messages for this job."));
    return () => {
      cancelled = true;
    };
  }, [offerId]);

  return <QuestionConversation questions={questions} messages={messages} error={error} timeZone={getIanaZone(timeZone)} target={{ kind: "app", offerId }} pending={pending} />;
}
