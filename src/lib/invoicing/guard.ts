import { eq } from "drizzle-orm";
import { formatInTimeZone } from "date-fns-tz";
import { z } from "zod";
import { db } from "@/db";
import { interpreterProfiles } from "@/db/schema";
import { requireInterpreter } from "@/lib/auth/guards";
import { isMissingTable } from "@/lib/availability/personalJobConflict";
import { GENERIC_FAILURE, NOT_LINKED, NOT_READY } from "@/lib/invoicing/copy";
import { lockedWhenLapsed } from "@/lib/invoicing/rules";
import type { InvoiceAction } from "@/lib/invoicing/rules";
import { logError } from "@/lib/logError";
import { proLockMessage } from "@/lib/subscription/service";
import { getIanaZone } from "@/utils/timezone";

/**
 * What every invoicing action starts with: the signed-in interpreter (never an id from the browser) and, for the actions Interpreter Pro
 * covers, the lapsed check. Plain server code (a Server Action file may export only async functions). The Pro answer fails open.
 */

export interface Own {
  interpreterId: string;
  userId: string;
  userEmail: string | null;
}
export type Failure = { success: false; error: string; fieldErrors?: Record<string, string> };

export async function guardInvoicing(action: InvoiceAction): Promise<{ ok: true; own: Own } | { ok: false; failure: Failure }> {
  let own: Own;
  try {
    const { session, interpreterId } = await requireInterpreter();
    own = { interpreterId, userId: session.user.id, userEmail: session.user.email ?? null };
  } catch {
    return { ok: false, failure: { success: false, error: NOT_LINKED } };
  }
  if (lockedWhenLapsed(action)) {
    const locked = await proLockMessage(own.interpreterId);
    if (locked) return { ok: false, failure: { success: false, error: locked } };
  }
  return { ok: true, own };
}

export const isUuid = (value: unknown): value is string => z.string().uuid().safeParse(value).success;

export const pgCodeOf = (err: unknown): string | undefined => {
  const e = err as { code?: string; cause?: { code?: string } } | null;
  return e?.code ?? e?.cause?.code;
};

/** A failure answer for an unexpected error: "not set up yet" for a missing table, else logged by code and generic. */
export function failureFor(context: string, err: unknown): Failure {
  if (isMissingTable(err)) return { success: false, error: NOT_READY };
  logError(context, err);
  return { success: false, error: GENERIC_FAILURE };
}

/** Today's date (yyyy-MM-dd) in the interpreter's own time zone: the invoice date and the latest paid date. */
export async function interpreterToday(interpreterId: string, now: Date = new Date()): Promise<string> {
  const [profile] = await db.select({ timeZone: interpreterProfiles.timeZone }).from(interpreterProfiles).where(eq(interpreterProfiles.interpreterId, interpreterId)).limit(1);
  return formatInTimeZone(now, getIanaZone(profile?.timeZone ?? "America/Los_Angeles"), "yyyy-MM-dd");
}
