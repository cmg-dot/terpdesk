import Link from "next/link";
import { PORTAL_LABEL } from "@/lib/portalCopy";

/** "Open terpDESK Portal" on an email landing page: full width on phones, at least 44px tall. Nothing when there's no link. */
export function PortalButton({ href }: { href: string | null }) {
  if (!href) return null;
  return (
    <Link
      href={href}
      data-portal-link=""
      className="flex min-h-[44px] w-full items-center justify-center rounded-full border-2 border-[var(--forest)] bg-white px-5 py-2.5 text-[15px] font-semibold text-[var(--forest)] transition-colors hover:bg-[var(--surface)] sm:mx-auto sm:w-fit"
    >
      {PORTAL_LABEL}
    </Link>
  );
}
