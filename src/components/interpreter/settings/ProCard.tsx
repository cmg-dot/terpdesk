import Link from "next/link";
import { Check } from "lucide-react";
import { AGENCY_FREE, PRO_BENEFITS, settingsCopy } from "@/lib/subscription/copy";
import type { ProView } from "@/lib/subscription/entitlement";

/** The PRO mark: dark ink on pale gold (about 9:1), the same in every accent. */
function ProBadge() {
  return <span className="rounded-md bg-[#EBD596] px-2 py-0.5 text-[11px] font-bold tracking-[0.08em] text-[#3A2A06]">PRO</span>;
}

const PRIMARY = "inline-flex min-h-11 items-center justify-center rounded-full bg-[var(--forest)] px-6 text-[15px] font-semibold text-white transition-colors hover:bg-[var(--forest-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--forest)] focus-visible:ring-offset-2";

/**
 * Interpreter Pro on /interpreter-settings. Hidden while Pro is switched off. Someone who has not subscribed sees what Pro adds and the
 * one button (the free trial, or a plain subscription once the trial is used); a subscriber sees their status and Manage billing.
 * Every word about price and trial comes from lib/subscription/copy.ts, so it always matches /upgrade.
 */
export function ProCard({ pro }: { pro: ProView }) {
  if (!pro.enforced) return null;
  const { line, link } = settingsCopy(pro);

  if (pro.state !== "free") {
    return (
      <section aria-labelledby="pro-heading" className="flex flex-col gap-4 rounded-2xl border border-[#E4CF97] bg-white p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5">
            <ProBadge />
            <h2 id="pro-heading" className="text-[17px] font-semibold text-[var(--ink)]">Interpreter Pro</h2>
          </div>
          <p className="mt-1.5 text-[14px] text-[var(--sage)]">{line}</p>
        </div>
        <Link href="/upgrade" className={`${PRIMARY} shrink-0`}>
          {link}
        </Link>
      </section>
    );
  }

  return (
    <section
      aria-labelledby="pro-heading"
      className="relative overflow-hidden rounded-2xl border border-[#E4CF97] p-5 sm:p-7"
      style={{ backgroundImage: "linear-gradient(135deg, rgb(var(--mint-rgb)) 0%, #FFFCF4 58%, #FBF3DE 100%)" }}
    >
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end lg:gap-10">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5">
            <ProBadge />
            <h2 id="pro-heading" className="text-[20px] font-semibold tracking-[-0.015em] text-[var(--ink)]">Interpreter Pro</h2>
          </div>
          <ul className="mt-4 space-y-2.5">
            {PRO_BENEFITS.map((benefit) => (
              <li key={benefit} className="flex items-start gap-3 text-[15px] leading-snug text-[var(--ink)]">
                <span aria-hidden="true" className="mt-px flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--forest)]">
                  <Check className="h-3 w-3 text-white" strokeWidth={3} />
                </span>
                {benefit}
              </li>
            ))}
          </ul>
        </div>
        <div className="flex flex-col gap-2 lg:max-w-[300px] lg:items-stretch">
          <Link href="/upgrade" className={PRIMARY}>
            {link}
          </Link>
          <p className="text-[13px] leading-snug text-[var(--sage)] [text-wrap:balance] lg:text-center">{line}</p>
        </div>
      </div>
      <p className="mt-5 border-t border-[#EADFBF] pt-4 text-[13px] text-[var(--sage)]">{AGENCY_FREE}</p>
    </section>
  );
}
