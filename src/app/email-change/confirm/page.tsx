import { EmailChangeCard } from "@/components/auth/EmailChangeCard";
import type { EmailChangeProblem } from "@/components/auth/EmailChangeCard";
import { readEmailChangeLink } from "@/lib/emailChange";
import { logError } from "@/lib/logError";

// no-referrer: the link token in this page's address must never leave in a Referer header.
export const metadata = { title: "Confirm your new sign-in email | terpDESK", robots: { index: false, follow: false }, referrer: "no-referrer" as const };
export const dynamic = "force-dynamic";

const KNOWN: readonly EmailChangeProblem[] = ["invalid", "expired", "taken", "send"];

/** Opening the link reads it and changes nothing; only the button spends it (src/app/actions/emailChange.ts). */
export default async function ConfirmEmailChangePage({ searchParams }: { searchParams: { token?: string; error?: string; sent?: string } }) {
  const token = typeof searchParams.token === "string" ? searchParams.token : "";
  if (searchParams.error) {
    const problem = (KNOWN as readonly string[]).includes(searchParams.error) ? (searchParams.error as EmailChangeProblem) : "invalid";
    return <EmailChangeCard stage="confirm" token="" newEmail={null} problem={problem} sent={false} />;
  }
  if (searchParams.sent === "1") return <EmailChangeCard stage="confirm" token="" newEmail={null} problem={null} sent />;
  const link = await readEmailChangeLink("confirm", token).catch((err: unknown) => {
    logError("EmailChangePage", err);
    return { problem: "invalid" as const };
  });
  if ("problem" in link) return <EmailChangeCard stage="confirm" token="" newEmail={null} problem={link.problem} sent={false} />;
  return <EmailChangeCard stage="confirm" token={token} newEmail={link.newEmail} problem={null} sent={false} />;
}
