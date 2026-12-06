import { requireInterpreter } from "@/lib/auth/guards";
import { isMissingTable } from "@/lib/availability/personalJobConflict";
import { interpreterToday, isUuid } from "@/lib/invoicing/guard";
import { listInvoices, readInvoice, readSettings } from "@/lib/invoicing/store";
import type { InvoiceDetail, InvoiceSummary, SettingsView } from "@/lib/invoicing/types";
import { logError } from "@/lib/logError";

/**
 * What the invoice pages need, for the signed-in interpreter only. Plain server code called by the pages (not a Server Action, so not a
 * public endpoint). A problem is a status the page says in words: "not_ready" (migration 0022 is not on this database), "not_linked"
 * (the login has no interpreter profile), "not_found" (no such invoice of theirs), "error" (logged by code only).
 */

export type Problem = "not_ready" | "not_linked" | "error";
export type ListData = { status: "ok"; invoices: InvoiceSummary[] } | { status: Problem };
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
    return { status: "ok", invoices: await listInvoices(me.interpreterId) };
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
