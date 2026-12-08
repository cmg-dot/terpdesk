"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { captureJobSignoff } from "@/app/actions/jobSignoff";
import { SignaturePad } from "@/components/ui/SignaturePad";
import { personalJobWhen } from "@/lib/personalJobs";
import type { PersonalJobView } from "@/lib/personalJobs";
import { STAFF_LABEL } from "@/lib/signoffs/copy";
import { readyToSave } from "@/lib/signoffs/rules";
import type { SignoffMeta } from "@/lib/signoffs/rules";
import { submitSafely } from "@/lib/submitSafely";

interface Props {
  job: PersonalJobView;
  onClose: () => void;
  onSigned: (signoff: SignoffMeta) => void;
}

const INPUT = "w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-[15px] focus:outline-none focus:ring-2 focus:ring-[var(--forest)]";
const SECTION = "space-y-3 rounded-2xl border border-[var(--banner-edge)] p-4";

/**
 * Taking an on-site sign-off: full screen on a phone, a dialog on a wider screen. The signer sees only when the job was, its hours and its
 * setting (never the private label, the payer or a rate), prints their name, confirms they are the organization's staff and signs; then the
 * interpreter signs. Both pads stay on one scrolling screen, so going back never loses a drawing, and a failed save keeps both.
 */
export function SignoffSheetBody({ job, onClose, onSigned }: Props) {
  const [signerName, setSignerName] = useState("");
  const [staffConfirmed, setStaffConfirmed] = useState(false);
  const [signerSignature, setSignerSignature] = useState<string | null>(null);
  const [interpreterName, setInterpreterName] = useState("");
  const [interpreterSignature, setInterpreterSignature] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const untouched = !signerSignature && !interpreterSignature && signerName === "";

  useEffect(() => heading.current?.focus(), []);
  useEffect(() => {
    // Escape closes only while nothing has been drawn or typed, so a stray key cannot throw a signature away.
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && untouched && !saving) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [untouched, saving, onClose]);

  const ready = readyToSave({ signerName, staffConfirmed, signerSignature, interpreterSignature });
  const save = async () => {
    setSaving(true);
    setMessage(null);
    setErrors({});
    try {
      const result = await submitSafely(
        () =>
          captureJobSignoff({
            jobId: job.id, signerName, staffConfirmed, signerSignature, interpreterName, interpreterSignature,
            // What this screen showed: the server refuses if the job changed since (another device).
            shownHours: { startsAt: job.startsAt, endsAt: job.endsAt, breakMinutes: job.breakMinutes, timeZone: job.timeZone, setting: job.setting },
          }),
        "We could not save the sign-off. Check your connection and try again.",
      );
      if (result.success) onSigned(result.signoff);
      else {
        setErrors(("fieldErrors" in result && result.fieldErrors) || {});
        setMessage(result.error);
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex bg-white sm:items-center sm:justify-center sm:bg-black/40 sm:p-4">
      <div role="dialog" aria-modal="true" aria-labelledby="signoff-title" className="h-full w-full overflow-y-auto bg-white p-4 [scrollbar-gutter:stable] sm:h-auto sm:max-h-[92vh] sm:max-w-2xl sm:rounded-2xl sm:p-6">
        <h2 id="signoff-title" ref={heading} tabIndex={-1} className="text-[20px] font-semibold text-[var(--ink)] outline-none">On-site sign-off</h2>
        <p className="mt-1 text-[14px] text-[var(--ink)]">{personalJobWhen(job)}</p>
        <p className="text-[14px] text-[var(--sage)]">Hours worked: {(job.workedMinutes / 60).toFixed(2)}{job.breakMinutes > 0 ? `, after a ${job.breakMinutes} min break` : ""}{job.setting ? `. Setting: ${job.setting}` : ""}</p>

        <section aria-labelledby="signoff-step-signer" className={`mt-4 ${SECTION}`}>
          <h3 id="signoff-step-signer" className="text-[16px] font-semibold text-[var(--ink)]">1. Organization staff</h3>
          <p className="text-[13px] text-[var(--sage)]">Please confirm the hours above. Hand the device back when you have signed.</p>
          <label htmlFor="signoff-signer-name" className="block text-[13px] font-medium text-gray-700">Printed name</label>
          <input id="signoff-signer-name" autoComplete="off" maxLength={100} value={signerName} onChange={(e) => setSignerName(e.target.value)} aria-invalid={Boolean(errors.signerName)} className={INPUT} />
          {errors.signerName && <p className="text-[13px] text-red-700">{errors.signerName}</p>}
          <label htmlFor="signoff-staff" className="flex min-h-11 cursor-pointer items-start gap-3 text-[14px] text-[var(--ink)]">
            <input id="signoff-staff" type="checkbox" checked={staffConfirmed} onChange={(e) => setStaffConfirmed(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--forest)]" />
            <span>{STAFF_LABEL}</span>
          </label>
          {errors.staffConfirmed && <p className="text-[13px] text-red-700">{errors.staffConfirmed}</p>}
          <SignaturePad onChange={setSignerSignature} height={220} disabled={saving} label="Signer's signature" />
          {errors.signerSignature && <p className="text-[13px] text-red-700">{errors.signerSignature}</p>}
        </section>

        <section aria-labelledby="signoff-step-interpreter" className={`mt-4 ${SECTION}`}>
          <h3 id="signoff-step-interpreter" className="text-[16px] font-semibold text-[var(--ink)]">2. Interpreter</h3>
          <SignaturePad onChange={setInterpreterSignature} height={180} disabled={saving} label="Interpreter's signature" />
          {errors.interpreterSignature && <p className="text-[13px] text-red-700">{errors.interpreterSignature}</p>}
          <label htmlFor="signoff-interpreter-name" className="block text-[13px] font-medium text-gray-700">Your printed name (optional)</label>
          <input id="signoff-interpreter-name" autoComplete="name" maxLength={100} value={interpreterName} onChange={(e) => setInterpreterName(e.target.value)} className={INPUT} />
        </section>

        {message && <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-[13px] text-red-800">{message}</p>}
        <div className="mt-4 flex flex-wrap gap-3 pb-4 sm:pb-0">
          <button type="button" onClick={() => void save()} disabled={!ready || saving} className="min-h-11 flex-1 rounded-full bg-[var(--forest)] px-6 text-[15px] font-medium text-white hover:opacity-90 disabled:opacity-50">{saving ? "Saving..." : "Save sign-off"}</button>
          <button type="button" onClick={onClose} disabled={saving} className="min-h-11 rounded-full border border-[var(--banner-edge)] px-6 text-[15px] font-medium text-[var(--ink)] hover:bg-[var(--surface)]">Cancel</button>
        </div>
      </div>
    </div>
  );
}

/**
 * The sheet, drawn straight into the page body. A job card moves (a CSS transform), and anything `position: fixed` inside a transformed
 * element is fixed to that element instead of the screen, so the sheet would shrink into the card. It opens on a tap, after hydration, so the
 * one frame without a host is never seen.
 */
export function SignoffSheet(props: Props) {
  const [host, setHost] = useState<HTMLElement | null>(null);
  useEffect(() => setHost(document.body), []);
  return host ? createPortal(<SignoffSheetBody {...props} />, host) : null;
}
