"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check } from "lucide-react";
import { PayerSheet } from "@/components/invoices/PayerSheet";
import { pageHeading } from "@/hooks/useModalLock";
import type { InvoicingSetup } from "@/lib/invoicing/setup";

const ACTION = "inline-flex min-h-11 shrink-0 items-center rounded-full bg-[var(--forest)] px-5 text-[14px] font-medium text-white hover:opacity-90 sm:min-h-10";

/** The two first-time steps, until both are done. The payer step opens the payer sheet in place; the business step goes to its tab. */
export function InvoicesSetupChecklist({ setup }: { setup: InvoicingSetup }) {
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  // Once a payer is saved this step (and maybe the whole checklist) goes away with the refresh, so focus moves to the page heading.
  const saved = useRef(false);
  return (
    <section aria-labelledby="setup-title" data-setup-checklist="" className="rounded-2xl border border-[var(--banner-edge)] bg-white p-4 sm:p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="setup-title" className="text-[18px] font-semibold text-[var(--ink)]">Set up invoicing</h2>
        <p className="text-[13px] font-medium text-[var(--sage)]">{setup.doneCount} of {setup.steps.length} done</p>
      </div>
      <ol className="mt-4 space-y-3" role="list">
        {setup.steps.map((step, i) => (
          <li key={step.id} data-step={step.id} data-done={step.done ? "true" : "false"} className="flex flex-col gap-3 rounded-xl border border-[var(--banner-edge)] p-3 sm:flex-row sm:items-center sm:justify-between sm:p-4">
            <div className="flex min-w-0 items-start gap-3">
              <span aria-hidden="true" className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[13px] font-semibold ${step.done ? "bg-[var(--forest)] text-white" : "bg-[var(--tint)] text-[var(--tint-ink)]"}`}>
                {step.done ? <Check className="h-4 w-4" /> : i + 1}
              </span>
              <div className="min-w-0">
                <p className={`text-[15px] font-semibold ${step.done ? "text-[var(--sage)] line-through decoration-1" : "text-[var(--ink)]"}`}>
                  {step.title}
                  {step.done && <span className="sr-only"> (done)</span>}
                </p>
                <p className="text-[13px] text-[var(--sage)]">{step.hint}</p>
              </div>
            </div>
            {!step.done && step.id === "business" && <Link href="/my-work/invoices/business" className={ACTION}>Add business details</Link>}
            {!step.done && step.id === "payer" && <button type="button" onClick={() => setAdding(true)} className={ACTION}>Add a payer</button>}
          </li>
        ))}
      </ol>
      <PayerSheet
        open={adding}
        editing={null}
        onClose={() => setAdding(false)}
        returnFocus={() => (saved.current ? pageHeading() : null)}
        onSaved={() => {
          saved.current = true;
          setAdding(false);
          router.refresh();
        }}
      />
    </section>
  );
}
