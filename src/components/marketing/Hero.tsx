import { Play } from "lucide-react";
import { CtaButton } from "@/components/marketing/CtaButton";
import { CTA, HERO } from "@/components/marketing/content";
import { Entrance } from "@/components/marketing/Entrance";
import { ProductShowcase } from "@/components/marketing/ProductShowcase";

/**
 * The top of the page. The headline and the two audience sentences are plain server HTML (the first things painted, never waiting for a
 * script); the eyebrow, buttons and showcase enter in a short stagger once the page is ready.
 */
export function Hero({ demoHref, contactHref }: { demoHref: string | null; contactHref: string }) {
  return (
    <section aria-labelledby="hero-title" className="relative overflow-hidden">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_18%_8%,rgb(var(--mint-rgb))_0%,transparent_55%)]" />
      <div aria-hidden="true" className="pointer-events-none absolute -right-40 top-40 h-[520px] w-[520px] rounded-full bg-[radial-gradient(circle,rgb(var(--mint-edge-rgb)/0.45)_0%,transparent_65%)]" />
      <div className="relative mx-auto max-w-[1160px] px-4 pb-24 pt-14 sm:px-6 sm:pt-20">
        <Entrance index={0}>
          <p className="inline-flex rounded-full border border-[var(--mint-edge)] bg-white/80 px-4 py-1.5 text-[12px] font-semibold uppercase tracking-[0.1em] text-[var(--forest)]">{HERO.eyebrow}</p>
        </Entrance>
        <h1 id="hero-title" className="mt-6 text-[40px] font-bold leading-[1.05] tracking-tight text-[var(--forest)] sm:text-6xl lg:text-7xl">
          {HERO.headline[0]}
          <br />
          <span className="text-[var(--ink)]">{HERO.headline[1]}</span>
        </h1>
        <div className="mt-8 grid max-w-4xl gap-4 sm:grid-cols-2">
          <p className="text-[17px] leading-relaxed text-[var(--tint-ink)]"><span className="font-semibold text-[var(--forest)]">For agencies.</span> {HERO.agencies}</p>
          <p className="text-[17px] leading-relaxed text-[var(--tint-ink)]"><span className="font-semibold text-[var(--forest)]">For interpreters.</span> {HERO.interpreters}</p>
        </div>
        <Entrance index={1} className="mt-9 flex flex-wrap items-center gap-3">
          {demoHref && <CtaButton href={demoHref}>{CTA.demo}</CtaButton>}
          <CtaButton href={contactHref} variant={demoHref ? "quiet" : "primary"}>{CTA.contact}</CtaButton>
          <a href="#demo" className="inline-flex min-h-11 items-center gap-2 rounded-full px-3 text-[15px] font-semibold text-[var(--forest)] underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--forest)] focus-visible:ring-offset-2">
            <Play className="h-4 w-4 fill-current" aria-hidden="true" />
            {CTA.watch}
          </a>
        </Entrance>
        <Entrance index={2}>
          <ProductShowcase />
        </Entrance>
      </div>
    </section>
  );
}
