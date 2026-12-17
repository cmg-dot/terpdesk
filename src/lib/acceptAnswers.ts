import { z } from "zod";

/**
 * What an interpreter answers when accepting an offer, in the app and on the email link's confirm page alike: "Do you need travel
 * time?" (required: yes with hours and minutes, or no) and an optional partial-availability note ("Available 10:00-11:00 AM only").
 * Accepting still books the interpreter as before; staff see the answers on the Staffing panel and the "accepted" banner. Pure; the
 * same parse runs in the browser (to fail fast) and on the server (the one that counts).
 */

export const MAX_TRAVEL_MINUTES = 24 * 60;
export const MAX_AVAILABILITY_NOTE = 500;

/** The form's raw values: strings, as a form posts them. */
export interface AcceptAnswersInput {
  travel?: string;
  travelHours?: string;
  travelMinutes?: string;
  availabilityNote?: string;
}

export interface AcceptAnswers {
  /** null when travel time was not asked about (only an ODHH in-person or hybrid job asks: lib/travelEligibility.ts). */
  travelRequested: boolean | null;
  /** Total minutes asked for; 0 when no travel time is needed or it was not asked. */
  travelMinutes: number;
  /** "" when none was given. */
  availabilityNote: string;
}

const WHOLE = /^\d{0,4}$/;
const schema = z.object({
  travel: z.enum(["yes", "no"], { errorMap: () => ({ message: "Please answer whether you need travel time." }) }).optional(),
  travelHours: z.string().trim().regex(WHOLE, "Use whole hours.").default(""),
  travelMinutes: z.string().trim().regex(WHOLE, "Use whole minutes.").default(""),
  availabilityNote: z.string().default(""),
});

export type AcceptAnswersParse = { ok: true; answers: AcceptAnswers } | { ok: false; error: string };

/**
 * `askTravel` is decided by the server from the job (isTravelTimeEligible), never by the browser. When it is false the travel fields are
 * ignored whatever was sent (a stale page or a hand-made request cannot save a "yes"), the accept goes through, and the answer is
 * recorded as "not asked" (null).
 */
export function parseAcceptAnswers(input: unknown, options: { askTravel?: boolean } = {}): AcceptAnswersParse {
  const askTravel = options.askTravel !== false;
  const raw = (typeof input === "object" && input !== null ? input : {}) as Record<string, unknown>;
  const parsed = schema.safeParse(askTravel ? raw : { availabilityNote: raw.availabilityNote });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Please check your answers." };
  const { travel, travelHours, travelMinutes, availabilityNote } = parsed.data;
  if (askTravel && !travel) return { ok: false, error: "Please answer whether you need travel time." };
  // Control characters out, line breaks kept as spaces: the note is shown on one line to staff.
  const note = availabilityNote.replace(/[\u0000-\u001F\u007F]+/g, " ").replace(/\s+/g, " ").trim();
  if (note.length > MAX_AVAILABILITY_NOTE) return { ok: false, error: `The availability note can be up to ${MAX_AVAILABILITY_NOTE} characters.` };
  if (!askTravel) return { ok: true, answers: { travelRequested: null, travelMinutes: 0, availabilityNote: note } };
  if (travel === "no") return { ok: true, answers: { travelRequested: false, travelMinutes: 0, availabilityNote: note } };

  const h = travelHours ? Number(travelHours) : 0;
  const m = travelMinutes ? Number(travelMinutes) : 0;
  if (m > 59) return { ok: false, error: "Minutes must be 59 or less." };
  const total = h * 60 + m;
  if (total < 1) return { ok: false, error: "Enter how much travel time you need." };
  if (total > MAX_TRAVEL_MINUTES) return { ok: false, error: "Travel time can be at most 24 hours." };
  return { ok: true, answers: { travelRequested: true, travelMinutes: total, availabilityNote: note } };
}

/** Staff's answer for the interpreter when they Directly assign or Auto-book (Josie, 2026-12-17): the same question, optional. */
export interface StaffTravelInput {
  travel?: string;
  travelHours?: string;
  travelMinutes?: string;
}

/**
 * The travel columns for a booking staff make. Nothing is recorded when the job never asks about travel (`eligible`, from
 * isTravelTimeEligible on the server) or staff left it blank; otherwise the interpreter's own rules and messages apply.
 */
export function staffTravelColumns(
  input: StaffTravelInput | undefined,
  eligible: boolean,
): { ok: true; columns: { travelRequested?: boolean; travelMinutes?: number | null } } | { ok: false; error: string } {
  if (!eligible || !input?.travel) return { ok: true, columns: {} };
  const parsed = parseAcceptAnswers({ travel: input.travel, travelHours: input.travelHours ?? "", travelMinutes: input.travelMinutes ?? "" }, { askTravel: true });
  if (!parsed.ok) return parsed;
  return { ok: true, columns: { travelRequested: parsed.answers.travelRequested === true, travelMinutes: parsed.answers.travelRequested ? parsed.answers.travelMinutes : null } };
}

/** The offer columns the answers are saved in (0012_phase23.sql). */
export const offerAnswerColumns = (a: AcceptAnswers) => ({
  travelRequested: a.travelRequested,
  travelMinutes: a.travelRequested === true ? a.travelMinutes : null,
  availabilityNote: a.availabilityNote || null,
});
