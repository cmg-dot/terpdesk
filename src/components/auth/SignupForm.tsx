"use client";

import { useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { requestInterpreterSignup } from "@/app/actions/signup";
import { AgreementNotice } from "@/components/legal/LegalLinks";
import { signupRequestSchema } from "@/lib/validation/signup";
import type { SignupRequestInput } from "@/lib/validation/signup";

const INPUT =
  "w-full rounded-full bg-neutral-100 px-4 py-2.5 text-sm outline-none transition-colors focus:bg-neutral-200 focus:ring-2 focus:ring-[rgb(var(--forest-rgb)/0.2)] disabled:opacity-60";
const LABEL = "block text-xs lg:text-sm text-[var(--sage)]";
const BUTTON =
  "inline-flex w-full items-center justify-center rounded-full bg-[var(--forest)] px-6 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[var(--forest-hover)] focus:outline-none focus:ring-2 focus:ring-[rgb(var(--forest-rgb)/0.5)] focus:ring-offset-2 disabled:opacity-50";

const FIELDS = [
  { name: "name", label: "Full name", type: "text", autoComplete: "name" },
  { name: "email", label: "Email", type: "email", autoComplete: "email" },
  { name: "phone", label: "Phone number", type: "tel", autoComplete: "tel" },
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
        <div key={field.name} className="space-y-1">
          <label htmlFor={`signup-${field.name}`} className={LABEL}>
            {field.label}
          </label>
          <input
            id={`signup-${field.name}`}
            type={field.type}
            autoComplete={field.autoComplete}
            disabled={isSubmitting}
            aria-invalid={Boolean(errors[field.name])}
            aria-describedby={errors[field.name] ? `signup-${field.name}-error` : undefined}
            className={INPUT}
            {...register(field.name)}
          />
          {errors[field.name] && <p id={`signup-${field.name}-error`} className="text-xs text-red-700">{errors[field.name]?.message}</p>}
        </div>
      ))}
      {/* Never seen or reached by a person; a script that fills every field gives itself away. */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
        <label htmlFor="signup-website">Leave this empty</label>
        <input id="signup-website" type="text" tabIndex={-1} autoComplete="off" {...register("website")} />
      </div>

      {formError && <p role="alert" className="rounded-xl bg-red-50 px-4 py-2.5 text-xs text-red-700">{formError}</p>}

      <button type="submit" disabled={isSubmitting} className={BUTTON}>
        {isSubmitting ? "Sending..." : "Email me a sign-up link"}
      </button>
      <AgreementNotice />
    </form>
  );
}
