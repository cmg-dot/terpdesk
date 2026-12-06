import type { ReactNode } from "react";
import { Check } from "lucide-react";
import { TOUR, TOUR_HEADING } from "@/components/marketing/content";
import type { TourRow } from "@/components/marketing/content";
import { Reveal } from "@/components/marketing/Reveal";
import { IntakeVisual } from "@/components/marketing/tour/IntakeVisual";
import { HoursReviewVisual } from "@/components/marketing/tour/HoursReviewVisual";
import { StandaloneVisual } from "@/components/marketing/tour/StandaloneVisual";
import { WebsiteOpenTimesVisual } from "@/components/marketing/tour/WebsiteOpenTimesVisual";
import { RosterRulesVisual } from "@/components/marketing/tour/RosterRulesVisual";

/** A picture is hidden from screen readers when it is only a drawing; the roster row holds a real screenshot and a real rule, so it is not. */
const VISUALS: Record<TourRow["id"], { draw: () => ReactNode; decorative: boolean }> = {
  intake: { draw: () => <IntakeVisual />, decorative: true },
  roster: { draw: () => <RosterRulesVisual />, decorative: false },
  hours: { draw: () => <HoursReviewVisual />, decorative: true },
  website: { draw: () => <WebsiteOpenTimesVisual />, decorative: true },
  standalone: { draw: () => <StandaloneVisual />, decorative: true },
};

/**
 * Five workflows, each with its words (real text) beside a drawing of the screen (hidden from screen readers, with a caption). Rows
 * alternate sides from 768px up and stack, words first, below. Server markup; each row eases in once seen (Reveal), and is plain
 * visible text before that, with scripts off, and for crawlers.
 */
export function ProductTour() {
  return (
    <section id="product" aria-labelledby="tour-title" className="scroll-mt-20 border-t border-[var(--banner-edge)]">
      <div className="mx-auto max-w-[1160px] px-4 py-20 sm:px-6">
        <Reveal>
          <h2 id="tour-title" className="max-w-2xl text-3xl font-bold tracking-tight text-[var(--forest)] sm:text-4xl">{TOUR_HEADING}</h2>
        </Reveal>
        <div className="mt-12 space-y-20">
          {TOUR.map((t, i) => {
            const visual = VISUALS[t.id];
            return (
              <Reveal key={t.id}>
                <article data-tour={t.id} className="grid grid-cols-1 items-center gap-8 md:grid-cols-2 md:gap-14">
                  <div className={`min-w-0 ${i % 2 === 1 ? "md:order-2" : ""}`}>
                    <h3 className="text-2xl font-bold tracking-tight text-[var(--ink)]">{t.title}</h3>
                    <p className="mt-3 text-[17px] leading-relaxed text-[var(--tint-ink)]">{t.body}</p>
                    <ul className="mt-5 space-y-2.5" role="list">
                      {t.bullets.map((b) => (
                        <li key={b} className="flex items-start gap-2.5 text-[15px] leading-relaxed text-[var(--tint-ink)]"><Check className="mt-1 h-4 w-4 shrink-0 text-[var(--mint-line)]" aria-hidden="true" />{b}</li>
                      ))}
                    </ul>
                  </div>
                  {visual && (
                    <figure className={`min-w-0 ${i % 2 === 1 ? "md:order-1" : ""}`}>
                      <div data-visual="" aria-hidden={visual.decorative ? "true" : undefined} className="rounded-3xl border border-[var(--banner-edge)] bg-[var(--tint)] p-4 sm:p-6">{visual.draw()}</div>
                      <figcaption className="mt-2.5 text-[12px] text-[var(--sage)]">{t.caption}</figcaption>
                    </figure>
                  )}
                </article>
              </Reveal>
            );
          })}
        </div>
      </div>
    </section>
  );
}
