import type { ReactNode } from "react";
import Link from "next/link";
import { LoginBrandPanel, LoginMobileBrand } from "@/components/auth/LoginBrandPanel";
import { LoginMascotProvider } from "@/components/auth/LoginMascotContext";
import { LoginRoleToggle } from "@/components/auth/LoginRoleToggle";
import type { AppRole } from "@/lib/auth/routes";
import { DEMO_ENTRY_URL, IS_DEMO_MODE } from "@/lib/demoMode";

const DEFAULT_BRAND_COPY = "One sign-in for agency teams and the interpreters they work with.";

/**
 * Shared frame for the sign-in pages. Wide screens split in two: the brand panel with the owl on the left, the card with the
 * portal's heading and the demo link on the right. Narrow screens show a compact logo and the owl peeking over the card.
 * `portal` (the two sign-in pages) puts the Interpreter | Agency switch at the top of the card; `brandCopy` is the portal's
 * one-line pitch beside the headline. The page inherits the root font (Inter).
 */
export function LoginShell({
  portal,
  title,
  subtitle,
  brandCopy = DEFAULT_BRAND_COPY,
  children,
}: {
  portal?: AppRole;
  title: string;
  subtitle: string;
  brandCopy?: string;
  children: ReactNode;
}) {
  return (
    <LoginMascotProvider>
      <div className="min-h-[100dvh] w-full bg-[var(--canvas)] text-[var(--ink)] lg:grid lg:grid-cols-2">
        <LoginBrandPanel copy={brandCopy} />

        <div className="flex min-h-[100dvh] flex-col items-center px-4 pb-8 pt-6 lg:justify-center lg:px-12 lg:py-8">
          <div className="w-full max-w-md">
            <LoginMobileBrand />

            <main className="relative z-10 w-full rounded-2xl border border-[#DCE5DF] bg-white/95 p-6 shadow-[0_12px_40px_-12px_rgba(11,59,50,0.12)] sm:p-7 lg:p-8">
              {portal && <LoginRoleToggle current={portal} />}
              <header className="mb-5">
                <h1 className="text-xl font-semibold tracking-[-0.02em] text-[var(--ink)]">{title}</h1>
                <p className="mt-1 text-xs leading-relaxed text-[var(--sage)] [text-wrap:pretty] lg:text-sm">{subtitle}</p>
              </header>
              {children}
            </main>

            <DemoFooter />
          </div>
        </div>
      </div>
    </LoginMascotProvider>
  );
}

/** Production: a link to the separate demo deployment (NEXT_PUBLIC_DEMO_URL). On the demo itself: a note that the data is fictional. */
const DemoFooter = () => (
  <div className="mt-6 text-center text-xs lg:text-sm text-slate-700">
    {IS_DEMO_MODE ? (
      <p>You are in the terpDESK demo sandbox: every agency, client and interpreter here is fictional.</p>
    ) : (
      <p>
        Curious about terpDESK?{" "}
        <Link href={DEMO_ENTRY_URL} className="font-medium text-slate-700 underline decoration-slate-400 underline-offset-4 hover:text-[var(--ink)]">
          Explore the demo
        </Link>{" "}
        — a sandbox agency with fictional sample data.
      </p>
    )}
  </div>
);

/** The note at the foot of a sign-in card ("New interpreter? Create an account"), under a hairline. */
export const LoginFooterNote = ({ children }: { children: ReactNode }) => (
  <div className="mt-6 space-y-1 border-t border-[#E6ECE8] pt-5 text-center text-xs leading-relaxed text-[var(--sage)] lg:text-sm">{children}</div>
);

/** Small text link used under the sign-in forms. */
export const LoginLink = ({ href, children }: { href: string; children: ReactNode }) => (
  <Link href={href} className="rounded font-medium text-[#0B3B32] underline decoration-[#0B3B32]/25 underline-offset-4 transition-colors hover:decoration-[#0B3B32] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#10B981]/40">
    {children}
  </Link>
);
