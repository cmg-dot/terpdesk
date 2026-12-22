import type { Metadata } from "next";
import { LoginForm } from "@/components/login-form";
import { LoginFooterNote, LoginShell } from "@/components/auth/LoginShell";

export const metadata: Metadata = { title: "Agency sign-in | terpDESK" };

/**
 * Agency portal. Agency accounts are set up by terpDESK administrators, so there is no self-registration here.
 * Interpreter accounts are refused by the server with a pointer to the interpreter sign-in.
 */
export default function AgencyLoginPage() {
  return (
    <LoginShell
      portal="agency"
      title="Agency sign-in"
      subtitle="For agency owners and staff: requests, offers, interpreters, hours review and billing."
      brandCopy="Requests, offers, interpreters, hours review and billing for your whole team, side by side."
    >
      <LoginForm portal="agency" />
      <LoginFooterNote>
        <p>Agency accounts are created by terpDESK. To get access, contact your terpDESK administrator.</p>
      </LoginFooterNote>
    </LoginShell>
  );
}
