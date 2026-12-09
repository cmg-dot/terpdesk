import { formatInTimeZone } from "date-fns-tz";
import { SCROLLBAR_CLASS } from "@/components/ui/popoverStyles";
import { formatCents, formatRate } from "@/lib/billing/money";
import { hoursText, lineDate, milesText, timeRange, usDate } from "@/lib/invoicing/format";
import { TERMS_LABELS } from "@/lib/invoicing/limits";
import { formatInvoiceNumber } from "@/lib/invoicing/math";
import type { InvoiceDetail, LineView, SettingsView } from "@/lib/invoicing/types";

const LABEL = "text-[11px] font-semibold uppercase tracking-wide text-[var(--sage)]";

const Block = ({ title, name, lines }: { title: string; name: string; lines: string[] }) => (
  <div className="min-w-0">
    <p className={LABEL}>{title}</p>
    <p className="mt-1 break-words text-[15px] font-semibold text-[var(--ink)]">{name}</p>
    {lines.filter(Boolean).map((l, i) => <p key={i} className="whitespace-pre-line break-words text-[13px] text-[var(--sage)]">{l}</p>)}
  </div>
);

/** One line's sign-off, as its Service sign-offs page prints it. Pictures come from the owner-only image route. */
const Signoff = ({ line, draft }: { line: LineView; draft: boolean }) => {
  const s = line.signoff!;
  const src = (who: "signer" | "interpreter") => `/api/my-work/signoffs/${draft ? "job" : "line"}/${draft ? line.personalJobId : line.id}/${who}`;
  const Signature = ({ label, name, who }: { label: string; name: string; who: "signer" | "interpreter" }) => (
    <div className="min-w-0">
      <p className={LABEL}>{label}</p>
      {name && <p className="mt-1 break-words text-[14px] text-[var(--ink)]">{name}</p>}
      {/* eslint-disable-next-line @next/next/no-img-element -- a private, never-cached picture from our own route; next/image would cache it */}
      <img src={src(who)} alt={`Signature${name ? ` of ${name}` : ""}`} className="mt-1 h-16 w-full max-w-[230px] border-b border-[var(--banner-edge)] object-contain object-left-bottom" />
    </div>
  );
  return (
    <li data-signoff={line.id} className="space-y-2 rounded-xl border border-[var(--banner-edge)] p-3 text-[13px]">
      <p className="font-medium text-[var(--ink)]">Line {line.position + 1}: {lineDate(s.hours)}, {timeRange(s.hours)}{s.hours.breakMinutes > 0 ? `, ${s.hours.breakMinutes} min break` : ""}{s.hours.setting ? `, ${s.hours.setting}` : ""}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Signature label="Signed for the organization by" name={s.signerName} who="signer" />
        <Signature label="Interpreter" name={s.interpreterName} who="interpreter" />
      </div>
      <p className="text-[12px] text-[var(--sage)]">Signed {formatInTimeZone(new Date(s.signedAt), s.hours.timeZone, "MM/dd/yyyy h:mm a zzz")}</p>
    </li>
  );
};

/** A line's sign-off on the live paper: who and when only. The pictures are private and load on the saved draft and the PDF, not while building. */
const SignoffText = ({ line }: { line: LineView }) => (
  <li data-signoff={line.id} className="text-[13px] text-[var(--ink)]">
    Line {line.position + 1}: signed by {line.signoff!.signerName}, {formatInTimeZone(new Date(line.signoff!.signedAt), line.signoff!.hours.timeZone, "MMM d, h:mm a")}
  </li>
);

/**
 * The invoice as it will print. A sent, paid or void invoice shows ONLY its frozen copy; a draft shows the payer and business details
 * as they are now and says it will freeze when sent. `compact` draws every line stacked (a narrow column or a sheet); `live` is the
 * builder's paper: sign-offs as text, no pictures.
 */
export function InvoicePreview({ invoice, settings, compact = false, live = false }: { invoice: InvoiceDetail; settings: SettingsView | null; compact?: boolean; live?: boolean }) {
  const f = invoice.frozen;
  const from = f ? f.from : { name: settings?.businessName ?? "", address: settings?.address ?? "", contact: settings?.contact ?? "", paymentInstructions: settings?.paymentInstructions ?? "" };
  const to = f ? f.payer : { name: invoice.payer?.name ?? "Payer", address: invoice.payer?.address ?? "", reference: invoice.payer?.reference ?? "" };
  const rate = f ? f.rate : invoice.payer;
  const mileageRateTenths = f ? f.rate.mileageRateTenths : invoice.payer?.mileageRateTenths ?? 0;

  return (
    <article data-invoice-preview="" className="space-y-5 rounded-2xl border border-[var(--banner-edge)] bg-white p-4 sm:p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <Block title="From" name={from.name || "Your business name"} lines={[from.address, from.contact]} />
        <div className="space-y-0.5 text-[13px] text-[var(--sage)] sm:text-right">
          <p className="text-[18px] font-semibold text-[var(--ink)]">{f ? formatInvoiceNumber(f.number) : "Draft"}</p>
          {f && <p>Invoice date: {usDate(f.invoiceDate)}</p>}
          {f && <p>Due date: {usDate(f.dueDate)}</p>}
          {f && <p>Terms: {TERMS_LABELS[f.terms]}</p>}
          {invoice.paidOn && <p className="font-medium text-emerald-800">Paid {usDate(invoice.paidOn)}</p>}
        </div>
      </div>
      <Block title="Bill to" name={to.name} lines={[to.address, to.reference ? `Reference: ${to.reference}` : ""]} />
      {/* A table from the small breakpoint up; on a phone (or compact) each job is a card, so no amount is hidden off to the side. */}
      {!compact && (
      <div className={`hidden overflow-x-auto pb-1 [&::-webkit-scrollbar]:h-2 sm:block ${SCROLLBAR_CLASS}`}>
        <table className="w-full min-w-[520px] text-left text-[13px]">
          <thead>
            <tr className="border-b border-[var(--banner-edge)] text-[11px] uppercase tracking-wide text-[var(--sage)]">
              <th className="py-2 pr-3 font-semibold">Date</th><th className="py-2 pr-3 font-semibold">Time</th><th className="py-2 pr-3 font-semibold">Setting</th>
              <th className="py-2 pr-3 text-right font-semibold">Hours</th><th className="py-2 pr-3 text-right font-semibold">Miles</th><th className="py-2 text-right font-semibold">Amount</th>
            </tr>
          </thead>
          <tbody>
            {invoice.lines.map((l) => (
              <tr key={l.id} className="border-b border-gray-100 text-[var(--ink)]">
                <td className="py-2 pr-3">{lineDate(l)}</td><td className="py-2 pr-3">{timeRange(l)}</td><td className="py-2 pr-3">{l.setting}</td>
                <td className="py-2 pr-3 text-right">{hoursText(l.billedMinutes)}</td><td className="py-2 pr-3 text-right">{milesText(l.countedMilesTenths)}</td><td className="py-2 text-right">{formatCents(l.amountCents)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      )}
      <ul className={`space-y-2 ${compact ? "" : "sm:hidden"}`} role="list">
        {invoice.lines.map((l) => (
          <li key={l.id} className="flex items-start justify-between gap-3 border-b border-gray-100 pb-2 text-[13px] text-[var(--ink)]">
            <span className="min-w-0">
              <span className="block font-medium">{lineDate(l)}</span>
              <span className="block text-[var(--sage)]">{timeRange(l)}</span>
              <span className="block text-[var(--sage)]">{[l.setting, `${hoursText(l.billedMinutes)} h`, l.countedMilesTenths > 0 ? `${milesText(l.countedMilesTenths)} mi` : ""].filter(Boolean).join(" · ")}</span>
            </span>
            <span className="shrink-0 font-semibold">{formatCents(l.amountCents)}</span>
          </li>
        ))}
      </ul>
      <div className={`space-y-1 text-[14px] ${compact ? "" : "sm:ml-auto sm:max-w-xs"}`}>
        {rate && <p className="text-[12px] text-[var(--sage)]">Rate {formatCents(rate.hourlyCents)} per hour{mileageRateTenths > 0 ? `, mileage at ${formatRate(mileageRateTenths / 10)} per mile` : ""}</p>}
        <p className="flex justify-between"><span>Services</span><span>{formatCents(invoice.serviceCents)}</span></p>
        {invoice.mileageCents > 0 && <p className="flex justify-between"><span>Mileage</span><span>{formatCents(invoice.mileageCents)}</span></p>}
        <p className="flex justify-between border-t border-[var(--banner-edge)] pt-1 text-[16px] font-semibold text-[var(--ink)]"><span>Total due</span><span>{formatCents(invoice.totalCents)}</span></p>
      </div>
      {from.paymentInstructions && <Block title="Payment instructions" name="" lines={[from.paymentInstructions]} />}
      {invoice.lines.some((l) => l.signoff) && (
        <section data-signoffs="" className="space-y-2 border-t border-[var(--banner-edge)] pt-4">
          <p className={LABEL}>Service sign-offs</p>
          <ul role="list" className="space-y-2">
            {invoice.lines.filter((l) => l.signoff).map((l) => (live ? <SignoffText key={l.id} line={l} /> : <Signoff key={l.id} line={l} draft={invoice.status === "draft"} />))}
          </ul>
          {live && <p className="text-[12px] text-[var(--sage)]">Signature pictures appear on the saved draft and the PDF.</p>}
        </section>
      )}
    </article>
  );
}
