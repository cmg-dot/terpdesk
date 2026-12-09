"use client";

import { useState } from "react";
import { captureJobSignoff } from "@/app/actions/jobSignoff";
import type { PersonalJobView } from "@/lib/personalJobs";
import { readyToSave } from "@/lib/signoffs/rules";
import type { SignoffMeta } from "@/lib/signoffs/rules";
import { submitSafely } from "@/lib/submitSafely";

/**
 * What the sign-off sheet holds while it is open: the four inputs, the field errors and Save. A failed save keeps both drawings (only a
 * pad's Clear empties it). Kept beside the sheet in components/myWork, where sign-off code may live.
 */
export function useSignoffCapture(job: PersonalJobView, onSigned: (signoff: SignoffMeta) => void) {
  const [signerName, setSignerName] = useState("");
  const [staffConfirmed, setStaffConfirmed] = useState(false);
  const [signerSignature, setSignerSignature] = useState<string | null>(null);
  const [interpreterName, setInterpreterName] = useState("");
  const [interpreterSignature, setInterpreterSignature] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // Escape and a tap outside close the sheet only while nothing has been drawn, typed or ticked.
  const untouched = !signerSignature && !interpreterSignature && signerName === "" && interpreterName === "" && !staffConfirmed;
  const ready = readyToSave({ signerName, staffConfirmed, signerSignature, interpreterSignature });

  const save = async (): Promise<void> => {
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

  return {
    signerName, setSignerName, staffConfirmed, setStaffConfirmed, signerSignature, setSignerSignature,
    interpreterName, setInterpreterName, interpreterSignature, setInterpreterSignature,
    errors, message, saving, untouched, ready, save,
  };
}

export type SignoffCapture = ReturnType<typeof useSignoffCapture>;
