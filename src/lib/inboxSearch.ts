import { outcomesMatching } from "@/lib/inboxOutcome";

/**
 * The /inbox search, turned into what the database compares (lib/inbox.ts listInboxEmails). Every word must be found somewhere in the
 * email: its request number, subject, sender, text or Inbox outcome. Pure.
 */

/** The longest query the search accepts, and how many of its words count. */
export const INBOX_SEARCH_MAX = 200;
const MAX_WORDS = 8;

export interface InboxSearchTerm {
  /** A case-insensitive LIKE pattern for the word, its own % _ \ escaped. */
  like: string;
  /** The outcome codes the word finds by their label ("needs" -> form_unreadable). */
  outcomes: string[];
}

export function inboxSearchTerms(query: string): InboxSearchTerm[] {
  const words = Array.from(new Set(query.toLowerCase().replace(/#/g, " ").split(/\s+/).filter(Boolean))).slice(0, MAX_WORDS);
  return words.map((word) => ({ like: `%${word.replace(/[\\%_]/g, (c) => `\\${c}`)}%`, outcomes: outcomesMatching(word) }));
}
