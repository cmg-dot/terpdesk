"use client";

import { useState } from "react";
import Link from "next/link";
import { Lock, Mail } from "lucide-react";
import { SUBMIT, SubmitLabel } from "@/components/auth/SubmitLabel";
import type { ReactNode } from "react";
import type { FieldErrors, UseFormRegister } from "react-hook-form";
import { PasswordInput } from "@/components/ui/PasswordInput";
import { AgreementNotice } from "@/components/legal/LegalLinks";
import { IdleNotice } from "@/components/auth/IdleNotice";
import { useMascotMood, useSetMascotMood } from "@/components/auth/LoginMascotContext";
import { HINT_MOODS } from "@/lib/mascotPoses";
import type { MascotMood } from "@/lib/mascotPoses";
import type { LoginFormValues } from "@/hooks/useLoginFlow";

interface LoginCredentialsStepProps {
  register: UseFormRegister<LoginFormValues>;
  errors: FieldErrors<LoginFormValues>;
  isSubmitting: boolean;
  justRegistered: boolean;
  verifySent: boolean;
  claimed: boolean;
  /** Arrived from a confirmed email change. */
  emailChanged?: boolean;
  /** Signed in: the button says welcome while the workspace opens. */
  welcomed: boolean;
  /** The form's error box, shown above the button. */
  error: ReactNode;
}

// `login-field` also paints Chrome's autofill in the field's own colour (globals.css).
const INPUT =
  "login-field h-11 w-full rounded-xl border border-[#DCE5DF] bg-[#F7F9F7] pl-10 pr-3.5 text-sm text-[var(--ink)] caret-[#0B3B32] outline-none transition-[border-color,box-shadow] duration-150 hover:border-[#C9D6CE] focus:border-[#0B3B32] focus:ring-2 focus:ring-[#10B981]/25 disabled:opacity-60";
const LABEL = "block text-xs font-medium text-[var(--ink)] lg:text-sm";
// The leading icon: muted at rest, forest while its field has focus.
const ICON = "pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7C8C86] transition-colors duration-150 group-focus-within:text-[#0B3B32]";

/**
 * The first sign-in step: email and password. Focusing a field tells the owl (it glances at the email, covers its eyes for the
 * password, and peeks with one eye while the password is shown); typing again after a refusal clears its speech bubble.
 */
/** After a confirmed email change (src/app/actions/emailChange.ts). */
export const EmailChangedNotice = () => (
  <p role="status" className="rounded-xl bg-green-50 px-4 py-2.5 text-xs text-green-800">
    Your sign-in email was changed. Sign in with your new address.
  </p>
);

export const LoginCredentialsStep = ({ register, errors, isSubmitting, justRegistered, verifySent, claimed, emailChanged = false, welcomed, error }: LoginCredentialsStepProps) => {
  const setMood = useSetMascotMood();
  const mood = useMascotMood();
  const email = register("email");
  const password = register("password");
  // Focus and blur move the owl only while it has nothing to say; editing a field always clears its speech bubble.
  const follow = (next: MascotMood) => {
    if (!HINT_MOODS.has(mood)) setMood(next);
  };
  // While the password is shown, the owl peeks at the field with one eye instead of covering both.
  const [revealed, setRevealed] = useState(false);
  const passwordMood: MascotMood = revealed ? "passwordPeek" : "password";

  return (
    <div className="space-y-4">
      <IdleNotice />
      {claimed && (
        <p role="status" className="rounded-xl bg-green-50 px-4 py-2.5 text-xs text-green-800">
          Password set. Please sign in.
        </p>
      )}
      {emailChanged && <EmailChangedNotice />}
      {justRegistered && (
        <p role="status" className="rounded-xl bg-green-50 px-4 py-2.5 text-xs text-green-800">
          Account created successfully. Please log in.
          {verifySent && " We emailed you a link to verify your address and connect your existing interpreter profile. Until you verify, you will not see your agencies' offers."}
        </p>
      )}
      <div className="space-y-1.5">
        <label htmlFor="email" className={LABEL}>
          Email
        </label>
        <div className="group relative">
          <Mail aria-hidden="true" className={ICON} strokeWidth={2} />
          <input
          id="email"
          type="email"
          autoComplete="email"
          disabled={isSubmitting}
          {...email}
          onFocus={() => follow("email")}
          onBlur={(e) => {
            follow("idle");
            return email.onBlur(e);
          }}
          onChange={(e) => {
            setMood("email");
            return email.onChange(e);
          }}
          className={INPUT}
          />
        </div>
        {errors.email && <p className="text-xs text-red-600">{errors.email.message}</p>}
      </div>

      {/* "Forgot password?" sits on the label's row but after the field in the markup, so Tab goes email, password, link, Sign in. */}
      <div className="grid grid-cols-[1fr_auto] items-baseline gap-y-1.5">
        <label htmlFor="password" className={`${LABEL} col-start-1 row-start-1`}>
          Password
        </label>
      {/* The field (input and its show/hide button) counts as one: moving between the two keeps the owl's eyes covered. */}
      <div
        className="group relative col-span-2 row-start-2"
        onFocus={() => follow(passwordMood)}
        onBlur={(e) => {
          if (!(e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget))) follow("idle");
        }}
      >
        <Lock aria-hidden="true" className={`${ICON} z-10`} strokeWidth={2} />
        <PasswordInput
          id="password"
          autoComplete="current-password"
          disabled={isSubmitting}
          {...password}
          onChange={(e) => {
            setMood(passwordMood);
            return password.onChange(e);
          }}
          onVisibilityChange={(visible) => {
            setRevealed(visible);
            follow(visible ? "passwordPeek" : "password");
          }}
          className={INPUT}
        />
      </div>
        <Link
          href="/reset-password"
          className="col-start-2 row-start-1 -mx-1 rounded px-1 text-xs font-medium text-[#0B3B32] underline decoration-[#0B3B32]/25 underline-offset-4 transition-colors hover:decoration-[#0B3B32] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#10B981]/40 lg:text-sm"
        >
          Forgot password?
        </Link>
        {errors.password && <p className="col-span-2 text-xs text-red-600">{errors.password.message}</p>}
      </div>

      {error}

      <div className="pt-1">
        <button type="submit" disabled={isSubmitting} className={`${SUBMIT} ${welcomed ? "disabled:opacity-100" : "disabled:opacity-60"}`}>
          <SubmitLabel welcomed={welcomed} busy={isSubmitting} idle="Sign in" />
        </button>
        <AgreementNotice className="mt-3 text-center [text-wrap:balance] [&_a]:whitespace-nowrap" />
      </div>
    </div>
  );
};
