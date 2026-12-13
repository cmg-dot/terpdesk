"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { getMyConfidentiality } from "@/app/actions/confidentiality";
import type { MyConfidentiality } from "@/app/actions/confidentiality";
import { AgreementSignForm } from "@/components/confidentiality/AgreementSignForm";

const formatSigned = (iso: string): string =>
  new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeStyle: "short", timeZone: "America/Los_Angeles" }).format(new Date(iso));

/** The six-monthly confidentiality agreement: a plain page (no modal) to read it in full and sign it, or the proof it is signed. */
export default function ConfidentialityPage() {
  const [mine, setMine] = useState<MyConfidentiality | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    getMyConfidentiality().then(setMine).catch(() => setFailed(true));
  }, []);

  return (
    <div className="mx-auto w-full max-w-[760px] p-4 pb-24 antialiased md:p-8">
      <Link href="/interpreter-home" className="mb-6 inline-flex min-h-[44px] items-center gap-2 text-[14px] font-medium text-[var(--sage)] hover:text-[var(--ink)]">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Back to home
      </Link>
      <h1 className="mb-2 text-[28px] font-semibold tracking-tight text-[var(--ink)]">Confidentiality agreement</h1>
      <p className="mb-6 text-[15px] text-[var(--sage)]">Your agency asks every interpreter to renew it on January 1 and July 1. Signing never affects your offers or bookings.</p>

      {failed ? (
        <p role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">We couldn&apos;t load the agreement. Please reload the page.</p>
      ) : !mine ? (
        <p className="text-sm text-[var(--sage)]">Loading…</p>
      ) : !mine.version ? (
        <p className="rounded-2xl border border-gray-200 bg-white p-5 text-[15px] text-gray-700">There is no agreement to sign right now.</p>
      ) : mine.status === "signed" ? (
        <div role="status" className="flex items-start gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-emerald-950" data-agreement-signed="">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" aria-hidden="true" />
          <p className="text-[15px]">
            You signed <span className="font-semibold">{mine.version.title}</span> for {mine.periodLabel}
            {mine.signedAt ? ` on ${formatSigned(mine.signedAt)}` : ""}. Thank you.
          </p>
        </div>
      ) : (
        <AgreementSignForm
          version={mine.version}
          periodLabel={mine.periodLabel}
          onSigned={(signedAt) => setMine((prev) => (prev ? { ...prev, status: "signed", signedAt } : prev))}
        />
      )}
    </div>
  );
}
