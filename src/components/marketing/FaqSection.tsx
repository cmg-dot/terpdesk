import { FAQ } from "@/components/marketing/content";
import { Reveal } from "@/components/marketing/Reveal";

/** Common questions, in native details elements: they open and close without any JavaScript. */
export function FaqSection() {
  return (
    <section id="faq" aria-labelledby="faq-title" className="scroll-mt-20 border-t border-[var(--banner-edge)] bg-white/50">
      <div className="mx-auto max-w-[820px] px-4 py-20 sm:px-6">
        <Reveal>
          <h2 id="faq-title" className="text-3xl font-bold tracking-tight text-[var(--forest)] sm:text-4xl">Questions</h2>
        </Reveal>
        <div className="mt-8 space-y-3">
          {FAQ.map((f) => (
            <details key={f.q} className="group rounded-2xl border border-[var(--banner-edge)] bg-white p-5 open:shadow-[0_18px_40px_-28px_rgb(var(--forest-rgb)/0.5)]">
              <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-4 text-[17px] font-semibold text-[var(--ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--forest)] [&::-webkit-details-marker]:hidden">
                {f.q}
                <span aria-hidden="true" className="text-[22px] font-normal text-[var(--forest)] transition-transform group-open:rotate-45 motion-reduce:transition-none">+</span>
              </summary>
              <p className="mt-3 text-[16px] leading-relaxed text-[var(--tint-ink)]">{f.a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
