"use client";

import { Lock } from "lucide-react";
import { FIELD, FIELD_ERROR, FIELD_LABEL as LABEL, FieldIcon } from "@/components/auth/authField";
import { SUBMIT, SubmitLabel } from "@/components/auth/SubmitLabel";
import { useRef, useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import { completePasswordReset } from "@/app/actions/passwordReset";
import { PasswordInput } from "@/components/ui/PasswordInput";
import { PasswordRequirements } from "@/components/ui/PasswordRequirements";
import { loginPathForRole } from "@/lib/auth/routes";
import type { AppRole } from "@/lib/auth/routes";
import { PASSWORD_RULES } from "@/lib/validation/password";


/**
 * Step two: the new password, from the emailed link. Submitting is what uses the link up (a Server Action), never opening the page.
 * A second submit is refused while the first is in flight, so a double click cannot race itself into "not valid".
 */
export function ResetPasswordForm({ token }: { token: string }) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [linkDead, setLinkDead] = useState(false);
  const [donePortal, setDonePortal] = useState<AppRole | null>(null);
  const [pending, setPending] = useState(false);
  const inFlight = useRef(false);

  const policyMet = PASSWORD_RULES.every((rule) => rule.test(password));
  const matches = password === confirm;

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (inFlight.current || !policyMet || !matches) return;
    inFlight.current = true;
    setError(null);
    setPending(true);
    try {
      const result = await completePasswordReset({ token, password });
      if (result.success) {
        setPassword("");
        setConfirm("");
        setDonePortal(result.portal);
      } else {
        setError(result.error);
        setLinkDead(Boolean(result.problem));
      }
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  };

  if (donePortal) {
    return (
      <div className="space-y-4">
        <p role="status" className="rounded-xl bg-green-50 px-4 py-3 text-sm text-green-800">
          Your password has been changed, and every device that was signed in has been signed out. Sign in with your new password.
        </p>
        <Link href={loginPathForRole(donePortal)} className={SUBMIT}>
          <SubmitLabel busy={false} idle="Go to sign in" />
        </Link>
      </div>
    );
  }

  if (linkDead) {
    return (
      <div className="space-y-4">
        <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </p>
        <Link href="/reset-password" className={SUBMIT}>
          <SubmitLabel busy={false} idle="Request a new link" />
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <div className="space-y-1.5">
        <label htmlFor="new-password" className={LABEL}>
          New password
        </label>
        <div className="group relative">
          <FieldIcon icon={Lock} />
          <PasswordInput id="new-password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} disabled={pending} className={FIELD} />
        </div>
        <PasswordRequirements password={password} />
      </div>
      <div className="space-y-1.5">
        <label htmlFor="confirm-password" className={LABEL}>
          Confirm new password
        </label>
        <div className="group relative">
          <FieldIcon icon={Lock} />
          <PasswordInput id="confirm-password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} disabled={pending} className={FIELD} />
        </div>
        {confirm && !matches && <p className={FIELD_ERROR}>The passwords do not match.</p>}
      </div>
      {error && (
        <p role="alert" className="rounded-xl bg-red-50 px-4 py-2.5 text-xs text-red-700">
          {error}
        </p>
      )}
      <button type="submit" disabled={pending || !policyMet || !matches} className={`${SUBMIT} disabled:opacity-60`}>
        <SubmitLabel busy={pending} idle="Set new password" busyText="Saving…" />
      </button>
    </form>
  );
}
