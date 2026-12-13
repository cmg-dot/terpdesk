"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { getMyConfidentiality } from "@/app/actions/confidentiality";
import type { ConfidentialityStatus } from "@/lib/confidentiality/rules";

/** The Home card while this period's confidentiality agreement is due or overdue (status only: offers and bookings are never blocked). */
export function ConfidentialityDueNotice({ status, periodLabel }: { status: ConfidentialityStatus | null; periodLabel: string }) {
  if (status !== "due" && status !== "overdue") return null;
  const overdue = status === "overdue";
  return (
    <div
      data-confidentiality-due={status}
      className={`mb-6 flex flex-col gap-3 rounded-2xl border px-4 py-4 sm:flex-row sm:items-center sm:justify-between ${overdue ? "border-red-200 bg-red-50 text-red-950" : "border-amber-200 bg-amber-50 text-amber-950"}`}
    >
      <div className="flex items-start gap-3">
        <ShieldCheck className={`mt-0.5 h-5 w-5 shrink-0 ${overdue ? "text-red-700" : "text-amber-700"}`} aria-hidden="true" />
        <div>
          <p className="font-semibold">{overdue ? "Confidentiality agreement overdue" : "Confidentiality agreement due"}</p>
          <p className="mt-0.5 text-sm opacity-90">Please review and sign the agreement for {periodLabel}. It takes a minute and never affects your offers.</p>
        </div>
      </div>
      <Link
        href="/confidentiality"
        className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-full bg-[var(--forest-bright)] px-5 text-sm font-semibold text-white hover:bg-[var(--forest-bright-hover)]"
      >
        Review and sign
      </Link>
    </div>
  );
}

/** Loads the signed-in interpreter's status for Home; shows nothing while loading, on error, or when nothing is due. */
export function ConfidentialityDueCard() {
  const [state, setState] = useState<{ status: ConfidentialityStatus | null; periodLabel: string }>({ status: null, periodLabel: "" });
  useEffect(() => {
    let live = true;
    getMyConfidentiality()
      .then((mine) => live && setState({ status: mine.status, periodLabel: mine.periodLabel }))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  return <ConfidentialityDueNotice status={state.status} periodLabel={state.periodLabel} />;
}
