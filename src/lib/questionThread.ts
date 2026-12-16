import { ANSWER_PREFIX, isAnswered, readClarifications } from "@/lib/clarificationThread";
import type { OwnQuestion } from "@/lib/clarificationThread";
import type { AgencyMessage } from "@/lib/requestActivity";

/**
 * Questions as conversations, for both sides. Pure (client-safe). A question has at most one answer (lib/clarificationThread.ts), so
 * a conversation is one interpreter's questions on the job in time order, with each answer after the question it answers.
 */

export type ThreadBubble =
  | { kind: "question"; id: string; text: string; at: string; beforeAccepting: boolean; open: boolean }
  | { kind: "answer"; id: string; questionId: string; text: string; at: string; by: string | null; quote: string | null };

export interface QuestionThread {
  key: string;
  name: string;
  initials: string;
  bubbles: ThreadBubble[];
  /** Unanswered questions, oldest first. */
  openIds: string[];
  questionIds: string[];
  total: number;
  lastAt: string;
}

/** Answers sent from the card this visit, shown before the page's data reloads. */
export type SentAnswers = Record<string, { answer: string; at: string }>;

const MAX_QUESTIONS = 20;
const QUOTE_MAX = 72;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const time = (iso: string) => Date.parse(iso) || 0;

export function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  const first = words[0][0];
  return (words.length > 1 ? first + words[words.length - 1][0] : first).toUpperCase();
}

/** One line of a question, short enough to quote above an answer or the composer. */
export const quoteOf = (text: string): string => {
  const line = text.trim().split("\n")[0].trim();
  return line.length > QUOTE_MAX ? `${line.slice(0, QUOTE_MAX).trimEnd()}…` : line;
};

export function buildThreads(value: unknown, sent: SentAnswers = {}): QuestionThread[] {
  const groups = new Map<string, QuestionThread>();
  for (const c of readClarifications(value).slice(0, MAX_QUESTIONS).reverse()) {
    const key = c.interpreterId ? `id:${c.interpreterId}` : c.interpreterName ? `name:${c.interpreterName}` : `q:${c.id}`;
    const name = c.interpreterName || "Interpreter";
    const thread = groups.get(key) ?? { key, name, initials: initialsOf(name), bubbles: [], openIds: [], questionIds: [], total: 0, lastAt: c.askedAt };
    thread.name = name;
    thread.initials = initialsOf(name);
    const local = !isAnswered(c) ? sent[c.id] : undefined;
    const answer = isAnswered(c) ? { text: c.answer ?? "", at: c.answeredAt ?? c.askedAt, by: c.answeredBy ?? null } : local ? { text: local.answer, at: local.at, by: "You" } : null;
    thread.bubbles.push({ kind: "question", id: c.id, text: c.question, at: c.askedAt, beforeAccepting: c.beforeAccepting === true, open: !answer });
    if (answer) thread.bubbles.push({ kind: "answer", id: `${c.id}:answer`, questionId: c.id, text: answer.text, at: answer.at, by: answer.by, quote: null });
    else thread.openIds.push(c.id);
    thread.questionIds.push(c.id);
    thread.total += 1;
    groups.set(key, thread);
  }
  const threads = Array.from(groups.values());
  for (const t of threads) {
    const questions = new Map(t.bubbles.flatMap((b) => (b.kind === "question" ? [[b.id, b.text] as const] : [])));
    t.bubbles.sort((a, b) => time(a.at) - time(b.at) || (a.kind === "question" ? -1 : 1) - (b.kind === "question" ? -1 : 1));
    t.bubbles = t.bubbles.map((b, i) => {
      if (b.kind !== "answer") return b;
      const prev = t.bubbles[i - 1];
      return prev?.kind === "question" && prev.id === b.questionId ? b : { ...b, quote: quoteOf(questions.get(b.questionId) ?? "") };
    });
    t.lastAt = t.bubbles[t.bubbles.length - 1]?.at ?? t.lastAt;
  }
  return threads.sort((a, b) => Number(b.openIds.length > 0) - Number(a.openIds.length > 0) || time(b.lastAt) - time(a.lastAt));
}

export function countLabel(threads: QuestionThread[]): string {
  const total = threads.reduce((n, t) => n + t.total, 0);
  const open = threads.reduce((n, t) => n + t.openIds.length, 0);
  return open > 0 ? `${open} open · ${total} total` : `All answered · ${total} total`;
}

/** The question a `?question=` link names, when it is a question on this request. */
export function deepLinkTarget(param: string | null | undefined, threads: QuestionThread[]): { threadKey: string; questionId: string } | null {
  if (!param || !UUID.test(param)) return null;
  const thread = threads.find((t) => t.questionIds.includes(param));
  return thread ? { threadKey: thread.key, questionId: param } : null;
}

export const startsExpanded = (thread: QuestionThread, deepLinkId: string | null): boolean =>
  thread.openIds.length > 0 || (deepLinkId !== null && thread.questionIds.includes(deepLinkId));

/** The question the composer answers: the one a Reply picked if it is still open, else the newest open one. */
export function replyTarget(thread: QuestionThread, chosen: string | null): string | null {
  if (chosen && thread.openIds.includes(chosen)) return chosen;
  return thread.openIds[thread.openIds.length - 1] ?? null;
}

export type ConversationBubble =
  | { side: "me"; kind: "question"; id: string; text: string; at: string }
  | { side: "agency"; kind: "answer" | "message"; id: string; text: string; at: string; from: string | null };

/** The interpreter's side: their own questions and the agency's messages to them, oldest first. */
export function interpreterConversation(questions: OwnQuestion[], messages: AgencyMessage[]): ConversationBubble[] {
  const mine: ConversationBubble[] = questions.map((q) => ({ side: "me", kind: "question", id: q.id, text: q.question, at: q.askedAt }));
  const theirs: ConversationBubble[] = messages.map((m) => {
    const answer = m.text.startsWith(ANSWER_PREFIX);
    return { side: "agency", kind: answer ? "answer" : "message", id: m.id, text: answer ? m.text.slice(ANSWER_PREFIX.length) : m.text, at: m.sentAt, from: m.from };
  });
  return [...mine, ...theirs].sort((a, b) => time(a.at) - time(b.at));
}
