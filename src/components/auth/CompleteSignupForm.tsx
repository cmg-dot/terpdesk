"use client";

import { Lock, Mail, Phone, UserRound } from "lucide-react";
import { FIELD, FIELD_ERROR, FIELD_LABEL as LABEL, FIELD_READONLY, FieldIcon } from "@/components/auth/authField";
import { SUBMIT, SubmitLabel } from "@/components/auth/SubmitLabel";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { completeInterpreterSignup } from "@/app/actions/signup";
import { PasswordInput } from "@/components/ui/PasswordInput";
import { PasswordRequirements } from "@/components/ui/PasswordRequirements";
import { completeSignupSchema } from "@/lib/validation/signup";
import type { CompleteSignupInput } from "@/lib/validation/signup";

const LEGAL = "underline underline-offset-2 hover:text-[var(--forest)]";

const FIELDS = ["name", "phone", "password", "confirmPassword", "acceptTerms"] as const;

/** Step two of sign-up, behind the emailed link: choose the password, agree to the Terms, and the account is created. */
export function CompleteSignupForm({ token, email, name, phone }: { token: string; email: string; name: string; phone: string }) {
  const router = useRouter();
  const [formError, setFormError] = useState<string | null>(null);
  // Held disabled after success, while the sign-in page loads, so a second press cannot spend a spent link.
  const [redirecting, setRedirecting] = useState(false);
  const {
    register,
    handleSubmit,
    setError,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<CompleteSignupInput>({
    resolver: zodResolver(completeSignupSchema),
    defaultValues: { token, name, phone, password: "", confirmPassword: "", acceptTerms: false },
  });
  const password = watch("password");
  const problem = (field: keyof CompleteSignupInput) =>
    errors[field] && <p id={`confirm-${field}-error`} className={FIELD_ERROR}>{errors[field]?.message}</p>;
  const described = (field: keyof CompleteSignupInput) => ({
    id: `confirm-${field}`,
    "aria-invalid": Boolean(errors[field]),
    "aria-describedby": errors[field] ? `confirm-${field}-error` : undefined,
  });

  const onSubmit = async (data: CompleteSignupInput) => {
    setFormError(null);
    try {
      const result = await completeInterpreterSignup(data);
      if (result.success) {
        setRedirecting(true);
        router.push("/login/interpreter?registered=true");
        return;
      }
      for (const field of FIELDS) {
        const message = result.fieldErrors?.[field];
        if (message) setError(field, { message });
      }
      setFormError(result.error);
    } catch {
      setFormError("Something went wrong. Please try again.");
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
      <input type="hidden" {...register("token")} />
      <div className="space-y-1.5">
        <label htmlFor="confirm-email" className={LABEL}>Email</label>
        <div className="group relative">
          <FieldIcon icon={Mail} />
          <input id="confirm-email" type="email" value={email} readOnly autoComplete="username" className={`${FIELD} ${FIELD_READONLY}`} />
        </div>
      </div>
      <div className="space-y-1.5">
        <label htmlFor="confirm-name" className={LABEL}>Full name</label>
        <div className="group relative">
          <FieldIcon icon={UserRound} />
          <input type="text" autoComplete="name" disabled={isSubmitting} className={FIELD} {...described("name")} {...register("name")} />
        </div>
        {problem("name")}
      </div>
      <div className="space-y-1.5">
        <label htmlFor="confirm-phone" className={LABEL}>Phone number</label>
        <div className="group relative">
          <FieldIcon icon={Phone} />
          <input type="tel" autoComplete="tel" disabled={isSubmitting} className={FIELD} {...described("phone")} {...register("phone")} />
        </div>
        {problem("phone")}
      </div>
      <div className="space-y-1.5">
        <label htmlFor="confirm-password" className={LABEL}>Password</label>
        <div className="group relative">
          <FieldIcon icon={Lock} />
          <PasswordInput autoComplete="new-password" disabled={isSubmitting} className={FIELD} {...described("password")} {...register("password")} />
        </div>
        <PasswordRequirements password={password ?? ""} />
        {problem("password")}
      </div>
      <div className="space-y-1.5">
        <label htmlFor="confirm-confirmPassword" className={LABEL}>Confirm password</label>
        <div className="group relative">
          <FieldIcon icon={Lock} />
          <PasswordInput autoComplete="new-password" disabled={isSubmitting} className={FIELD} {...described("confirmPassword")} {...register("confirmPassword")} />
        </div>
        {problem("confirmPassword")}
      </div>
      <div className="space-y-1.5">
        <div className="flex items-start gap-3">
          <input type="checkbox" disabled={isSubmitting} className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--forest)]" {...described("acceptTerms")} {...register("acceptTerms")} />
          <label htmlFor="confirm-acceptTerms" className="text-xs lg:text-sm leading-relaxed text-[var(--ink)]">
            I agree to the{" "}
            <Link href="/terms" target="_blank" rel="noopener noreferrer" className={LEGAL}>Terms &amp; Conditions</Link>{" "}
            and{" "}
            <Link href="/privacy" target="_blank" rel="noopener noreferrer" className={LEGAL}>Privacy Policy</Link>.
          </label>
        </div>
        {problem("acceptTerms")}
      </div>

      {formError && (
        <div role="alert" className="rounded-xl bg-red-50 px-4 py-2.5 text-xs text-red-700">
          <p>{formError}</p>
          <p className="mt-1">
            <Link href="/login/interpreter" className={LEGAL}>Sign in</Link> or{" "}
            <Link href="/signup/interpreter" className={LEGAL}>sign up again</Link>.
          </p>
        </div>
      )}

      <button type="submit" disabled={isSubmitting || redirecting} className={`${SUBMIT} disabled:opacity-60`}>
        <SubmitLabel busy={isSubmitting || redirecting} idle="Create account" busyText="Creating account..." />
      </button>
    </form>
  );
}
