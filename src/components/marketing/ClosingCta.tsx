import { CtaButton } from "@/components/marketing/CtaButton";
import { CTA } from "@/components/marketing/content";
import { Reveal } from "@/components/marketing/Reveal";
import { LEGAL_CONTACT } from "@/lib/legal/contact";
import { telHref } from "@/lib/marketing/entry";

/** The last word: talk to us (agencies), try the demo (when there is one), or create an interpreter account. */
export function ClosingCta({ demoHref }: { demoHref: string | null }) {
  return (
    <section aria-labelledby="closing-title" className="border-t border-[var(--banner-edge)] bg-[var(--forest)] text-white">
      <div className="mx-auto max-w-[820px] px-4 py-20 text-center sm:px-6">
        <Reveal>
          <h2 id="closing-title" className="text-3xl font-bold tracking-tight sm:text-4xl">Ready when you are</h2>
          <p className="mx-auto mt-3 max-w-xl text-[17px] leading-relaxed text-[var(--sidebar-muted)]">
            Tell us how your agency works and we will set up your workspace with you. Interpreters can start on their own today.
          </p>
        </Reveal>
        <Reveal delay={0.08} className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <a href={`mailto:${LEGAL_CONTACT.email}`} className="inline-flex min-h-11 items-center justify-center rounded-full bg-white px-6 text-[15px] font-semibold text-[var(--forest)] transition-colors hover:bg-[var(--tint)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--forest)]">{CTA.contactClosing}</a>
          {demoHref && <CtaButton href={demoHref} variant="ghost">{CTA.demo}</CtaButton>}
          <CtaButton href="/signup/interpreter" variant="ghost">{CTA.interpreter}</CtaButton>
        </Reveal>
        <p className="mt-6 text-[15px] text-[var(--sidebar-muted)]">
          Prefer to talk? Call <a href={telHref(LEGAL_CONTACT.phone)} className="font-semibold text-white underline underline-offset-4">{LEGAL_CONTACT.phone}</a>.
        </p>
      </div>
    </section>
  );
}
