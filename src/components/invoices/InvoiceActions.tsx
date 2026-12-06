import Link from "next/link";
import type { InvoiceActionsApi } from "@/hooks/useInvoiceActions";
import type { InvoiceStatus } from "@/lib/invoicing/limits";

const BASE = "inline-flex min-h-11 items-center justify-center rounded-full px-5 text-[14px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--forest)] disabled:opacity-50 sm:min-h-10";
const PRIMARY = `${BASE} bg-[var(--forest)] text-white hover:opacity-90`;
const QUIET = `${BASE} border border-[var(--banner-edge)] bg-white text-[var(--ink)] hover:bg-[var(--surface)]`;
const DANGER = `${BASE} border border-[var(--banner-edge)] bg-white text-red-700 hover:bg-red-50`;

interface Props {
  invoice: { id: string; status: InvoiceStatus };
  /** Interpreter Pro has lapsed: creating, editing, sending and voiding step aside (the server refuses them too). */
  locked: boolean;
  api: InvoiceActionsApi;
}

/** The buttons for one invoice, by status. A lapsed interpreter keeps Download, Mark paid, Undo paid and Delete draft. */
export function InvoiceActions({ invoice, locked, api }: Props) {
  const { state, setConfirm, setPaidOn } = api;
  const { status, id } = invoice;
  const pdf = (
    <a href={`/api/my-work/invoices/${id}/pdf`} className={QUIET}>Download PDF</a>
  );
  return (
    <div className="space-y-3" data-invoice-actions="">
      <div className="flex flex-wrap items-center gap-2">
        {status === "draft" && (
          <>
            {!locked && <button type="button" onClick={() => void api.send()} disabled={state.busy} className={PRIMARY}>Mark sent</button>}
            {!locked && <Link href={`/my-work/invoices/${id}/edit`} className={QUIET}>Edit draft</Link>}
            {state.confirm === "delete" ? (
              <>
                <span className="text-[13px] text-[var(--sage)]">Delete this draft?</span>
                <button type="button" onClick={() => void api.deleteDraft()} disabled={state.busy} className={`${BASE} bg-red-600 text-white hover:bg-red-700`}>Yes, delete</button>
                <button type="button" onClick={() => setConfirm(null)} className={QUIET}>Keep</button>
              </>
            ) : (
              <button type="button" onClick={() => setConfirm("delete")} className={DANGER}>Delete draft</button>
            )}
          </>
        )}
        {status === "sent" && (
          <>
            {pdf}
            {state.confirm === "void" ? (
              <>
                <span className="text-[13px] text-[var(--sage)]">Void this invoice? Its jobs can be invoiced again, and its number is not reused.</span>
                <button type="button" onClick={() => void api.voidIt()} disabled={state.busy} className={`${BASE} bg-red-600 text-white hover:bg-red-700`}>Yes, void</button>
                <button type="button" onClick={() => setConfirm(null)} className={QUIET}>Keep</button>
              </>
            ) : (
              !locked && <button type="button" onClick={() => setConfirm("void")} className={DANGER}>Void</button>
            )}
          </>
        )}
        {status === "paid" && (
          <>
            {pdf}
            <button type="button" onClick={() => void api.undoPaid()} disabled={state.busy} className={QUIET}>Undo paid</button>
          </>
        )}
        {status === "void" && pdf}
      </div>
      {status === "sent" && (
        <div className="flex flex-wrap items-end gap-2">
          <label className="text-[13px] text-[var(--sage)]">
            <span className="mb-1 block">Paid on</span>
            <input type="date" value={state.paidOn} onChange={(e) => setPaidOn(e.target.value)} className="min-h-11 rounded-full border border-[var(--banner-edge)] bg-white px-4 text-[14px] text-[var(--ink)] sm:min-h-10" />
          </label>
          <button type="button" onClick={() => void api.markPaid()} disabled={state.busy} className={PRIMARY}>Mark paid</button>
        </div>
      )}
      {state.error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-[13px] text-red-800">{state.error}</p>}
    </div>
  );
}
