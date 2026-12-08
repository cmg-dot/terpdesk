"use server";

import { requireRole } from "@/lib/auth/guards";
import { randomUUID } from "crypto";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { agencyInterpreters, interpreters, type SelectInterpreter } from "@/db/schema";
import { DEFAULT_AGENCY_ID } from "@/lib/agency";
import { ensureAgencyInterpreterColumns } from "@/lib/agencyInterpreterColumns";
import { ilike } from "drizzle-orm";
import { logError } from "@/lib/logError";
import { isRosterMember } from "@/lib/rosterMember";
import { inviteRosterMember } from "@/lib/rosterInvite";
import { signupMailer } from "@/lib/signup/emails";

export interface AddExternalInterpreterInput {
  name: string;
  email: string;
  phone?: string;
}

export interface AddExternalInterpreterResponse {
  success: boolean;
  interpreter?: SelectInterpreter;
  error?: string;
  /** What happened to the portal invitation sent right after the add (a failed invitation never undoes the add). */
  inviteMessage?: string;
}

/**
 * Server Action to add an external/shadow interpreter profile directly to the PostgreSQL database.
 * External interpreters do not require NextAuth login credentials and can receive AWS SES email dispatch offers.
 * Right after the add they are emailed an invitation to confirm the address and choose a password (rosterInvite.ts), so they can
 * use the portal without a join code. A bulk-import placeholder address gets no invitation.
 */
export async function addExternalInterpreter(
  input: AddExternalInterpreterInput
): Promise<AddExternalInterpreterResponse> {
  const session = await requireRole("agency");
  if (!input || !input.name || typeof input.name !== "string" || !input.name.trim()) {
    return {
      success: false,
      error: "Interpreter name is required.",
    };
  }

  if (!input.email || typeof input.email !== "string" || !input.email.trim()) {
    return {
      success: false,
      error: "A valid email address is required.",
    };
  }

  const normalizedEmail = input.email.trim().toLowerCase();
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(normalizedEmail)) {
    return {
      success: false,
      error: "Please provide a valid email address.",
    };
  }

  const trimmedName = input.name.trim();
  const trimmedPhone = input.phone && typeof input.phone === "string" && input.phone.trim().length > 0
    ? input.phone.trim()
    : null;

  try {
    // Check if an interpreter with this email already exists
    const [existing] = await db
      .select()
      .from(interpreters)
      .where(ilike(interpreters.email, normalizedEmail))
      .limit(1);

    if (existing) {
      // An address in use by someone off this roster (they may only have signed up) never reveals who they are.
      const onRoster = await isRosterMember(existing.id);
      return {
        success: false,
        error: onRoster
          ? `An interpreter with email "${normalizedEmail}" is already on the roster (${existing.name}).`
          : "We can't add that address. If they already use terpDESK, ask them to join with your join code.",
      };
    }

    const now = new Date();
    const id = randomUUID();

    const [newInterpreter] = await db
      .insert(interpreters)
      .values({
        id,
        name: trimmedName,
        email: normalizedEmail,
        phone: trimmedPhone,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    // The creating agency has this person on its roster. Registered people join by request instead, so only
    // shadow profiles (which cannot have a login yet) get an automatic row.
    await ensureAgencyInterpreterColumns();
    await db
      .insert(agencyInterpreters)
      .values({ agencyId: DEFAULT_AGENCY_ID, interpreterId: newInterpreter.id, status: "approved" })
      .onConflictDoNothing();

    const invite = await inviteRosterMember(
      { id: newInterpreter.id, name: newInterpreter.name, email: newInterpreter.email, phone: newInterpreter.phone, userId: null },
      { id: session.user.id, email: session.user.email ?? null },
      { now: new Date(), mailer: signupMailer },
    );

    // Revalidate paths so the roster and dispatch dropdowns update immediately
    try {
      revalidatePath("/interpreters");
      revalidatePath("/requests");
    } catch (e) {
      // Revalidation may fail if invoked outside request lifecycle; ignore safely
    }

    return {
      success: true,
      interpreter: newInterpreter,
      inviteMessage: invite.success ? invite.message : invite.error,
    };
  } catch (err: any) {
    // HIPAA/PII: neither the log nor the response may carry the raw database error (its message holds the bound name,
    // email and phone).
    logError("addExternalInterpreter", err);
    return {
      success: false,
      error: "Failed to add external interpreter to the database.",
    };
  }
}
