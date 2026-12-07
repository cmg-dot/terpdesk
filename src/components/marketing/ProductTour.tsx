import type { ReactNode } from "react";
import { Check } from "lucide-react";
import { TOUR, TOUR_HEADING } from "@/components/marketing/content";
import type { TourRow } from "@/components/marketing/content";
import { ShotFrame } from "@/components/marketing/device/ShotFrame";
import { EditorialHeading } from "@/components/marketing/EditorialHeading";
import { Reveal } from "@/components/marketing/Reveal";
import { IntakeVisual } from "@/components/marketing/tour/IntakeVisual";
import { RosterRulesVisual } from "@/components/marketing/tour/RosterRulesVisual";

const SIZES = "(min-width: 768px) 540px, 90vw";

/**
 * Each row's picture. Real screenshots carry their own alt text (so they are not hidden from screen readers); the forwarded-email picture
 * is a drawing (an email is not an app screen), so it is `decorative` and hidden, with the caption saying what it is.
 */
const VISUALS: Record<TourRow["id"], { draw: () => ReactNode; decorative: boolean }> = {
  intake: { draw: () => <div className="rounded-3xl border border-[var(--banner-edge)] bg-[var(--tint)] p-4 sm:p-6"><IntakeVisual /></div>, decorative: true },
  roster: { draw: () => <div className="space-y-4"><ShotFrame id="desk-interpreters" sizes={SIZES} /><RosterRulesVisual /></div>, decorative: false },
  hours: { draw: () => <ShotFrame id="desk-hours" sizes={SIZES} />, decorative: false },
  website: { draw: () => <ShotFrame id="desk-website" sizes={SIZES} />, decorative: false },
  standalone: {
    draw: () => (
      <div className="mx-auto flex max-w-[520px] items-start justify-center gap-4">
        <div className="w-1/2"><ShotFrame id="mob-work" sizes="(min-width: 768px) 260px, 45vw" /></div>
        <div className="mt-10 w-1/2"><ShotFrame id="mob-prep" sizes="(min-width: 768px) 260px, 45vw" /></div>
      </div>
    ),
    decorative: false,
  },
};

/**
 * Five workflows as editorial rows: a bold lead and a light rest for the headline, the words (real text), and a real screen in a device frame.
 * Rows alternate sides from 768px up and stack, words first, below. Server markup; each row eases in once seen (Reveal), and is plain
 * visible text before that, with scripts off, and for crawlers.
 */
export function ProductTour() {
  return (
    <section id="product" aria-labelledby="tour-title" className="scroll-mt-20 border-t border-[var(--banner-edge)]">
      <div className="mx-auto max-w-[1160px] px-4 py-20 sm:px-6">
        <Reveal>
          <h2 id="tour-title" className="max-w-2xl text-3xl font-bold tracking-tight text-[var(--forest)] sm:text-4xl">{TOUR_HEADING}</h2>
        </Reveal>
        <div className="mt-12 space-y-24">
          {TOUR.map((t, i) => {
            const visual = VISUALS[t.id];
            return (
              <Reveal key={t.id}>
                <article data-tour={t.id} className="grid grid-cols-1 items-center gap-8 md:grid-cols-2 md:gap-14">
                  <div className={`min-w-0 ${i % 2 === 1 ? "md:order-2" : ""}`}>
                    <EditorialHeading as="h3" bold={t.lead} light={t.title.slice(t.lead.length).trim()} className="text-3xl leading-tight tracking-tight text-[var(--ink)] sm:text-4xl" />
                    <p className="mt-4 text-[17px] leading-relaxed text-[var(--tint-ink)]">{t.body}</p>
                    <ul className="mt-5 space-y-2.5" role="list">
                      {t.bullets.map((b) => (
                        <li key={b} className="flex items-start gap-2.5 text-[15px] leading-relaxed text-[var(--tint-ink)]"><Check className="mt-1 h-4 w-4 shrink-0 text-[var(--mint-line)]" aria-hidden="true" />{b}</li>
                      ))}
                    </ul>
                  </div>
                  <figure className={`min-w-0 ${i % 2 === 1 ? "md:order-1" : ""}`}>
                    <div data-visual="" aria-hidden={visual.decorative ? "true" : undefined}>{visual.draw()}</div>
                    <figcaption className="mt-3 text-[12px] text-[var(--sage)]">{t.caption}</figcaption>
                  </figure>
                </article>
              </Reveal>
            );
          })}
        </div>
      </div>
    </section>
  );
}
