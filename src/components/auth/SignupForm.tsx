"use client";

import { Mail, Phone, UserRound } from "lucide-react";
import { FIELD, FIELD_ERROR, FIELD_LABEL as LABEL, FieldIcon } from "@/components/auth/authField";
import { SUBMIT, SubmitLabel } from "@/components/auth/SubmitLabel";
import { useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { requestInterpreterSignup } from "@/app/actions/signup";
import { AgreementNotice } from "@/components/legal/LegalLinks";
import { signupRequestSchema } from "@/lib/validation/signup";
import type { SignupRequestInput } from "@/lib/validation/signup";


const FIELDS = [
  { name: "name", label: "Full name", type: "text", autoComplete: "name", icon: UserRound },
  { name: "email", label: "Email", type: "email", autoComplete: "email", icon: Mail },
  { name: "phone", label: "Phone number", type: "tel", autoComplete: "tel", icon: Phone },
] as const;

/** Step one of sign-up: name, email and phone. The password comes later, on the page the emailed link opens. */
export function SignupForm() {
  const [sent, setSent] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<SignupRequestInput>({ resolver: zodResolver(signupRequestSchema), defaultValues: { name: "", email: "", phone: "", website: "" } });

  const onSubmit = async (data: SignupRequestInput) => {
    setFormError(null);
    try {
      const result = await requestInterpreterSignup(data);
      if (result.success) {
        setSent(true);
        return;
      }
      for (const { name } of FIELDS) {
        const message = result.fieldErrors?.[name];
        if (message) setError(name, { message });
      }
      setFormError(result.error);
    } catch {
      setFormError("Something went wrong. Please try again.");
    }
  };

  if (sent) {
    return (
      <p role="status" data-signup-sent="" className="rounded-xl border border-[rgb(var(--mint-edge-rgb))] bg-[rgb(var(--mint-rgb))] px-4 py-3 text-sm leading-relaxed text-[var(--forest)]">
        Check your email. If we can send to that address, a link will arrive in a few minutes.
      </p>
    );
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
      {FIELDS.map((field) => (
        <div key={field.name} className="space-y-1.5">
          <label htmlFor={`signup-${field.name}`} className={LABEL}>
            {field.label}
          </label>
          <div className="group relative">
            <FieldIcon icon={field.icon} />
            <input
              id={`signup-${field.name}`}
              type={field.type}
              autoComplete={field.autoComplete}
              disabled={isSubmitting}
              aria-invalid={Boolean(errors[field.name])}
              aria-describedby={errors[field.name] ? `signup-${field.name}-error` : undefined}
              className={FIELD}
              {...register(field.name)}
            />
          </div>
          {errors[field.name] && <p id={`signup-${field.name}-error`} className={FIELD_ERROR}>{errors[field.name]?.message}</p>}
        </div>
      ))}
      {/* Never seen or reached by a person; a script that fills every field gives itself away. */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
        <label htmlFor="signup-website">Leave this empty</label>
        <input id="signup-website" type="text" tabIndex={-1} autoComplete="off" {...register("website")} />
      </div>

      {formError && <p role="alert" className="rounded-xl bg-red-50 px-4 py-2.5 text-xs text-red-700">{formError}</p>}

      <button type="submit" disabled={isSubmitting} className={`${SUBMIT} disabled:opacity-60`}>
        <SubmitLabel busy={isSubmitting} idle="Email me a sign-up link" busyText="Sending..." />
      </button>
      <AgreementNotice className="text-center [text-wrap:balance] [&_a]:whitespace-nowrap" />
    </form>
  );
}
