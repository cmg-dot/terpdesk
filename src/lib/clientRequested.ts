import { nameTokens, sameInterpreterName } from "@/lib/odhhVerificationParser";
import { splitInterpreterRequest } from "@/lib/interpreterRequestText";
import { pickByReportName } from "@/lib/verificationPending";

/**
 * "Client requested" (Phase 41, Batch 2): the client asked for this interpreter by name. Stored per interpreter in
 * `requests.data.clientRequested` ({ "<interpreterId>": true }), set by staff when sending an offer or assigning directly. Ticked by
 * default only on an exact full-name match with the request's requested name; a lone first name that fits one roster person is only a
 * possible match, for staff to confirm. Pure.
 */

export const CLIENT_REQUESTED_LABEL = "Client requested";
/** The offer email's line: never the client's name, an address or a reference. */
export const CLIENT_REQUESTED_EMAIL_LINE = "The client asked for you by name.";

export interface RequestedMatch {
  kind: "exact" | "possible";
  id: string;
  name: string;
}

interface Person {
  id: string;
  name: string;
}

export function matchRequestedInterpreter(roster: readonly Person[], requestedName: string | null | undefined): RequestedMatch | null {
  const requested = (requestedName ?? "").trim();
  if (!requested) return null;
  const exactId = pickByReportName(roster.map((p) => ({ id: p.id, names: [p.name] })), requested);
  const exact = exactId ? roster.find((p) => p.id === exactId) : undefined;
  if (exact) return { kind: "exact", id: exact.id, name: exact.name };
  // A first name alone: a hint only when exactly one person has it (two Kimberlys are never guessed between).
  const words = nameTokens(requested);
  if (words.length !== 1) return null;
  const hits = roster.filter((p) => nameTokens(p.name)[0] === words[0]);
  return hits.length === 1 ? { kind: "possible", id: hits[0].id, name: hits[0].name } : null;
}

/**
 * The interpreter a request asks for by name, the one place staffing reads it. The request form's "Preferred interpreter" (saved on the
 * requester) wins, so setting, changing or clearing it on an edit is what staffing sees; without one, the state form's "Specific interpreter
 * requested" (on the intake) counts. Null when neither has a name.
 */
export function requestedInterpreterOf(data: unknown): string | null {
  const [preferred, specific] = requestTexts(data).map((text) => splitInterpreterRequest(text).requested);
  return preferred || specific || null;
}

/** Both places a request names an interpreter: the Preferred interpreter, then the state form's "Specific interpreter requested". */
function requestTexts(data: unknown): [string, string] {
  const record = isRecord(data) ? data : {};
  const named = (value: unknown): string => (typeof value === "string" ? value.trim() : "");
  return [named(isRecord(record.requester) ? record.requester.reqInterpreter : undefined), named(isRecord(record.intake) ? record.intake.requestedInterpreter : undefined)];
}

/**
 * Who the request asks NOT to book ("Please do not book Michelle Fuller."), from either field, once each (lib/interpreterRequestText.ts).
 * Warn-only: Staffing shows it, and picking that person warns (doNotBookNameFor); it never ticks "Client requested".
 */
export function doNotBookOf(data: unknown): string[] {
  const names = requestTexts(data).flatMap((text) => splitInterpreterRequest(text).doNotBook);
  return names.filter((name, i) => names.findIndex((other) => sameInterpreterName(other, name)) === i);
}

/** The do-not-book name that is this roster person (an exact name, or a lone first name only they have), else null. */
export function doNotBookNameFor(roster: readonly Person[], names: readonly string[], personId: string | null | undefined): string | null {
  if (!personId) return null;
  return names.find((name) => matchRequestedInterpreter(roster, name)?.id === personId) ?? null;
}

/** Whether "Client requested" starts ticked for this recipient: only an exact full-name match. */
export const clientRequestedDefault = (requestedName: string | null | undefined, recipientName: string | null | undefined): boolean =>
  Boolean(requestedName?.trim() && recipientName?.trim()) && sameInterpreterName(requestedName, recipientName);

/**
 * Where the box starts for the picked person: ticked when it is already stored for them (a re-offer or an assignment after an offer keeps
 * what staff set), else the exact full-name rule. Unticked when nobody is picked.
 */
export function clientRequestedStart(requestedName: string | null | undefined, recipient: Person | undefined, requestData: unknown): boolean {
  if (!recipient) return false;
  return isClientRequested(requestData, recipient.id) || clientRequestedDefault(requestedName, recipient.name);
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

export function isClientRequested(data: unknown, interpreterId: string): boolean {
  const map = isRecord(data) ? data.clientRequested : undefined;
  return isRecord(map) && map[interpreterId] === true;
}

/** The stored map with this interpreter's flag set or cleared; every other interpreter's `true` is kept, anything else dropped. */
export function withClientRequested(current: unknown, interpreterId: string, on: boolean): Record<string, true> {
  const kept: Record<string, true> = {};
  if (isRecord(current)) for (const [id, value] of Object.entries(current)) if (value === true && id !== interpreterId) kept[id] = true;
  if (on) kept[interpreterId] = true;
  return kept;
}
