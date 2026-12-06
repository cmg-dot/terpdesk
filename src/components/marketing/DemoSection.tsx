import { CtaButton } from "@/components/marketing/CtaButton";
import { CTA, DEMO_COPY, DEMO_TRANSCRIPT } from "@/components/marketing/content";
import { DemoVideo } from "@/components/marketing/DemoVideo";
import { Reveal } from "@/components/marketing/Reveal";
import { parseVideoId } from "@/lib/marketing/video";

/**
 * The "Demo" section. The video id comes from NEXT_PUBLIC_DEMO_VIDEO_ID and only a plain 11 character id is accepted, so the variable can
 * never point the frame anywhere else; unset or invalid means "coming soon". The live-demo button shows only when a demo address is set.
 */
export function DemoSection({ demoHref }: { demoHref: string | null }) {
  const videoId = parseVideoId(process.env.NEXT_PUBLIC_DEMO_VIDEO_ID);
  return (
    <section id="demo" aria-labelledby="demo-title" className="scroll-mt-20 border-t border-[var(--banner-edge)] bg-white/50">
      <div className="mx-auto max-w-[1000px] px-4 py-20 sm:px-6">
        <Reveal>
          <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-[var(--forest)]">{DEMO_COPY.eyebrow}</p>
          <h2 id="demo-title" className="mt-2 text-3xl font-bold tracking-tight text-[var(--forest)] sm:text-4xl">{DEMO_COPY.title}</h2>
        </Reveal>
        <Reveal className="mt-8" delay={0.08}>
          <DemoVideo videoId={videoId} transcript={DEMO_TRANSCRIPT}>
            {demoHref && (
              <div className="mt-6 flex flex-wrap items-center gap-3">
                <CtaButton href={demoHref}>{CTA.demo}</CtaButton>
                <p className="text-[14px] text-[var(--sage)]">A sandbox where every agency, client and interpreter is fictional.</p>
              </div>
            )}
          </DemoVideo>
        </Reveal>
      </div>
    </section>
  );
}
