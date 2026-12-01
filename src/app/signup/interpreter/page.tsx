import type { Metadata } from "next";
import { LoginLink, LoginShell } from "@/components/auth/LoginShell";
import { SignupForm } from "@/components/auth/SignupForm";
import { canSendAccountEmail } from "@/lib/signup/emails";

export const metadata: Metadata = { title: "Create an interpreter account | terpDESK" };
// Whether this server can send mail is read when the page is asked for, not when it is built.
export const dynamic = "force-dynamic";

/** Public interpreter sign-up. Nothing is created until the emailed link is confirmed. A signed-in person is sent to their own home. */
export default function InterpreterSignupPage() {
  return (
    <LoginShell
      eyebrow="Interpreter workspace"
      title="Create your interpreter account"
      subtitle="Your jobs, calendar and records in one place. Connecting to an agency is optional, and you can do it later."
      brandCopy="Your jobs, calendar and prep materials, with every agency you work for, side by side."
    >
      {canSendAccountEmail() ? (
        <SignupForm />
      ) : (
        <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Sign-up is not available right now.
        </p>
      )}
      <p className="mt-6 text-xs lg:text-sm text-[var(--sage)]">
        Already have an account? <LoginLink href="/login/interpreter">Sign in</LoginLink>
      </p>
    </LoginShell>
  );
}
