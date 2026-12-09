"use client";

import type { ReactNode } from "react";
import { useSignoffCapture } from "@/components/myWork/useSignoffCapture";
import type { SignoffCapture } from "@/components/myWork/useSignoffCapture";
import { Sheet, SheetPanel } from "@/components/ui/Sheet";
import { SignaturePad } from "@/components/ui/SignaturePad";
import { personalJobWhen } from "@/lib/personalJobs";
import type { PersonalJobView } from "@/lib/personalJobs";
import { STAFF_LABEL } from "@/lib/signoffs/copy";
import { missingForSignoff, stillNeededText } from "@/lib/signoffs/missing";
import type { SignoffMeta } from "@/lib/signoffs/rules";

interface Props {
  job: PersonalJobView;
  onClose: () => void;
  onSigned: (signoff: SignoffMeta) => void;
  /** Where focus goes on close (the card's new Signed off badge after a save). */
  returnFocus?: () => HTMLElement | null;
}

const INPUT = "w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-[15px] focus:outline-none focus:ring-2 focus:ring-[var(--forest)]";
const SECTION = "space-y-3 rounded-2xl border border-[var(--banner-edge)] p-4";
const BUTTON = "min-h-11 rounded-full px-6 text-[15px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50";

/**
 * What the signer sees and does: when the job was, its hours and its setting (never the private label, the payer or a rate); their printed
 * name, the staff box and their signature; then the interpreter signs. Both pads stay on one scrolling screen, so going back never loses a
 * drawing. The footer stays in view and says what Save still needs.
 */
function frame(job: PersonalJobView, c: SignoffCapture, onClose: () => void): { title: string; description: ReactNode; footer: ReactNode; children: ReactNode } {
  const needed = stillNeededText(missingForSignoff(c));
  return {
    title: "On-site sign-off",
    description: (
      <>
        <span className="block text-[14px] text-[var(--ink)]">{personalJobWhen(job)}</span>
        <span className="block">Hours worked: {(job.workedMinutes / 60).toFixed(2)}{job.breakMinutes > 0 ? `, after a ${job.breakMinutes} min break` : ""}{job.setting ? `. Setting: ${job.setting}` : ""}</span>
      </>
    ),
    footer: (
      <div className="space-y-2">
        {c.message && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-[13px] text-red-800">{c.message}</p>}
        <p id="signoff-missing" aria-live="polite" className="min-h-[1.25rem] text-[13px] text-[var(--sage)]">{needed}</p>
        <div className="flex gap-3">
          <button type="button" onClick={() => void c.save()} disabled={!c.ready || c.saving} aria-describedby={needed ? "signoff-missing" : undefined} className={`${BUTTON} flex-1 bg-[var(--forest)] text-white hover:opacity-90`}>
            {c.saving ? "Saving..." : "Save sign-off"}
          </button>
          <button type="button" onClick={onClose} disabled={c.saving} className={`${BUTTON} border border-[var(--banner-edge)] text-[var(--ink)] hover:bg-[var(--surface)]`}>Cancel</button>
        </div>
      </div>
    ),
    children: (
      <div className="space-y-4">
        <section aria-labelledby="signoff-step-signer" className={SECTION}>
          <h3 id="signoff-step-signer" className="text-[16px] font-semibold text-[var(--ink)]">1. Organization staff</h3>
          <p className="text-[13px] text-[var(--sage)]">Please confirm the hours above. Hand the device back when you have signed.</p>
          <label htmlFor="signoff-signer-name" className="block text-[13px] font-medium text-gray-700">Printed name</label>
          <input id="signoff-signer-name" autoComplete="off" placeholder="Jordan Lee" maxLength={100} value={c.signerName} onChange={(e) => c.setSignerName(e.target.value)} aria-invalid={Boolean(c.errors.signerName)} className={INPUT} />
          {c.errors.signerName && <p className="text-[13px] text-red-700">{c.errors.signerName}</p>}
          <label htmlFor="signoff-staff" className="flex min-h-11 cursor-pointer items-start gap-3 text-[14px] text-[var(--ink)]">
            <input id="signoff-staff" type="checkbox" checked={c.staffConfirmed} onChange={(e) => c.setStaffConfirmed(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--forest)]" />
            <span>{STAFF_LABEL}</span>
          </label>
          {c.errors.staffConfirmed && <p className="text-[13px] text-red-700">{c.errors.staffConfirmed}</p>}
          <SignaturePad onChange={c.setSignerSignature} height={220} disabled={c.saving} label="Signer's signature" />
          {c.errors.signerSignature && <p className="text-[13px] text-red-700">{c.errors.signerSignature}</p>}
        </section>
        <section aria-labelledby="signoff-step-interpreter" className={SECTION}>
          <h3 id="signoff-step-interpreter" className="text-[16px] font-semibold text-[var(--ink)]">2. Interpreter</h3>
          <SignaturePad onChange={c.setInterpreterSignature} height={180} disabled={c.saving} label="Interpreter's signature" />
          {c.errors.interpreterSignature && <p className="text-[13px] text-red-700">{c.errors.interpreterSignature}</p>}
          <label htmlFor="signoff-interpreter-name" className="block text-[13px] font-medium text-gray-700">Your printed name (optional)</label>
          <input id="signoff-interpreter-name" autoComplete="name" placeholder="Alex Rivera" maxLength={100} value={c.interpreterName} onChange={(e) => c.setInterpreterName(e.target.value)} className={INPUT} />
        </section>
      </div>
    ),
  };
}

/** The sheet's panel on its own (no motion, no portal): what the sheet draws, for a place that frames it itself, and for tests. */
export function SignoffSheetBody({ job, onClose, onSigned }: Props) {
  const c = useSignoffCapture(job, onSigned);
  return <SheetPanel open onClose={onClose} closeDisabled={c.saving} size="lg" {...frame(job, c, onClose)} />;
}

/**
 * Taking an on-site sign-off in the shared sheet: full screen on a phone, a drawer on a wider screen, drawn into the page body (a moving job
 * card cannot confine it). Escape or a tap outside closes it only while nothing has been typed, ticked or drawn; Cancel always does.
 */
export function SignoffSheet({ job, onClose, onSigned, returnFocus }: Props) {
  const c = useSignoffCapture(job, onSigned);
  return <Sheet open onClose={onClose} canDismiss={() => c.untouched && !c.saving} closeDisabled={c.saving} returnFocus={returnFocus} size="lg" {...frame(job, c, onClose)} />;
}
