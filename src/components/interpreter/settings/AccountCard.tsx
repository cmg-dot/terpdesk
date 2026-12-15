import Link from "next/link";
import { ChangePasswordDialog } from "@/components/features/ChangePasswordDialog";

/** Up to two initials for the avatar: first and last word of the name ("?" when there is none). */
export function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  const first = words[0][0];
  const last = words.length > 1 ? words[words.length - 1][0] : "";
  return `${first}${last}`.toLocaleUpperCase();
}

const ACTION = "inline-flex min-h-11 items-center justify-center rounded-full border border-gray-200 bg-white px-5 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--forest)]";

/** The top of /interpreter-settings: who is signed in (initials, name, sign-in email, role) and the profile and password actions. */
export function AccountCard({ name, email }: { name: string; email: string }) {
  return (
    <section aria-labelledby="account-heading" className="rounded-2xl border border-gray-200 bg-white p-5 sm:p-6">
      <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-4">
          <span aria-hidden="true" className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-[var(--forest)] text-[18px] font-semibold tracking-[0.02em] text-white">
            {initialsOf(name)}
          </span>
          <div className="min-w-0">
            <h2 id="account-heading" className="sr-only">Account</h2>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <span className="text-[18px] font-semibold tracking-[-0.01em] text-[var(--ink)]">{name}</span>
              <span className="rounded-full bg-[var(--tint)] px-2.5 py-0.5 text-[12px] font-medium text-[var(--tint-ink)]">Interpreter</span>
            </div>
            <p className="mt-0.5 break-all text-[14px] text-[var(--sage)]">
              <span className="sr-only">Sign-in email: </span>
              {email}
            </p>
          </div>
        </div>
        <div className="grid grid-cols-1 gap-2 min-[400px]:grid-cols-2 sm:flex sm:shrink-0">
          <Link href="/profile" className={ACTION}>
            Edit my profile
          </Link>
          <ChangePasswordDialog triggerClassName={ACTION} />
        </div>
      </div>
    </section>
  );
}
