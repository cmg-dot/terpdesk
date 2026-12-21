import { z } from "zod";
import { calendarFrom, judgeCancellation } from "@/lib/billing/businessCalendar";
import { closedJobKind } from "@/lib/closedJob";
import { waStateHolidays } from "@/lib/billing/holidays";
import { asObject, str } from "@/lib/billing/loose";
import { noticeLabel } from "@/lib/billing/format";
import { DEFAULT_BILLING_SETTINGS } from "@/lib/billing/settings";
import type { BillingSettings } from "@/lib/billing/types";
import { resolveRequestTimes } from "@/utils/timezone";

/**
 * What an interpreter is told about a booking the agency cancelled: whether the cancellation is billable (the same answer billing
 * gives the agency) and when it was made. Nothing about the job. The rule is billing's own (lib/billing/businessCalendar.ts):
 * less than 2 business days of notice, Monday to Friday 8 to 5 Pacific, holidays excluded; staff's override
 * (`requests.billing_status`) wins. Pure.
 */

export interface InterpreterCancellation {
  billable: boolean;
  /** ISO instant the cancellation was made. */
  cancelledAt: string;
}

export interface CancellationRules {
  settings: Pick<BillingSettings, "businessDayStartMinute" | "businessDayEndMinute" | "cancelNoticeBusinessDays">;
  /** yyyy-MM-dd holidays; null = the standard Washington State holidays around the dates judged (billing tables not set up yet). */
  holidays: readonly string[] | null;
}

export const DEFAULT_CANCELLATION_RULES: CancellationRules = { settings: DEFAULT_BILLING_SETTINGS, holidays: null };

export interface CancelledRequest {
  canceledAt: Date | null;
  /** requests.billing_status: staff's decision, null when billing's rule decides. */
  billingStatus: string | null;
  createdAt: Date;
  data: unknown;
}

const yearOf = (date: Date): number => date.getUTCFullYear();

const MAX_TRAVEL_MS = 24 * 3_600_000;
const NOTE_REQUIRED = "Add a note about the cancellation.";

/** The cancellation form's own fields (security.md: a strict schema on every mutating action). The times and mileage are never taken from the browser. */
const cancellationFormSchema = z
  .object({
    note: z.preprocess((v) => (typeof v === "string" ? v : ""), z.string().trim().min(1, NOTE_REQUIRED).max(1000, "The note must be 1,000 characters or fewer.")),
    travelStart: z.string().trim().nullish(),
    travelEnd: z.string().trim().nullish(),
  })
  .superRefine((form, ctx) => {
    const start = form.travelStart ? Date.parse(form.travelStart) : null;
    const end = form.travelEnd ? Date.parse(form.travelEnd) : null;
    const fail = (message: string) => ctx.addIssue({ code: z.ZodIssueCode.custom, message });
    if ((start === null) !== (end === null)) return fail("Enter both the start and the end of your travel, or leave both empty.");
    if (start === null || end === null) return;
    if (Number.isNaN(start) || Number.isNaN(end)) return fail("The travel times are not valid.");
    if (end <= start) return fail("Travel end must be after travel start.");
    if (end - start > MAX_TRAVEL_MS) return fail("Travel cannot be longer than 24 hours.");
  });

/**
 * What a cancellation form must hold, checked on the server: a note, and travel that is either empty or a real window (both ends,
 * in order, within a day). Throws the message the form shows.
 */
export function assertCancellationForm(input: { note: string | undefined; travelStart?: string | null; travelEnd?: string | null }): void {
  const checked = cancellationFormSchema.safeParse(input);
  if (!checked.success) throw new Error(checked.error.issues[0]?.message ?? NOTE_REQUIRED);
}

const isStaffChoice = (status: string | null): status is "cancelled_billable" | "cancelled_not_billable" => status === "cancelled_billable" || status === "cancelled_not_billable";

/** The notice rule applied to a cancelled request (billing's facts.ts: the same cancelled-at, start and rule); null when a time is unreadable. */
function judgeNotice(req: CancelledRequest, rules: CancellationRules): { cancelledAt: Date; billable: boolean; minutes: number } | null {
  const data = asObject(req.data);
  const startsAt = new Date(resolveRequestTimes({ createdAt: req.createdAt, data }).startsAt);
  const recordedAt = str(asObject(data.cancellation).at) || req.canceledAt?.toISOString() || "";
  const cancelledAt = new Date(recordedAt || startsAt);
  if (Number.isNaN(startsAt.getTime()) || Number.isNaN(cancelledAt.getTime())) return null;
  const holidays = rules.holidays ?? Array.from(new Set([yearOf(cancelledAt), yearOf(startsAt)])).flatMap((y) => waStateHolidays(y).map((h) => h.date));
  const judged = judgeCancellation(cancelledAt, startsAt, calendarFrom(rules.settings, holidays), rules.settings.cancelNoticeBusinessDays);
  return { cancelledAt, billable: judged.suggested === "cancelled_billable", minutes: judged.noticeBusinessMinutes };
}

/** The cancellation's billing outcome for a cancelled request, as billing computes it; staff's override (billing_status) wins. */
export function cancellationOf(req: CancelledRequest, rules: CancellationRules = DEFAULT_CANCELLATION_RULES): InterpreterCancellation {
  const judged = judgeNotice(req, rules);
  // Without a usable time the rule cannot be applied: say not billable and let staff decide with their override.
  if (!judged) return { billable: req.billingStatus === "cancelled_billable", cancelledAt: "" };
  return { billable: isStaffChoice(req.billingStatus) ? req.billingStatus === "cancelled_billable" : judged.billable, cancelledAt: judged.cancelledAt.toISOString() };
}

/** What staff see on a cancelled job: what applies, whether that is the notice rule or their own choice, and what the rule says. */
export interface CancellationBillingState {
  billable: boolean;
  source: "auto" | "staff";
  ruleBillable: boolean;
  /** "1 business day", "at least 2 business days"; null when the times cannot be read. */
  notice: string | null;
}

export function cancellationBillingState(req: CancelledRequest, rules: CancellationRules = DEFAULT_CANCELLATION_RULES): CancellationBillingState {
  const judged = judgeNotice(req, rules);
  const staff = isStaffChoice(req.billingStatus);
  const ruleBillable = judged?.billable ?? false;
  const dayMinutes = rules.settings.businessDayEndMinute - rules.settings.businessDayStartMinute;
  // The rule stops counting at the threshold, so a long notice reads "at least 2 business days".
  const notice = judged ? `${judged.minutes >= rules.settings.cancelNoticeBusinessDays * dayMinutes ? "at least " : ""}${noticeLabel(judged.minutes, dayMinutes)}` : null;
  return { billable: staff ? req.billingStatus === "cancelled_billable" : ruleBillable, source: staff ? "staff" : "auto", ruleBillable, notice };
}

/**
 * The verdict for a closed booking, whatever NEXT_PUBLIC_BILLING_ENABLED says (Option B, 2026-12-20): null unless the job is a plain
 * cancellation, so a voided or returned job ("unable to fill") is never billable.
 */
export function interpreterCancellationVerdict(req: CancelledRequest & { status?: string | null }, rules: CancellationRules = DEFAULT_CANCELLATION_RULES): InterpreterCancellation | null {
  return closedJobKind(req) === "cancelled" ? cancellationOf(req, rules) : null;
}

/** The line above the cancellation form. Travel is mentioned only where it can be reported (ODHH in person or hybrid: lib/travelEligibility.ts). */
export function cancellationIntro(travelEligible: boolean): string {
  const ask = travelEligible ? "Tell the agency about any travel you had already started and add a note." : "Add a note for the agency.";
  return `The agency cancelled this appointment with short notice, so the cancellation is billable. ${ask} The booked times are filled in, and no mileage is recorded.`;
}
