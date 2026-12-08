import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { interpreterInvoiceLines, interpreterInvoices } from "@/db/invoicingSchema";
import { interpreterInvoiceLineSignoffs, interpreterJobSignoffs } from "@/db/signoffSchema";
import { isMissingTable } from "@/lib/availability/personalJobConflict";
import { jobInvoiceLock } from "@/lib/invoicing/lock";
import { logError } from "@/lib/logError";
import type { PersonalJobView } from "@/lib/personalJobs";
import type { SignoffMeta } from "@/lib/signoffs/rules";
import type { SignoffData } from "@/lib/validation/signoff";

/**
 * Personal-job sign-offs in the database. Plain server code: every statement carries the interpreter id from the caller's session. Reads
 * fail open (a database without 0023 has no sign-offs), and the pictures are read only by signoffImage, never with the rest.
 */

export type { SignoffMeta };

export type Exec = Pick<typeof db, "select" | "insert" | "delete">;

const META = {
  id: interpreterJobSignoffs.id,
  personalJobId: interpreterJobSignoffs.personalJobId,
  signerName: interpreterJobSignoffs.signerName,
  interpreterName: interpreterJobSignoffs.interpreterName,
  signedAt: interpreterJobSignoffs.signedAt,
  startsAt: interpreterJobSignoffs.startsAt,
  endsAt: interpreterJobSignoffs.endsAt,
  breakMinutes: interpreterJobSignoffs.breakMinutes,
  timeZone: interpreterJobSignoffs.timeZone,
  setting: interpreterJobSignoffs.setting,
};

type MetaRow = { id: string; personalJobId: string; signerName: string; interpreterName: string; signedAt: Date; startsAt: Date; endsAt: Date; breakMinutes: number; timeZone: string; setting: string };

export const metaOf = (r: MetaRow): SignoffMeta => ({
  id: r.id,
  jobId: r.personalJobId,
  signerName: r.signerName,
  interpreterName: r.interpreterName,
  signedAt: r.signedAt.toISOString(),
  hours: { startsAt: r.startsAt.toISOString(), endsAt: r.endsAt.toISOString(), breakMinutes: r.breakMinutes, timeZone: r.timeZone, setting: r.setting },
});

function quietly<T>(context: string, fallback: T): (err: unknown) => T {
  return (err) => {
    if (!isMissingTable(err)) logError(context, err);
    return fallback;
  };
}

/** Every sign-off of the interpreter, keyed by job id. */
export async function readJobSignoffs(interpreterId: string): Promise<Record<string, SignoffMeta>> {
  try {
    const rows = await db.select(META).from(interpreterJobSignoffs).where(eq(interpreterJobSignoffs.interpreterId, interpreterId));
    return Object.fromEntries(rows.map((r) => [r.personalJobId, metaOf(r)]));
  } catch (err) {
    return quietly<Record<string, SignoffMeta>>("signoffs.read", {})(err);
  }
}

export async function readJobSignoff(interpreterId: string, jobId: string): Promise<SignoffMeta | null> {
  try {
    const [r] = await db.select(META).from(interpreterJobSignoffs).where(and(eq(interpreterJobSignoffs.interpreterId, interpreterId), eq(interpreterJobSignoffs.personalJobId, jobId))).limit(1);
    return r ? metaOf(r) : null;
  } catch (err) {
    return quietly<SignoffMeta | null>("signoffs.readOne", null)(err);
  }
}

const pgCode = (err: unknown): string | undefined => {
  const e = err as { code?: string; cause?: { code?: string } } | null;
  return e?.code ?? e?.cause?.code;
};

/** Takes the sign-off, copying the hours it confirms from the job as it is now. The signing time is the database's. */
export async function insertSignoff(exec: Exec, interpreterId: string, job: PersonalJobView, data: SignoffData): Promise<{ ok: true; id: string } | { ok: false; reason: "already_signed" }> {
  try {
    const [made] = await exec
      .insert(interpreterJobSignoffs)
      .values({
        interpreterId, personalJobId: job.id, signerName: data.signerName, signerPng: data.signerPng.toString("base64"), interpreterName: data.interpreterName,
        interpreterPng: data.interpreterPng.toString("base64"), startsAt: new Date(job.startsAt), endsAt: new Date(job.endsAt), breakMinutes: job.breakMinutes,
        timeZone: job.timeZone, setting: job.setting,
      })
      .returning({ id: interpreterJobSignoffs.id });
    return { ok: true, id: made.id };
  } catch (err) {
    if (pgCode(err) === "23505") return { ok: false, reason: "already_signed" };
    throw err;
  }
}

/** The invoice a job is on, if any ("INV-0003", or a draft), as the invoicing lock sees it. Fails open like that lock. */
export const jobInvoiceFor = jobInvoiceLock;

/** Removes the job's sign-off; refused while the job is on a draft, sent or paid invoice (the invoice is what printed it). */
export async function removeSignoff(exec: Exec, interpreterId: string, jobId: string): Promise<{ ok: true } | { ok: false; reason: "not_found" | "on_draft" | "on_invoice" }> {
  const lock = await jobInvoiceLock(interpreterId, jobId);
  if (lock) return { ok: false, reason: lock.draft ? "on_draft" : "on_invoice" };
  const gone = await exec
    .delete(interpreterJobSignoffs)
    .where(and(eq(interpreterJobSignoffs.interpreterId, interpreterId), eq(interpreterJobSignoffs.personalJobId, jobId)))
    .returning({ id: interpreterJobSignoffs.id });
  return gone.length > 0 ? { ok: true } : { ok: false, reason: "not_found" };
}

/**
 * One picture of a sign-off: of a job's current sign-off (`kind` "job", by job id) or of the copy frozen on an invoice line (`kind` "line",
 * by line id, found through its invoice, which must be the interpreter's). Null when there is none, it is someone else's, or it cannot be read.
 */
export async function signoffImage(interpreterId: string, kind: "job" | "line", id: string, who: "signer" | "interpreter"): Promise<Buffer | null> {
  try {
    if (kind === "job") {
      const [r] = await db
        .select({ signerPng: interpreterJobSignoffs.signerPng, interpreterPng: interpreterJobSignoffs.interpreterPng })
        .from(interpreterJobSignoffs)
        .where(and(eq(interpreterJobSignoffs.interpreterId, interpreterId), eq(interpreterJobSignoffs.personalJobId, id)))
        .limit(1);
      return r ? Buffer.from(who === "signer" ? r.signerPng : r.interpreterPng, "base64") : null;
    }
    const [r] = await db
      .select({ signerPng: interpreterInvoiceLineSignoffs.signerPng, interpreterPng: interpreterInvoiceLineSignoffs.interpreterPng })
      .from(interpreterInvoiceLineSignoffs)
      .innerJoin(interpreterInvoiceLines, eq(interpreterInvoiceLines.id, interpreterInvoiceLineSignoffs.lineId))
      .innerJoin(interpreterInvoices, eq(interpreterInvoices.id, interpreterInvoiceLines.invoiceId))
      .where(and(eq(interpreterInvoiceLineSignoffs.lineId, id), eq(interpreterInvoices.interpreterId, interpreterId)))
      .limit(1);
    return r ? Buffer.from(who === "signer" ? r.signerPng : r.interpreterPng, "base64") : null;
  } catch (err) {
    return quietly<Buffer | null>("signoffs.image", null)(err);
  }
}

/**
 * Whether this database has the sign-off tables (0023). Asked before a send, whose transaction a missing table would abort. Only a missing
 * table means "no": any error THROWS, so the send fails and can be retried, instead of taking its number without its sign-offs. The plain
 * name is resolved through the same search path as every other query.
 */
export async function signoffTablesReady(): Promise<boolean> {
  const rows = (await db.execute(sql`select to_regclass('interpreter_invoice_line_signoffs') is not null as ready`)) as unknown as { ready?: boolean }[];
  return rows[0]?.ready === true;
}

/**
 * The copies frozen onto these invoice lines, keyed by line id. The caller has already checked the invoice is the interpreter's. Fails open
 * ONLY for a database without the table: any other error throws, so a sent invoice's PDF is never drawn without its sign-offs.
 */
export async function readLineSignoffs(lineIds: readonly string[]): Promise<Record<string, SignoffMeta>> {
  if (lineIds.length === 0) return {};
  try {
    const t = interpreterInvoiceLineSignoffs;
    const rows = await db
      .select({ lineId: t.lineId, signerName: t.signerName, interpreterName: t.interpreterName, signedAt: t.signedAt, startsAt: t.startsAt, endsAt: t.endsAt, breakMinutes: t.breakMinutes, timeZone: t.timeZone, setting: t.setting })
      .from(t)
      .where(inArray(t.lineId, [...lineIds]));
    return Object.fromEntries(rows.map((r) => [r.lineId, metaOf({ ...r, id: r.lineId, personalJobId: "" })]));
  } catch (err) {
    if (isMissingTable(err)) return {};
    throw err;
  }
}

/** The frozen pictures of an invoice's lines, keyed by line id, for its PDF. Only the interpreter's own invoice. */
export async function readLineSignoffImages(interpreterId: string, invoiceId: string): Promise<Record<string, { signer: Buffer; interpreter: Buffer }>> {
  try {
    const t = interpreterInvoiceLineSignoffs;
    const rows = await db
      .select({ lineId: t.lineId, signerPng: t.signerPng, interpreterPng: t.interpreterPng })
      .from(t)
      .innerJoin(interpreterInvoiceLines, eq(interpreterInvoiceLines.id, t.lineId))
      .innerJoin(interpreterInvoices, eq(interpreterInvoices.id, interpreterInvoiceLines.invoiceId))
      .where(and(eq(interpreterInvoices.id, invoiceId), eq(interpreterInvoices.interpreterId, interpreterId)));
    return Object.fromEntries(rows.map((r) => [r.lineId, { signer: Buffer.from(r.signerPng, "base64"), interpreter: Buffer.from(r.interpreterPng, "base64") }]));
  } catch (err) {
    return quietly<Record<string, { signer: Buffer; interpreter: Buffer }>>("signoffs.lineImages", {})(err);
  }
}
