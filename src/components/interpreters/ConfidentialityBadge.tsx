import { ShieldAlert, ShieldCheck } from "lucide-react";
import type { ConfidentialityStatus } from "@/lib/confidentiality/rules";

const LOOK: Record<ConfidentialityStatus, { label: string; className: string }> = {
  signed: { label: "Signed", className: "border-emerald-200 bg-emerald-50 text-emerald-800" },
  due: { label: "Agreement due", className: "border-amber-200 bg-amber-50 text-amber-900" },
  overdue: { label: "Agreement overdue", className: "border-red-200 bg-red-50 text-red-800" },
};

/** This period's confidentiality agreement on a roster card, in words. Nothing when no text is published or the profile has no login. */
export function ConfidentialityBadge({ status }: { status: ConfidentialityStatus | null | undefined }) {
  if (!status) return null;
  const look = LOOK[status];
  const Icon = status === "signed" ? ShieldCheck : ShieldAlert;
  return (
    <span
      data-confidentiality={status}
      title="This period's confidentiality agreement"
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${look.className}`}
    >
      <Icon className="h-3 w-3" aria-hidden="true" />
      {look.label}
    </span>
  );
}
