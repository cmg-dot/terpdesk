import { z } from "zod";
import { decodeSignaturePng } from "@/lib/signatureImage";
import type { SignedHours } from "@/lib/signoffs/rules";

/**
 * The personal-job sign-off form, checked on the server (the pictures are turned into bytes here, so this is server or test code). The
 * staff box must be the boolean true: anything else, including the text "true", counts as not ticked.
 */

export interface SignoffData {
  jobId: string;
  signerName: string;
  staffConfirmed: true;
  signerPng: Buffer;
  interpreterName: string;
  interpreterPng: Buffer;
  /** The hours the capture screen showed the signer: the sign-off is refused if the job no longer has them. */
  shownHours: SignedHours;
}
export type SignoffParse = { ok: true; data: SignoffData } | { ok: false; error: string; fieldErrors: Record<string, string> };

const FIX = "Please fix the highlighted parts.";

const schema = z.object({
  jobId: z.string().uuid("That job could not be found."),
  signerName: z.string().trim().min(2, "Enter the signer's printed name.").max(100, "Enter the signer's printed name."),
  staffConfirmed: z.literal(true, { errorMap: () => ({ message: "Tick the box to confirm the signer is staff of the organization." }) }),
  interpreterName: z.string().trim().max(100, "That name is too long.").optional().default(""),
  shownHours: z.object({ startsAt: z.string(), endsAt: z.string(), breakMinutes: z.number().int(), timeZone: z.string(), setting: z.string() }, { errorMap: () => ({ message: "Close the sign-off and open it again." }) }),
});

export function parseSignoff(input: unknown): SignoffParse {
  const raw = (input ?? {}) as Record<string, unknown>;
  const parsed = schema.safeParse(raw);
  const fieldErrors: Record<string, string> = {};
  if (!parsed.success) for (const issue of parsed.error.issues) {
    const key = String(issue.path[0] ?? "form");
    if (!fieldErrors[key]) fieldErrors[key] = issue.message;
  }
  const signerPng = decodeSignaturePng(raw.signerSignature);
  const interpreterPng = decodeSignaturePng(raw.interpreterSignature);
  if (!signerPng) fieldErrors.signerSignature = "Ask the signer to sign in the box.";
  if (!interpreterPng) fieldErrors.interpreterSignature = "Sign in the box yourself.";
  if (!parsed.success || !signerPng || !interpreterPng) return { ok: false, error: FIX, fieldErrors };
  return { ok: true, data: { ...parsed.data, staffConfirmed: true, signerPng, interpreterPng } };
}
