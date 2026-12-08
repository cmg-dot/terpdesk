import { and, asc, desc, eq, inArray, isNull, ne } from "drizzle-orm";
import { db } from "@/db";
import { interpreterInvoiceLines, interpreterInvoiceSettings, interpreterInvoices, interpreterPayers } from "@/db/invoicingSchema";
import type { SelectInvoice, SelectInvoiceLine, SelectPayer } from "@/db/invoicingSchema";
import { interpreterPersonalJobs } from "@/db/personalJobsSchema";
import { amountsFor, formatInvoiceNumber, totalsOf } from "@/lib/invoicing/math";
import type { RateTerms } from "@/lib/invoicing/math";
import { isInvoiceable } from "@/lib/invoicing/rules";
import type { FrozenCopy, InvoiceDetail, InvoiceSummary, LineView, PayerView, SettingsView } from "@/lib/invoicing/types";
import { MAX_INVOICES } from "@/lib/invoicing/limits";
import { toPersonalJobView } from "@/lib/personalJobs";
import type { PersonalJobView } from "@/lib/personalJobs";
import { MAX_PERSONAL_JOBS } from "@/lib/validation/personalJob";
import { readJobSignoffs, readLineSignoffs } from "@/lib/signoffs/store";

/**
 * The reads of personal invoicing. Plain server code (not a Server Action): every function takes `interpreterId` from the caller's
 * session and puts it in the query, so an id from the browser never reaches another interpreter's rows. A missing table throws the
 * database's own error; callers turn it into "not set up yet" with isMissingTable.
 */

const iso = (d: Date): string => d.toISOString();

const termsOf = (p: { hourlyCents: number; minimumMinutes: number; roundingMinutes: number; mileageRateTenths: number }): RateTerms => ({
  hourlyCents: p.hourlyCents, minimumMinutes: p.minimumMinutes, roundingMinutes: p.roundingMinutes, mileageRateTenths: p.mileageRateTenths,
});

export function payerView(row: SelectPayer): PayerView {
  return {
    id: row.id, name: row.name, address: row.address, reference: row.reference, hourlyCents: row.hourlyCents, minimumMinutes: row.minimumMinutes, roundingMinutes: row.roundingMinutes,
    mileageRateTenths: row.mileageRateTenths, terms: row.terms, archived: row.archivedAt !== null,
  };
}

export function lineView(row: SelectInvoiceLine): LineView {
  return {
    id: row.id, personalJobId: row.personalJobId, position: row.position, startsAt: iso(row.startsAt), endsAt: iso(row.endsAt), timeZone: row.timeZone, setting: row.setting,
    workedMinutes: row.workedMinutes, billedMinutes: row.billedMinutes, serviceCents: row.serviceCents, countedMilesTenths: row.countedMilesTenths, mileageCents: row.mileageCents, amountCents: row.amountCents,
  };
}

/** The frozen copy of a sent invoice, or null while it is a draft. */
export function frozenOf(row: SelectInvoice): FrozenCopy | null {
  if (row.status === "draft" || row.number === null || row.invoiceDate === null || row.dueDate === null || row.sentAt === null || row.terms === null) return null;
  if (row.payerName === null || row.fromName === null || row.rateHourlyCents === null || row.rateMinimumMinutes === null || row.rateRoundingMinutes === null || row.rateMileageTenths === null) return null;
  return {
    number: row.number, invoiceDate: row.invoiceDate, dueDate: row.dueDate, sentAt: iso(row.sentAt),
    payer: { name: row.payerName, address: row.payerAddress ?? "", reference: row.payerReference ?? "" },
    from: { name: row.fromName, address: row.fromAddress ?? "", contact: row.fromContact ?? "", paymentInstructions: row.paymentInstructions ?? "" },
    rate: { hourlyCents: row.rateHourlyCents, minimumMinutes: row.rateMinimumMinutes, roundingMinutes: row.rateRoundingMinutes, mileageRateTenths: row.rateMileageTenths },
    terms: row.terms,
  };
}

export async function listPayers(interpreterId: string, opts: { includeArchived: boolean }): Promise<PayerView[]> {
  const mine = eq(interpreterPayers.interpreterId, interpreterId);
  const rows = await db.select().from(interpreterPayers).where(opts.includeArchived ? mine : and(mine, isNull(interpreterPayers.archivedAt))).orderBy(asc(interpreterPayers.name));
  return rows.map(payerView);
}

export async function readSettings(interpreterId: string): Promise<SettingsView | null> {
  const [row] = await db.select().from(interpreterInvoiceSettings).where(eq(interpreterInvoiceSettings.interpreterId, interpreterId)).limit(1);
  return row ? { businessName: row.businessName, address: row.address, contact: row.contact, paymentInstructions: row.paymentInstructions, nextNumber: row.nextNumber } : null;
}

export async function listInvoices(interpreterId: string): Promise<InvoiceSummary[]> {
  const [rows, payers] = await Promise.all([
    db.select().from(interpreterInvoices).where(eq(interpreterInvoices.interpreterId, interpreterId)).orderBy(desc(interpreterInvoices.createdAt)).limit(MAX_INVOICES),
    listPayers(interpreterId, { includeArchived: true }),
  ]);
  const names = new Map(payers.map((p) => [p.id, p.name]));
  // A draft is worth what its payer's terms say now (Mark sent will freeze exactly that); a sent invoice keeps the figure it was frozen at.
  const draftIds = rows.filter((r) => r.status === "draft").map((r) => r.id);
  const draftLines = draftIds.length === 0 ? [] : await db.select().from(interpreterInvoiceLines).where(inArray(interpreterInvoiceLines.invoiceId, draftIds));
  const draftTotal = (invoiceId: string, payerId: string, stored: number): number => {
    const payer = payers.find((p) => p.id === payerId);
    const lines = draftLines.filter((l) => l.invoiceId === invoiceId);
    return payer && lines.length > 0 ? totalsOf(lines.map((l) => amountsFor(l.workedMinutes, l.countedMilesTenths, termsOf(payer)))).totalCents : stored;
  };
  return rows.map((r) => ({
    id: r.id, payerId: r.payerId, status: r.status, number: r.number, payerName: r.payerName ?? names.get(r.payerId) ?? "Payer", invoiceDate: r.invoiceDate, dueDate: r.dueDate, paidOn: r.paidOn,
    totalCents: r.status === "draft" ? draftTotal(r.id, r.payerId, r.totalCents) : r.totalCents, createdAt: iso(r.createdAt),
  }));
}

/** One of the interpreter's own invoices with its lines, or null. */
export async function readInvoice(interpreterId: string, id: string): Promise<InvoiceDetail | null> {
  const [row] = await db.select().from(interpreterInvoices).where(and(eq(interpreterInvoices.id, id), eq(interpreterInvoices.interpreterId, interpreterId))).limit(1);
  if (!row) return null;
  const [lines, [payer]] = await Promise.all([
    db.select().from(interpreterInvoiceLines).where(eq(interpreterInvoiceLines.invoiceId, row.id)).orderBy(asc(interpreterInvoiceLines.position)),
    db.select().from(interpreterPayers).where(and(eq(interpreterPayers.id, row.payerId), eq(interpreterPayers.interpreterId, interpreterId))).limit(1),
  ]);
  // Sign-offs: the job's current one while a draft, the frozen copy once sent. Reads fail open (no sign-offs).
  const bound = row.status === "draft" ? await readJobSignoffs(interpreterId) : await readLineSignoffs(lines.map((l) => l.id));
  const views = lines.map((l) => ({ ...lineView(l), signoff: (row.status === "draft" ? (l.personalJobId ? bound[l.personalJobId] : undefined) : bound[l.id]) ?? null }));
  const live = row.status === "draft" && payer ? views.map((l) => ({ l, amounts: amountsFor(l.workedMinutes, l.countedMilesTenths, termsOf(payer)) })) : null;
  const totals = live ? totalsOf(live.map((x) => x.amounts)) : null;
  return {
    id: row.id, status: row.status, payerId: row.payerId, paidOn: row.paidOn, frozen: frozenOf(row), payer: payer ? payerView(payer) : null,
    serviceCents: totals?.serviceCents ?? row.serviceCents, mileageCents: totals?.mileageCents ?? row.mileageCents, totalCents: totals?.totalCents ?? row.totalCents,
    lines: live ? live.map(({ l, amounts }) => ({ ...l, billedMinutes: amounts.billedMinutes, serviceCents: amounts.serviceCents, mileageCents: amounts.mileageCents, amountCents: amounts.amountCents })) : views,
  };
}

/**
 * The interpreter's own jobs that can go on an invoice now: ended, with time worked, and not on a live (counting) line of any invoice.
 * While editing a draft, that draft's own lines do not count, so its jobs stay ticked.
 */
export async function eligibleJobs(interpreterId: string, nowMs: number, opts: { includeDraftId?: string } = {}): Promise<PersonalJobView[]> {
  const live = and(eq(interpreterInvoices.interpreterId, interpreterId), eq(interpreterInvoiceLines.counts, true), opts.includeDraftId ? ne(interpreterInvoices.id, opts.includeDraftId) : undefined);
  const [jobs, taken] = await Promise.all([
    db.select().from(interpreterPersonalJobs).where(eq(interpreterPersonalJobs.interpreterId, interpreterId)).orderBy(desc(interpreterPersonalJobs.startsAt)).limit(MAX_PERSONAL_JOBS),
    db.select({ personalJobId: interpreterInvoiceLines.personalJobId }).from(interpreterInvoiceLines).innerJoin(interpreterInvoices, eq(interpreterInvoiceLines.invoiceId, interpreterInvoices.id)).where(live),
  ]);
  const takenIds = new Set(taken.map((t) => t.personalJobId));
  return jobs.map(toPersonalJobView).filter((j) => !takenIds.has(j.id) && isInvoiceable(j, nowMs));
}

/** For each of these jobs that is on a live invoice: "INV-0003", or "Draft" while that invoice is a draft. */
export async function invoicedJobLabels(interpreterId: string, jobIds: readonly string[]): Promise<Record<string, string>> {
  if (jobIds.length === 0) return {};
  const lines = await db
    .select({ personalJobId: interpreterInvoiceLines.personalJobId, invoiceId: interpreterInvoiceLines.invoiceId })
    .from(interpreterInvoiceLines)
    .where(and(eq(interpreterInvoiceLines.counts, true), inArray(interpreterInvoiceLines.personalJobId, [...jobIds])));
  if (lines.length === 0) return {};
  const invoices = await db
    .select({ id: interpreterInvoices.id, status: interpreterInvoices.status, number: interpreterInvoices.number })
    .from(interpreterInvoices)
    .where(and(eq(interpreterInvoices.interpreterId, interpreterId), inArray(interpreterInvoices.id, lines.map((l) => l.invoiceId))));
  const byId = new Map(invoices.map((i) => [i.id, i]));
  const out: Record<string, string> = {};
  for (const line of lines) {
    const invoice = byId.get(line.invoiceId);
    if (invoice && line.personalJobId) out[line.personalJobId] = invoice.number === null ? "Draft" : formatInvoiceNumber(invoice.number);
  }
  return out;
}
