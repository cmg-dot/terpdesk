import Link from "next/link";
import { Logo } from "@/components/logo";
import { EmailChangeButton } from "@/components/auth/EmailChangeButton";
import type { EmailChangeStage } from "@/lib/emailChange";

export type EmailChangeProblem = "invalid" | "expired" | "taken" | "send";

const PROBLEMS: Record<EmailChangeProblem, string> = {
  invalid: "This link is not valid. It may already have been used, or a newer request may have replaced it.",
  expired: "This link has expired. Ask your agency to request the change again.",
  taken: "That address is now used by another account, so the change was stopped. Ask your agency to choose another address.",
  send: "We could not send the confirmation email to the new address. Ask your agency to request the change again.",
};

const TITLE: Record<EmailChangeStage, string> = { approve: "Approve your new sign-in email", confirm: "Confirm your new sign-in email" };

/**
 * The body of /email-change/approve and /email-change/confirm: the request and its one button, the reason a link cannot be used, or (after
 * approving) where to look next. Server markup; only the button is a client part.
 */
export function EmailChangeCard({ stage, token, newEmail, problem, sent }: { stage: EmailChangeStage; token: string; newEmail: string | null; problem: EmailChangeProblem | null; sent: boolean }) {
  return (
    <div className="flex min-h-[100dvh] w-full flex-col items-center justify-center bg-[var(--canvas)] p-4 font-sans text-[var(--ink)]">
      <div className="mb-4 flex flex-col items-center text-center">
        <Logo className="mb-2" />
      </div>
      <div className="w-full max-w-[90vw] rounded-2xl border border-neutral-100 bg-white p-6 lg:max-w-md lg:p-8">
        <h1 className="mb-2 text-xl font-semibold">{TITLE[stage]}</h1>
        {problem ? (
          <>
            <p role="alert" className="mb-6 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{PROBLEMS[problem]}</p>
            <Link href="/login/interpreter" className="text-sm text-[var(--sage)] underline underline-offset-4 hover:text-slate-800">Go to sign in</Link>
          </>
        ) : sent ? (
          <p role="status" className="rounded-xl bg-green-50 px-4 py-3 text-sm text-green-800">
            Approved. We sent a link to your new address. Open it to finish the change. Until then you still sign in with your current email.
          </p>
        ) : (
          <>
            <p className="mb-6 text-sm leading-relaxed text-[var(--sage)]">
              {stage === "approve" ? (
                <>Your agency asked to change the email you sign in with to <strong className="text-[var(--ink)]">{newEmail}</strong>. Whoever uses that address will be able to reset your password and open your account, including your private records. Approve only if that inbox is yours alone. Nothing changes until it is confirmed.</>
              ) : (
                <>Confirm <strong className="text-[var(--ink)]">{newEmail}</strong> as the email you sign in with. Your password stays the same. You will be signed out everywhere and sign in again with this address.</>
              )}
            </p>
            <EmailChangeButton stage={stage} token={token} />
          </>
        )}
      </div>
    </div>
  );
}
