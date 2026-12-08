import { randomBytes } from "crypto";
import { and, desc, eq, gt, like } from "drizzle-orm";
import { db } from "@/db";
import { agencyInterpreters, interpreters, verificationTokens } from "@/db/schema";
import { hashToken } from "@/lib/timesheetToken";

/**
 * An agency-requested change of an interpreter's sign-in email, in two stages, stored in `verification_tokens` beside the claim and reset
 * links (src/lib/passwordReset.ts):
 *   approve: emailed to the CURRENT address; the interpreter agrees to the change (72 hours).
 *   confirm: emailed to the NEW address once approved; proves the new mailbox works (24 hours).
 * The identifier is `email-change-<stage>:<userId>:<new address>`: a claim link (a bare address) or a reset link ("password-reset:")
 * can never be read as one, and a link of one stage is never accepted by the other. One pending change per login: issuing deletes every
 * earlier one. Only the SHA-256 hash is stored; opening a link changes nothing (only the button spends it). SERVER ONLY.
 */

export type EmailChangeStage = "approve" | "confirm";
export const EMAIL_CHANGE_TTL_MS: Record<EmailChangeStage, number> = { approve: 72 * 60 * 60 * 1000, confirm: 24 * 60 * 60 * 1000 };

const TOKEN_SHAPE = /^[a-f0-9]{64}$/;
const PREFIX = "email-change-";
const IDENTIFIER = /^email-change-(approve|confirm):([0-9a-f-]{36}):(.+@.+)$/;

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Exec = typeof db | Tx;
export type EmailChangeLink = { userId: string; newEmail: string } | { problem: "invalid" | "expired" };

export const emailChangeIdentifier = (stage: EmailChangeStage, userId: string, newEmail: string): string =>
  `${PREFIX}${stage}:${userId}:${newEmail.trim().toLowerCase()}`;

export function parseEmailChangeIdentifier(identifier: string): { stage: EmailChangeStage; userId: string; newEmail: string } | null {
  const match = IDENTIFIER.exec(identifier);
  return match ? { stage: match[1] as EmailChangeStage, userId: match[2], newEmail: match[3] } : null;
}

const allForLogin = (userId: string) => like(verificationTokens.identifier, `${PREFIX}%:${userId}:%`);
const ofStage = (stage: EmailChangeStage) => like(verificationTokens.identifier, `${PREFIX}${stage}:%`);

function linkFrom(row: { identifier: string; expires: Date } | undefined, stage: EmailChangeStage): EmailChangeLink {
  const parsed = row ? parseEmailChangeIdentifier(row.identifier) : null;
  if (!row || !parsed || parsed.stage !== stage) return { problem: "invalid" };
  if (row.expires.getTime() < Date.now()) return { problem: "expired" };
  return { userId: parsed.userId, newEmail: parsed.newEmail };
}

/** Removes every pending change for a login (both stages). */
export async function clearEmailChangeTokens(exec: Exec, userId: string): Promise<void> {
  await exec.delete(verificationTokens).where(allForLogin(userId));
}

/** A new link for this stage, replacing any earlier change for the login. Returns the raw token for the email. */
export async function issueEmailChangeToken(stage: EmailChangeStage, userId: string, newEmail: string): Promise<string> {
  const raw = randomBytes(32).toString("hex");
  await db.transaction(async (tx) => {
    await clearEmailChangeTokens(tx, userId);
    await tx.insert(verificationTokens).values({
      identifier: emailChangeIdentifier(stage, userId, newEmail),
      token: hashToken(raw),
      expires: new Date(Date.now() + EMAIL_CHANGE_TTL_MS[stage]),
    });
  });
  return raw;
}

/** What the page shows when the link is opened. Read only: never spends the link. */
export async function readEmailChangeLink(stage: EmailChangeStage, token: string): Promise<EmailChangeLink> {
  if (!TOKEN_SHAPE.test(token)) return { problem: "invalid" };
  const [row] = await db
    .select({ identifier: verificationTokens.identifier, expires: verificationTokens.expires })
    .from(verificationTokens)
    .where(and(eq(verificationTokens.token, hashToken(token)), ofStage(stage)))
    .limit(1);
  return linkFrom(row, stage);
}

/** Spends the link inside the caller's transaction (one DELETE ... RETURNING, so two presses cannot both pass). */
export async function consumeEmailChangeToken(exec: Exec, stage: EmailChangeStage, token: string): Promise<EmailChangeLink> {
  if (!TOKEN_SHAPE.test(token)) return { problem: "invalid" };
  const [row] = await exec
    .delete(verificationTokens)
    .where(and(eq(verificationTokens.token, hashToken(token)), ofStage(stage)))
    .returning({ identifier: verificationTokens.identifier, expires: verificationTokens.expires });
  return linkFrom(row, stage);
}

/** The change waiting for this login, if any (for the agency's interpreter page). */
export async function pendingEmailChange(userId: string): Promise<{ newEmail: string; stage: EmailChangeStage } | null> {
  const [row] = await db
    .select({ identifier: verificationTokens.identifier, expires: verificationTokens.expires })
    .from(verificationTokens)
    .where(and(allForLogin(userId), gt(verificationTokens.expires, new Date())))
    .orderBy(desc(verificationTokens.expires))
    .limit(1);
  const parsed = row ? parseEmailChangeIdentifier(row.identifier) : null;
  return parsed ? { newEmail: parsed.newEmail, stage: parsed.stage } : null;
}

/** The pending change for an interpreter on this agency's approved roster (never by id alone); null for a shadow profile. */
export async function pendingEmailChangeForInterpreter(agencyId: string, interpreterId: string): Promise<{ newEmail: string; stage: EmailChangeStage } | null> {
  const [person] = await db
    .select({ userId: interpreters.userId })
    .from(interpreters)
    .innerJoin(agencyInterpreters, eq(agencyInterpreters.interpreterId, interpreters.id))
    .where(and(eq(interpreters.id, interpreterId), eq(agencyInterpreters.agencyId, agencyId), eq(agencyInterpreters.status, "approved")))
    .limit(1);
  return person?.userId ? pendingEmailChange(person.userId) : null;
}
