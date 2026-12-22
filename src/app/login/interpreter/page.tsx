import type { Metadata } from "next";
import { LoginForm } from "@/components/login-form";
import { LoginFooterNote, LoginLink, LoginShell } from "@/components/auth/LoginShell";

export const metadata: Metadata = { title: "Interpreter sign-in | terpDESK" };

/** Interpreter portal. Independent interpreters can create their own account; agency accounts are refused here. */
export default function InterpreterLoginPage() {
  return (
    <LoginShell
      portal="interpreter"
      title="Interpreter sign-in"
      subtitle="Your jobs, calendar, prep materials and agencies in one place."
      brandCopy="Your jobs, calendar and prep materials, with every agency you work for, side by side."
    >
      <LoginForm portal="interpreter" />
      <LoginFooterNote>
        <p>
          New interpreter? <LoginLink href="/signup/interpreter">Create an account</LoginLink>
        </p>
        <p className="text-xs">It gives you a profile, not agency access.</p>
      </LoginFooterNote>
    </LoginShell>
  );
}
