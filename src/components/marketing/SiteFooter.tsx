import Link from "next/link";
import { BrandLockup } from "@/components/brand/BrandLockup";
import { LEGAL_CONTACT } from "@/lib/legal/contact";
import { telHref } from "@/lib/marketing/entry";

const LINK = "underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--forest)]";

/** Who owns terpDESK (the same contact as the Privacy Policy and Terms), how to reach them, the legal pages and sign-in. */
export function SiteFooter() {
  return (
    <footer className="border-t border-[var(--banner-edge)] bg-[var(--surface)]">
      <div className="mx-auto grid max-w-[1160px] gap-8 px-4 py-12 sm:px-6 md:grid-cols-[1.4fr_1fr_1fr]">
        <div className="space-y-3">
          <BrandLockup tone="onLight" markClassName="h-9 w-9" textClassName="text-[22px] font-bold tracking-tight" className="gap-2.5" />
          <p className="max-w-sm text-sm leading-relaxed text-[var(--tint-ink)]">terpDESK is owned and operated by {LEGAL_CONTACT.name}.</p>
        </div>
        <address className="space-y-1.5 text-sm not-italic text-[var(--tint-ink)]">
          <p className="font-semibold text-[var(--ink)]">Contact</p>
          <p>{LEGAL_CONTACT.address}</p>
          <p><a href={`mailto:${LEGAL_CONTACT.email}`} className={LINK}>{LEGAL_CONTACT.email}</a></p>
          <p><a href={telHref(LEGAL_CONTACT.phone)} className={LINK}>{LEGAL_CONTACT.phone}</a></p>
        </address>
        <nav aria-label="Footer" className="space-y-1.5 text-sm text-[var(--tint-ink)]">
          <p className="font-semibold text-[var(--ink)]">terpDESK</p>
          <p><Link href="/login" className={LINK}>Sign in</Link></p>
          <p><Link href="/terms" className={LINK}>Terms &amp; Conditions</Link></p>
          <p><Link href="/privacy" className={LINK}>Privacy Policy</Link></p>
        </nav>
      </div>
    </footer>
  );
}
