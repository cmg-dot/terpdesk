import type { Metadata } from "next";
import { CompleteSignupForm } from "@/components/auth/CompleteSignupForm";
import { LoginLink, LoginShell } from "@/components/auth/LoginShell";
import { readPendingSignup } from "@/lib/signup/complete";

// no-referrer: the link token in this page's address must never leave in a Referer header.
export const metadata: Metadata = { title: "Confirm your email | terpDESK", robots: { index: false, follow: false }, referrer: "no-referrer" };
export const dynamic = "force-dynamic";

const PROBLEMS = {
  invalid: "This link is not valid. It may already have been used. Sign up again below.",
  expired: "This link has expired. Sign up again below.",
  unavailable: "Sign-up is not available yet. Please check back soon.",
} as const;

/** The page the emailed link opens. Opening it changes nothing; the account is created only when the form is sent. */
export default async function ConfirmSignupPage({ searchParams }: { searchParams: { token?: string | string[] } }) {
  const token = typeof searchParams.token === "string" ? searchParams.token : "";
  const pending = await readPendingSignup(token);
  const usable = !("problem" in pending);

  return (
    <LoginShell
      eyebrow="Interpreter workspace"
      title={usable ? "Choose your password" : "Confirm your email"}
      subtitle={usable ? "Your email is confirmed by this link. Choose a password to create your account." : "These links work once. Invitations last 7 days; a sign-up link you ask for yourself lasts 24 hours."}
    >
      {"problem" in pending ? (
        <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {PROBLEMS[pending.problem]}
        </p>
      ) : (
        <CompleteSignupForm token={token} email={pending.email} name={pending.name} phone={pending.phone} />
      )}
      <p className="mt-6 space-x-3 text-xs lg:text-sm text-[var(--sage)]">
        <LoginLink href="/signup/interpreter">Sign up again</LoginLink>
        <LoginLink href="/login/interpreter">Sign in</LoginLink>
      </p>
    </LoginShell>
  );
}
