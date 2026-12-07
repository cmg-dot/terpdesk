import { FAQ } from "@/components/marketing/content";
import { FaqItem } from "@/components/marketing/FaqItem";
import { Reveal } from "@/components/marketing/Reveal";

/** Common questions. Native details elements until the page has hydrated (they work without JavaScript), then animated buttons: see FaqItem. */
export function FaqSection() {
  return (
    <section id="faq" aria-labelledby="faq-title" className="scroll-mt-20 border-t border-[var(--banner-edge)] bg-white/50">
      <div className="mx-auto max-w-[820px] px-4 py-20 sm:px-6">
        <Reveal>
          <h2 id="faq-title" className="text-3xl font-bold tracking-tight text-[var(--forest)] sm:text-4xl">Questions</h2>
        </Reveal>
        <div className="mt-8 space-y-3">
          {FAQ.map((f, i) => <FaqItem key={f.q} id={`faq-${i}`} q={f.q} a={f.a} />)}
        </div>
      </div>
    </section>
  );
}
