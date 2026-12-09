"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { SCROLLBAR_CLASS } from "@/components/ui/popoverStyles";

const LINKS = [
  { href: "/my-work/invoices", label: "Invoices" },
  { href: "/my-work/invoices/payers", label: "Payers & Rates" },
  { href: "/my-work/invoices/business", label: "Business Details" },
] as const;

/**
 * The Invoices sections. Each is its own page, so these are links (the current one marked for screen readers), drawn as an underline row so
 * they read as a level below My work's pill tabs.
 */
export function InvoicesSubNav() {
  const path = usePathname();
  return (
    <nav aria-label="Invoices sections" className={`-mx-1 overflow-x-auto overflow-y-hidden [&::-webkit-scrollbar]:h-2 ${SCROLLBAR_CLASS}`}>
      <ul className="flex w-full min-w-max gap-1 border-b border-[var(--banner-edge)] px-1" role="list">
        {LINKS.map((l) => {
          const current = path === l.href;
          return (
            <li key={l.href}>
              <Link
                href={l.href}
                aria-current={current ? "page" : undefined}
                className={`-mb-px inline-flex min-h-11 items-center border-b-2 px-3 text-[14px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--forest)] motion-reduce:transition-none ${
                  current ? "border-[var(--forest)] text-[var(--ink)]" : "border-transparent text-[var(--sage)] hover:text-[var(--ink)]"
                }`}
              >
                {l.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
