import { and, count, eq, inArray, isNotNull, ne, sql } from "drizzle-orm";
import type { db } from "@/db";
import { interpreterInvoiceLines, interpreterInvoiceSettings, interpreterInvoices, interpreterPayers } from "@/db/invoicingSchema";
import { interpreterPersonalJobs } from "@/db/personalJobsSchema";
import { interpreterInvoiceLineSignoffs, interpreterJobSignoffs } from "@/db/signoffSchema";
import { MAX_INVOICES, MAX_INVOICE_CENTS, MAX_LINES } from "@/lib/invoicing/limits";
import { amountsFor, dueDateOf, lineAmounts, totalsOf } from "@/lib/invoicing/math";
import type { LineAmounts, RateTerms } from "@/lib/invoicing/math";
import { isInvoiceable } from "@/lib/invoicing/rules";
import { toPersonalJobView } from "@/lib/personalJobs";
import type { SettingsData } from "@/lib/validation/invoicing";

/**
 * The writes of personal invoicing. Each takes `exec` (the database, or the transaction the action runs it in) and the interpreter id
 * from the caller's session, and puts that id in every statement. A status change is ONE statement conditioned on the status it
 * expects, so two tabs cannot both win. A unique-index violation (two drafts racing for one job) is thrown for the action to turn into a
 * message: the failed statement has aborted the transaction. The unique indexes and the number counter are proved on real SQL.
 */

export type Exec = Pick<typeof db, "select" | "insert" | "update" | "delete">;

export type Reason = "not_found" | "wrong_status";
export type TransitionOutcome = { ok: true } | { ok: false; reason: Reason };
export type SaveDraftOutcome =
  | { ok: true; id: string }
  | { ok: false; reason: Reason | "no_jobs" | "too_many_jobs" | "too_many" | "payer_archived" | "job_taken" | "job_unavailable" | "total_range" | "zero_line" };
export type SendOutcome = { ok: true; number: number } | { ok: false; reason: Reason | "no_settings" | "total_range" | "zero_line" };

/**
 * Saves the business details and, when given, the first invoice number. Run inside a transaction: the upsert locks the settings row, so a
 * send that is taking a number either finished before the check below or waits for this transaction. Once any invoice has a number the
 * starting number is refused, and the caller must roll the whole save back.
 */
export async function saveSettings(exec: Exec, interpreterId: string, data: SettingsData): Promise<{ ok: true } | { ok: false; reason: "numbering_started" }> {
  const { startingNumber, ...details } = data;
  await exec
    .insert(interpreterInvoiceSettings)
    .values({ interpreterId, ...details })
    .onConflictDoUpdate({ target: interpreterInvoiceSettings.interpreterId, set: { ...details, updatedAt: new Date() } });
  if (startingNumber === null) return { ok: true };
  const [numbered] = await exec
    .select({ id: interpreterInvoices.id })
    .from(interpreterInvoices)
    .where(and(eq(interpreterInvoices.interpreterId, interpreterId), isNotNull(interpreterInvoices.number)))
    .limit(1);
  if (numbered) return { ok: false, reason: "numbering_started" };
  await exec.update(interpreterInvoiceSettings).set({ nextNumber: startingNumber }).where(eq(interpreterInvoiceSettings.interpreterId, interpreterId));
  return { ok: true };
}

const termsOf = (p: { hourlyCents: number; minimumMinutes: number; roundingMinutes: number; mileageRateTenths: number }): RateTerms => ({
  hourlyCents: p.hourlyCents, minimumMinutes: p.minimumMinutes, roundingMinutes: p.roundingMinutes, mileageRateTenths: p.mileageRateTenths,
});
const totalOk = (cents: number): boolean => cents >= 1 && cents <= MAX_INVOICE_CENTS;

export async function saveDraft(exec: Exec, interpreterId: string, input: { draftId?: string; payerId: string; jobIds: string[]; now: Date }): Promise<SaveDraftOutcome> {
  const { draftId, payerId, jobIds, now } = input;
  if (jobIds.length === 0) return { ok: false, reason: "no_jobs" };
  if (jobIds.length > MAX_LINES) return { ok: false, reason: "too_many_jobs" };
  if (!draftId) {
    const [row] = await exec.select({ total: count() }).from(interpreterInvoices).where(eq(interpreterInvoices.interpreterId, interpreterId));
    if (Number(row?.total ?? 0) >= MAX_INVOICES) return { ok: false, reason: "too_many" };
  }
  const [payer] = await exec.select().from(interpreterPayers).where(and(eq(interpreterPayers.id, payerId), eq(interpreterPayers.interpreterId, interpreterId))).limit(1);
  if (!payer) return { ok: false, reason: "not_found" };
  if (payer.archivedAt) return { ok: false, reason: "payer_archived" };
  if (draftId) {
    const [draft] = await exec.select().from(interpreterInvoices).where(and(eq(interpreterInvoices.id, draftId), eq(interpreterInvoices.interpreterId, interpreterId))).limit(1).for("update");
    if (!draft) return { ok: false, reason: "not_found" };
    if (draft.status !== "draft") return { ok: false, reason: "wrong_status" };
  }
  const taken = await exec
    .select({ personalJobId: interpreterInvoiceLines.personalJobId })
    .from(interpreterInvoiceLines)
    .innerJoin(interpreterInvoices, eq(interpreterInvoiceLines.invoiceId, interpreterInvoices.id))
    .where(and(eq(interpreterInvoices.interpreterId, interpreterId), eq(interpreterInvoiceLines.counts, true), inArray(interpreterInvoiceLines.personalJobId, jobIds), draftId ? ne(interpreterInvoices.id, draftId) : undefined));
  if (taken.length > 0) return { ok: false, reason: "job_taken" };
  const rows = await exec.select().from(interpreterPersonalJobs).where(and(eq(interpreterPersonalJobs.interpreterId, interpreterId), inArray(interpreterPersonalJobs.id, jobIds)));
  const jobs = rows.map(toPersonalJobView).sort((a, b) => a.startsAt.localeCompare(b.startsAt) || a.id.localeCompare(b.id));
  if (jobs.length !== jobIds.length || jobs.some((j) => !isInvoiceable(j, now.getTime()))) return { ok: false, reason: "job_unavailable" };

  const terms = termsOf(payer);
  const priced = jobs.map((job) => ({ job, amounts: lineAmounts(job, terms) as LineAmounts }));
  const totals = totalsOf(priced.map((p) => p.amounts));
  // Every line must be worth at least a cent (the database requires it); say why before it refuses.
  if (priced.some((p) => p.amounts.amountCents < 1)) return { ok: false, reason: "zero_line" };
  if (!totalOk(totals.totalCents)) return { ok: false, reason: "total_range" };

  const header = { payerId, serviceCents: totals.serviceCents, mileageCents: totals.mileageCents, totalCents: totals.totalCents };
  let id: string;
  if (draftId) {
    await exec.delete(interpreterInvoiceLines).where(eq(interpreterInvoiceLines.invoiceId, draftId));
    await exec.update(interpreterInvoices).set({ ...header, updatedAt: now }).where(and(eq(interpreterInvoices.id, draftId), eq(interpreterInvoices.interpreterId, interpreterId)));
    id = draftId;
  } else {
    const [made] = await exec.insert(interpreterInvoices).values({ interpreterId, status: "draft", ...header }).returning({ id: interpreterInvoices.id });
    id = made.id;
  }
  await exec.insert(interpreterInvoiceLines).values(
    priced.map(({ job, amounts }, position) => ({
      invoiceId: id, personalJobId: job.id, counts: true, position, startsAt: new Date(job.startsAt), endsAt: new Date(job.endsAt), timeZone: job.timeZone, setting: job.setting,
      workedMinutes: amounts.workedMinutes, billedMinutes: amounts.billedMinutes, serviceCents: amounts.serviceCents, countedMilesTenths: amounts.countedMilesTenths, mileageCents: amounts.mileageCents, amountCents: amounts.amountCents,
    })),
  );
  return { ok: true, id };
}

/**
 * Sends a draft: locks it, takes the next number, freezes the payer, business and rate copies as they are now, reprices every line from
 * the payer's terms as they are now, and dates it. Run inside a transaction. A second send finds the invoice no longer a draft and takes
 * no number.
 */
/**
 * `copySignoffs`: the database has the sign-off tables (0023). Then each line whose job has a sign-off gets a frozen copy, in this same
 * transaction, so a failure takes no number. Without the tables nothing is looked up (a missing table would abort the transaction).
 */
export async function sendInvoice(exec: Exec, interpreterId: string, id: string, today: string, opts: { copySignoffs?: boolean } = {}): Promise<SendOutcome> {
  const [invoice] = await exec.select().from(interpreterInvoices).where(and(eq(interpreterInvoices.id, id), eq(interpreterInvoices.interpreterId, interpreterId))).limit(1).for("update");
  if (!invoice) return { ok: false, reason: "not_found" };
  if (invoice.status !== "draft") return { ok: false, reason: "wrong_status" };
  const [payer] = await exec.select().from(interpreterPayers).where(and(eq(interpreterPayers.id, invoice.payerId), eq(interpreterPayers.interpreterId, interpreterId))).limit(1);
  if (!payer) return { ok: false, reason: "not_found" };
  const [settings] = await exec.select().from(interpreterInvoiceSettings).where(eq(interpreterInvoiceSettings.interpreterId, interpreterId)).limit(1);
  if (!settings || settings.businessName.trim() === "" || settings.address.trim() === "") return { ok: false, reason: "no_settings" };

  const terms = termsOf(payer);
  const lines = await exec.select().from(interpreterInvoiceLines).where(eq(interpreterInvoiceLines.invoiceId, id)).orderBy(interpreterInvoiceLines.position);
  const repriced = lines.map((l) => ({ id: l.id, amounts: amountsFor(l.workedMinutes, l.countedMilesTenths, terms) }));
  const totals = totalsOf(repriced.map((r) => r.amounts));
  if (repriced.some((r) => r.amounts.amountCents < 1)) return { ok: false, reason: "zero_line" };
  if (!totalOk(totals.totalCents)) return { ok: false, reason: "total_range" };

  const [counter] = await exec
    .update(interpreterInvoiceSettings)
    .set({ nextNumber: sql`${interpreterInvoiceSettings.nextNumber} + 1`, updatedAt: new Date() })
    .where(eq(interpreterInvoiceSettings.interpreterId, interpreterId))
    .returning({ number: sql<number>`${interpreterInvoiceSettings.nextNumber} - 1` });
  if (!counter) throw new Error("The invoice counter could not be read.");
  const sentAt = new Date();
  const sent = await exec
    .update(interpreterInvoices)
    .set({
      status: "sent", number: counter.number, invoiceDate: today, dueDate: dueDateOf(today, payer.terms), sentAt, updatedAt: sentAt,
      serviceCents: totals.serviceCents, mileageCents: totals.mileageCents, totalCents: totals.totalCents,
      payerName: payer.name, payerAddress: payer.address, payerReference: payer.reference,
      fromName: settings.businessName, fromAddress: settings.address, fromContact: settings.contact, paymentInstructions: settings.paymentInstructions,
      rateHourlyCents: payer.hourlyCents, rateMinimumMinutes: payer.minimumMinutes, rateRoundingMinutes: payer.roundingMinutes, rateMileageTenths: payer.mileageRateTenths, terms: payer.terms,
    })
    .where(and(eq(interpreterInvoices.id, id), eq(interpreterInvoices.interpreterId, interpreterId), eq(interpreterInvoices.status, "draft")))
    .returning({ id: interpreterInvoices.id });
  // Cannot happen while the row is locked; if it ever does, the transaction must roll the number back.
  if (sent.length === 0) throw new Error("The invoice changed while it was being sent.");
  for (const r of repriced) {
    await exec.update(interpreterInvoiceLines).set({ billedMinutes: r.amounts.billedMinutes, serviceCents: r.amounts.serviceCents, mileageCents: r.amounts.mileageCents, amountCents: r.amounts.amountCents }).where(eq(interpreterInvoiceLines.id, r.id));
  }
  if (opts.copySignoffs) await freezeSignoffs(exec, interpreterId, lines);
  return { ok: true, number: counter.number };
}

/** Copies each line's job sign-off onto the line, every column, so the sent invoice no longer depends on the job or its sign-off. */
async function freezeSignoffs(exec: Exec, interpreterId: string, lines: { id: string; personalJobId: string | null }[]): Promise<void> {
  const jobIds = lines.flatMap((l) => (l.personalJobId ? [l.personalJobId] : []));
  if (jobIds.length === 0) return;
  const signed = await exec.select().from(interpreterJobSignoffs).where(and(eq(interpreterJobSignoffs.interpreterId, interpreterId), inArray(interpreterJobSignoffs.personalJobId, jobIds)));
  const byJob = new Map(signed.map((s) => [s.personalJobId, s]));
  const copies = lines.flatMap((l) => {
    const s = l.personalJobId ? byJob.get(l.personalJobId) : undefined;
    return s
      ? [{ lineId: l.id, signerName: s.signerName, signerPng: s.signerPng, interpreterName: s.interpreterName, interpreterPng: s.interpreterPng, signedAt: s.signedAt, startsAt: s.startsAt, endsAt: s.endsAt, breakMinutes: s.breakMinutes, timeZone: s.timeZone, setting: s.setting }]
      : [];
  });
  if (copies.length > 0) await exec.insert(interpreterInvoiceLineSignoffs).values(copies);
}

/** Why a conditioned update changed nothing: there is no such invoice for this interpreter, or it was not in the status the change needs. */
async function whyNot(exec: Exec, interpreterId: string, id: string): Promise<{ ok: false; reason: Reason }> {
  const [row] = await exec.select({ status: interpreterInvoices.status }).from(interpreterInvoices).where(and(eq(interpreterInvoices.id, id), eq(interpreterInvoices.interpreterId, interpreterId))).limit(1);
  return { ok: false, reason: row ? "wrong_status" : "not_found" };
}

/** Marks a sent invoice paid on `paidOn`, or (null) undoes it back to sent. */
export async function setPaid(exec: Exec, interpreterId: string, id: string, paidOn: string | null): Promise<TransitionOutcome> {
  const rows = await exec
    .update(interpreterInvoices)
    .set(paidOn === null ? { status: "sent", paidOn: null, updatedAt: new Date() } : { status: "paid", paidOn, updatedAt: new Date() })
    .where(and(eq(interpreterInvoices.id, id), eq(interpreterInvoices.interpreterId, interpreterId), eq(interpreterInvoices.status, paidOn === null ? "paid" : "sent")))
    .returning({ id: interpreterInvoices.id });
  return rows.length > 0 ? { ok: true } : whyNot(exec, interpreterId, id);
}

/** Voids a sent invoice: its number stays, and its jobs stop counting so they can be invoiced again. */
export async function voidInvoice(exec: Exec, interpreterId: string, id: string, now: Date): Promise<TransitionOutcome> {
  const rows = await exec
    .update(interpreterInvoices)
    .set({ status: "void", voidedAt: now, updatedAt: now })
    .where(and(eq(interpreterInvoices.id, id), eq(interpreterInvoices.interpreterId, interpreterId), eq(interpreterInvoices.status, "sent")))
    .returning({ id: interpreterInvoices.id });
  if (rows.length === 0) return whyNot(exec, interpreterId, id);
  await exec.update(interpreterInvoiceLines).set({ counts: false }).where(eq(interpreterInvoiceLines.invoiceId, id));
  return { ok: true };
}

export async function deleteDraft(exec: Exec, interpreterId: string, id: string): Promise<TransitionOutcome> {
  const rows = await exec
    .delete(interpreterInvoices)
    .where(and(eq(interpreterInvoices.id, id), eq(interpreterInvoices.interpreterId, interpreterId), eq(interpreterInvoices.status, "draft")))
    .returning({ id: interpreterInvoices.id });
  return rows.length > 0 ? { ok: true } : whyNot(exec, interpreterId, id);
}
