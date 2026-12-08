"use client";

import { useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, inputClass } from "@/components/profile/formParts";
import { requestInterpreterEmailChange } from "@/app/actions/emailChange";
import type { EmailChangeStage } from "@/lib/emailChange";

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
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [waiting, setWaiting] = useState(pending);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFieldError(null);
    setMessage(null);
    const result = await requestInterpreterEmailChange({ interpreterId, newEmail: email });
    setSaving(false);
    if (!result.success) {
      setFieldError(result.fieldError ?? null);
      if (!result.fieldError) setMessage(result.error);
      return;
    }
    setWaiting({ newEmail: email.trim().toLowerCase(), stage: "approve" });
    setMessage(result.message);
    setOpen(false);
  };

  return (
    <div className="space-y-1 pt-1">
      <button
        type="button"
        onClick={() => {
          setEmail("");
          setFieldError(null);
          setOpen(true);
        }}
        className="text-[13px] font-medium text-[var(--forest)] underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--forest)]"
      >
        Request email change
      </button>
      {waiting && (
        <p role="status" className="text-[12px] text-amber-800">
          {waiting.stage === "approve" ? `Waiting for ${name} to approve the change to ${waiting.newEmail}.` : `Waiting for ${waiting.newEmail} to be confirmed.`}
        </p>
      )}
      {message && !open && <p role="status" className="text-[12px] text-gray-600">{message}</p>}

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
            {message && <p role="alert" className="text-sm font-medium text-red-700">{message}</p>}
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
