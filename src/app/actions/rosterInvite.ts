"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { NOT_ALLOWED_MESSAGE, requireRole } from "@/lib/auth/guards";
import { sendRosterInvite } from "@/lib/rosterInvite";
import type { RosterInviteResult } from "@/lib/rosterInvite";
import { signupMailer } from "@/lib/signup/emails";

/** "Resend invite" on a roster card: agency staff only, for a shadow profile on this agency's roster (checked in sendRosterInvite). */
export async function resendRosterInvite(interpreterId: string): Promise<RosterInviteResult> {
  let session;
  try {
    session = await requireRole("agency");
  } catch {
    return { success: false, error: NOT_ALLOWED_MESSAGE };
  }
  const parsed = z.string().uuid().safeParse(interpreterId);
  if (!parsed.success) return { success: false, error: "Invalid request." };
  const result = await sendRosterInvite(parsed.data, { id: session.user.id, email: session.user.email ?? null }, { now: new Date(), mailer: signupMailer });
  if (result.success) revalidatePath("/interpreters");
  return result;
}
