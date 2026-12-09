import { requireInterpreter } from "@/lib/auth/guards";
import { invoicingSetup } from "@/lib/invoicing/setup";
import type { InvoicingSetup } from "@/lib/invoicing/setup";
import { isMissingTable } from "@/lib/availability/personalJobConflict";
import { interpreterToday, isUuid } from "@/lib/invoicing/guard";
import { eligibleJobs, listInvoices, listPayers, readInvoice, readSettings } from "@/lib/invoicing/store";
import type { InvoiceDetail, InvoiceSummary, PayerView, SettingsView } from "@/lib/invoicing/types";
import type { PersonalJobView } from "@/lib/personalJobs";
import { logError } from "@/lib/logError";
import { readJobSignoffs } from "@/lib/signoffs/store";
import type { SignoffMeta } from "@/lib/signoffs/rules";

/**
 * What the invoice pages need, for the signed-in interpreter only. Plain server code called by the pages (not a Server Action, so not a
 * public endpoint). A problem is a status the page says in words: "not_ready" (migration 0022 is not on this database), "not_linked"
 * (the login has no interpreter profile), "not_found" (no such invoice of theirs), "error" (logged by code only).
 */

export type Problem = "not_ready" | "not_linked" | "error";
export type ListData = { status: "ok"; invoices: InvoiceSummary[]; setup: InvoicingSetup } | { status: Problem };
export type DetailData = { status: "ok"; invoice: InvoiceDetail; settings: SettingsView | null; today: string } | { status: Problem | "not_found" };

export async function whoAmI(): Promise<{ interpreterId: string } | null> {
  try {
    const { interpreterId } = await requireInterpreter();
    return { interpreterId };
  } catch {
    return null;
  }
}

export function problemOf(context: string, err: unknown): Problem {
  if (isMissingTable(err)) return "not_ready";
  logError(context, err);
  return "error";
}

export async function loadInvoiceList(): Promise<ListData> {
  const me = await whoAmI();
  if (!me) return { status: "not_linked" };
  try {
    const [invoices, settings, payers] = await Promise.all([listInvoices(me.interpreterId), readSettings(me.interpreterId), listPayers(me.interpreterId, { includeArchived: false })]);
    return { status: "ok", invoices, setup: invoicingSetup(settings, payers.length) };
  } catch (err) {
    return { status: problemOf("loadInvoiceList", err) };
  }
}

export async function loadInvoiceDetail(id: string): Promise<DetailData> {
  const me = await whoAmI();
  if (!me) return { status: "not_linked" };
  if (!isUuid(id)) return { status: "not_found" };
  try {
    const [invoice, settings, today] = await Promise.all([readInvoice(me.interpreterId, id), readSettings(me.interpreterId), interpreterToday(me.interpreterId)]);
    return invoice ? { status: "ok", invoice, settings, today } : { status: "not_found" };
  } catch (err) {
    return { status: problemOf("loadInvoiceDetail", err) };
  }
}

export type BuilderData =
  | { status: "ok"; payers: PayerView[]; jobs: PersonalJobView[]; draft: { id: string; payerId: string; jobIds: string[] } | null; settings: SettingsView | null; signoffs: Record<string, SignoffMeta> }
  | { status: Problem | "not_found" | "not_draft" };

/** What the draft builder needs: the payers that can be billed, the jobs that can go on an invoice, and (editing) the draft itself. */
export async function loadBuilder(draftId?: string): Promise<BuilderData> {
  const me = await whoAmI();
  if (!me) return { status: "not_linked" };
  if (draftId !== undefined && !isUuid(draftId)) return { status: "not_found" };
  try {
    const draft = draftId ? await readInvoice(me.interpreterId, draftId) : null;
    if (draftId && !draft) return { status: "not_found" };
    if (draft && draft.status !== "draft") return { status: "not_draft" };
    // The jobs' sign-offs (names and times, never the pictures) for the live paper and the "Signed off" tags.
    const [payers, jobs, settings, signoffs] = await Promise.all([
      listPayers(me.interpreterId, { includeArchived: false }),
      eligibleJobs(me.interpreterId, Date.now(), { includeDraftId: draftId }),
      readSettings(me.interpreterId),
      readJobSignoffs(me.interpreterId),
    ]);
    return { status: "ok", payers, jobs, settings, signoffs, draft: draft ? { id: draft.id, payerId: draft.payerId, jobIds: draft.lines.flatMap((l) => (l.personalJobId ? [l.personalJobId] : [])) } : null };
  } catch (err) {
    return { status: problemOf("loadBuilder", err) };
  }
}

export type BusinessData = { status: "ok"; settings: SettingsView | null; numberingStarted: boolean } | { status: Problem };

/** The Business Details tab: the details printed on every invoice, and whether the starting number is still open. */
export async function loadBusinessPage(): Promise<BusinessData> {
  const me = await whoAmI();
  if (!me) return { status: "not_linked" };
  try {
    const [settings, invoices] = await Promise.all([readSettings(me.interpreterId), listInvoices(me.interpreterId)]);
    return { status: "ok", settings, numberingStarted: invoices.some((i) => i.number !== null) };
  } catch (err) {
    return { status: problemOf("loadBusinessPage", err) };
  }
}

/** `numberingStarted`: some invoice already has a number, so the starting number is fixed. */
export type PayersData = { status: "ok"; payers: PayerView[]; settings: SettingsView | null; invoiceCounts: Record<string, number>; numberingStarted: boolean } | { status: Problem };

export async function loadPayersPage(): Promise<PayersData> {
  const me = await whoAmI();
  if (!me) return { status: "not_linked" };
  try {
    const [payers, settings, invoices] = await Promise.all([listPayers(me.interpreterId, { includeArchived: false }), readSettings(me.interpreterId), listInvoices(me.interpreterId)]);
    const invoiceCounts: Record<string, number> = {};
    for (const i of invoices) invoiceCounts[i.payerId] = (invoiceCounts[i.payerId] ?? 0) + 1;
    return { status: "ok", payers, settings, invoiceCounts, numberingStarted: invoices.some((i) => i.number !== null) };
  } catch (err) {
    return { status: problemOf("loadPayersPage", err) };
  }
}
