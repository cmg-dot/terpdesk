"use client";

import { useRef, useState } from "react";
import { verifyClaim } from "@/app/actions/verifyClaim";
import { PasswordInput } from "@/components/ui/PasswordInput";
import { PasswordRequirements } from "@/components/ui/PasswordRequirements";
import { passwordSchema } from "@/lib/validation/password";

const INPUT =
  "w-full rounded-full bg-neutral-100 px-4 py-2.5 text-sm outline-none transition-colors focus:bg-neutral-200 focus:ring-2 focus:ring-[rgb(var(--forest-rgb)/0.2)]";
const LABEL = "block text-xs lg:text-sm text-[var(--sage)]";

/**
 * The password and confirm button for the emailed link. Pressing the button is what submits the claim (a POST / Server Action), never
 * opening the page. The form refuses a second submit while the first is in flight, so a double click cannot race itself into a "not
 * valid" page. The server checks the password again.
 */
export const ConfirmClaimForm = ({ token }: { token: string }) => {
  const [submitting, setSubmitting] = useState(false);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const submittedRef = useRef(false);

  return (
    <form
      action={verifyClaim}
      noValidate
      className="space-y-4"
      onSubmit={(e) => {
        if (submittedRef.current) {
          e.preventDefault();
          return;
        }
        const rule = passwordSchema.safeParse(password);
        const wrong = !rule.success ? rule.error.issues[0]?.message ?? "Choose a different password." : password !== confirmPassword ? "The passwords do not match." : null;
        setProblem(wrong);
        if (wrong) {
          e.preventDefault();
          return;
        }
        submittedRef.current = true;
        setSubmitting(true);
      }}
    >
      <input type="hidden" name="token" value={token} />
      <div className="space-y-1">
        <label htmlFor="claim-password" className={LABEL}>New password</label>
        <PasswordInput id="claim-password" name="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} className={INPUT} />
        <PasswordRequirements password={password} />
      </div>
      <div className="space-y-1">
        <label htmlFor="claim-confirm" className={LABEL}>Confirm password</label>
        <PasswordInput id="claim-confirm" name="confirmPassword" autoComplete="new-password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} className={INPUT} />
      </div>
      {problem && <p role="alert" className="rounded-xl bg-red-50 px-4 py-2.5 text-xs text-red-700">{problem}</p>}
      <button
        type="submit"
        aria-disabled={submitting}
        className="min-h-11 rounded-full bg-[var(--forest)] px-6 py-2.5 text-sm font-medium text-white transition-opacity hover:opacity-90 aria-disabled:opacity-60"
      >
        {submitting ? "Connecting..." : "Set password and connect my profile"}
      </button>
    </form>
  );
};
