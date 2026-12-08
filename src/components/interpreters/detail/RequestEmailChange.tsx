"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, inputClass } from "@/components/profile/formParts";
import { requestInterpreterEmailChange } from "@/app/actions/emailChange";
import type { EmailChangeStage } from "@/lib/emailChange";
import { submitSafely } from "@/lib/submitSafely";

interface Props {
  interpreterId: string;
  name: string;
  pending: { newEmail: string; stage: EmailChangeStage } | null;
}

const secondaryButton = "rounded-full border border-gray-200 bg-white px-5 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-60";
const primaryButton = "rounded-full bg-[var(--forest)] px-5 py-2.5 text-sm font-medium text-white hover:bg-[var(--forest-hover)] disabled:cursor-not-allowed disabled:opacity-60";

/**
 * Agency-only, for a registered interpreter: ask to move their sign-in to a new email. The change happens only after they approve it from
 * their current address and the new address confirms it, so the agency never controls their sign-in.
 */
export function RequestEmailChange({ interpreterId, name, pending }: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [waiting, setWaiting] = useState(pending);
  // The server's view wins whenever the page is read again.
  useEffect(() => {
    setWaiting(pending);
  }, [pending]);

  const openDialog = () => {
    setEmail("");
    setFieldError(null);
    setError(null);
    setNotice(null);
    setOpen(true);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFieldError(null);
    setError(null);
    try {
      const result = await submitSafely(() => requestInterpreterEmailChange({ interpreterId, newEmail: email }), "We could not send the request. Try again.");
      if (!result.success) {
        const onField = "fieldError" in result ? result.fieldError : undefined;
        setFieldError(onField ?? null);
        if (!onField) setError(result.error);
        return;
      }
      setWaiting({ newEmail: email.trim().toLowerCase(), stage: "approve" });
      setNotice(result.message);
      setOpen(false);
      router.refresh();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-1 pt-1">
      <button
        type="button"
        onClick={openDialog}
        className="text-[13px] font-medium text-[var(--forest)] underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--forest)]"
      >
        Request email change
      </button>
      {waiting && (
        <p role="status" className="text-[12px] text-amber-800">
          {waiting.stage === "approve" ? `Waiting for ${name} to approve the change to ${waiting.newEmail}.` : `Waiting for ${waiting.newEmail} to be confirmed.`}
        </p>
      )}
      {notice && <p role="status" className="text-[12px] font-medium text-green-800">{notice}</p>}

      <Dialog open={open} onOpenChange={(next) => !saving && setOpen(next)}>
        <DialogContent>
          <form onSubmit={submit} noValidate className="space-y-4">
            <DialogHeader>
              <DialogTitle>Request email change</DialogTitle>
              <DialogDescription>
                {name} signs in with their email. We will ask them to approve the change from their current address, then confirm the new one.
              </DialogDescription>
            </DialogHeader>
            <Field id="request-email" label="New email" error={fieldError ?? undefined}>
              <input
                id="request-email"
                type="email"
                autoComplete="off"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                aria-invalid={Boolean(fieldError)}
                aria-describedby={fieldError ? "request-email-error" : undefined}
                className={inputClass}
              />
            </Field>
            {error && <p role="alert" className="text-sm font-medium text-red-700">{error}</p>}
            <DialogFooter>
              <button type="button" onClick={() => setOpen(false)} disabled={saving} className={secondaryButton}>Cancel</button>
              <button type="submit" disabled={saving} className={primaryButton}>{saving ? "Sending…" : "Send request"}</button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
