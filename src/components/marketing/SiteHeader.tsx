import Link from "next/link";
import { BrandLockup } from "@/components/brand/BrandLockup";
import { CTA, NAV } from "@/components/marketing/content";
import { LEGAL_CONTACT } from "@/lib/legal/contact";

const LINK = "rounded-full px-3 py-2 text-sm font-medium text-[var(--sage)] transition-colors hover:text-[var(--forest)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--forest)]";
const PILL = "inline-flex min-h-11 items-center rounded-full px-3 sm:px-5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--forest)] focus-visible:ring-offset-2";

interface Props {
  workspaceHref: string | null;
  demoHref: string | null;
}

/**
 * The sticky header: logo, the page's sections, Sign in, and a way to reach us. On a phone the sections sit in a native disclosure, so the menu
 * works without JavaScript. Interpreters testing the app arrive here, so Sign in is always in view.
 */
export function SiteHeader({ workspaceHref, demoHref }: Props) {
  return (
    <header className="sticky top-0 z-50 border-b border-[var(--banner-edge)] bg-[rgb(249_248_244/0.85)] backdrop-blur-md">
      <div className="mx-auto flex max-w-[1160px] items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <Link href="/" aria-label="terpDESK home" className="shrink-0 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--forest)]">
          <BrandLockup tone="onLight" markClassName="h-9 w-9" textClassName="text-[22px] font-bold tracking-tight" className="gap-2.5" />
        </Link>
        <nav aria-label="Sections" className="hidden items-center md:flex">
          {NAV.map((n) => (
            <a key={n.href} href={n.href} className={LINK}>{n.label}</a>
          ))}
        </nav>
        <div className="flex items-center gap-2">
          {demoHref && <a href={demoHref} className={`${PILL} hidden text-[var(--forest)] hover:bg-[var(--tint)] lg:inline-flex`}>{CTA.demo}</a>}
          {workspaceHref ? (
            <Link href={workspaceHref} className={`${PILL} bg-[var(--forest)] text-white hover:bg-[var(--forest-hover)]`}>Open your workspace</Link>
          ) : (
            <>
              <Link href="/login" className={`${PILL} border border-[var(--forest)] text-[var(--forest)] hover:bg-[var(--tint)]`}>{CTA.signIn}</Link>
              <a href={`mailto:${LEGAL_CONTACT.email}`} className={`${PILL} hidden bg-[var(--forest)] text-white hover:bg-[var(--forest-hover)] sm:inline-flex`}>Contact us</a>
            </>
          )}
          <details className="relative md:hidden">
            <summary className={`${PILL} cursor-pointer list-none border border-[var(--banner-edge)] text-[var(--ink)] [&::-webkit-details-marker]:hidden`}>Menu</summary>
            <nav aria-label="Sections (menu)" className="absolute right-0 top-full mt-2 w-56 rounded-2xl border border-[var(--banner-edge)] bg-white p-2 shadow-lg">
              {NAV.map((n) => (
                <a key={n.href} href={n.href} className="block rounded-xl px-4 py-3 text-sm font-medium text-[var(--ink)] hover:bg-[var(--tint)]">{n.label}</a>
              ))}
              <a href={`mailto:${LEGAL_CONTACT.email}`} className="block rounded-xl px-4 py-3 text-sm font-medium text-[var(--forest)] hover:bg-[var(--tint)] sm:hidden">Contact us</a>
            </nav>
          </details>
        </div>
      </div>
    </header>
  );
}
