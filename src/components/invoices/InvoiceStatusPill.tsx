import type { InvoiceStatus } from "@/lib/invoicing/limits";

const STYLE: Record<InvoiceStatus, { label: string; className: string }> = {
  draft: { label: "Draft", className: "bg-[#F3F2EE] text-slate-600" },
  sent: { label: "Sent", className: "bg-[var(--tint)] text-[var(--tint-ink)]" },
  paid: { label: "Paid", className: "bg-emerald-50 text-emerald-800" },
  void: { label: "Void", className: "bg-red-50 text-red-700" },
};

export function InvoiceStatusPill({ status }: { status: InvoiceStatus }) {
  const s = STYLE[status];
  return <span data-invoice-status={status} className={`inline-flex items-center rounded-full px-3 py-1 text-[11px] font-semibold ${s.className}`}>{s.label}</span>;
}
