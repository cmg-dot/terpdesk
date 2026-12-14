"use client";

import { useEffect, useRef, useState } from "react";
import { m } from "framer-motion";
import { AUDIENCES } from "@/components/marketing/content";
import type { Audience } from "@/components/marketing/content";
import { FeatureCard } from "@/components/marketing/FeatureCard";
import { SPRING } from "@/components/marketing/motionRules";
import { Reveal } from "@/components/marketing/Reveal";
import { audienceFromHash, nextTab } from "@/components/marketing/tabs";
import { WorkflowConnector } from "@/components/marketing/WorkflowConnector";

const ORDER: Audience[] = ["agencies", "interpreters"];

/**
 * The "Features" and "How it works" sections, driven by one Agencies | Interpreters switcher. Both audiences' content is in the server HTML
 * (the one not selected is `hidden`), so it reads without JavaScript and to a crawler; selecting a tab swaps them with a short fade, and the
 * selected tab's pill slides between the two (a shared-layout animation). `#agencies` and `#interpreters` in the address pick the tab.
 */
export function AudienceSections({ initial = "agencies" }: { initial?: Audience }) {
  const [audience, setAudience] = useState<Audience>(initial);
  const [switched, setSwitched] = useState(false);
  const tabs = useRef<Partial<Record<Audience, HTMLButtonElement | null>>>({});

  useEffect(() => {
    const fromAddress = () => {
      const wanted = audienceFromHash(window.location.hash);
      if (wanted) setAudience(wanted);
    };
    fromAddress();
    window.addEventListener("hashchange", fromAddress);
    return () => window.removeEventListener("hashchange", fromAddress);
  }, []);

  const choose = (next: Audience, focus = false) => {
    setSwitched(true);
    setAudience(next);
    if (focus) tabs.current[next]?.focus();
  };

  return (
    <>
      <section id="features" aria-labelledby="features-title" className="scroll-mt-20 border-t border-[var(--banner-edge)] bg-white/50">
        <div className="mx-auto max-w-[1160px] px-4 py-20 sm:px-6">
          <Reveal>
            <h2 id="features-title" className="max-w-2xl text-3xl font-bold tracking-tight text-[var(--forest)] sm:text-4xl">One place for the whole job, whichever side of it you are on</h2>
          </Reveal>
          <div role="tablist" aria-label="Choose who you are" className="mt-8 inline-flex rounded-full border border-[var(--banner-edge)] bg-white p-1" onKeyDown={(e) => {
            const next = nextTab(audience, e.key);
            if (next !== audience) {
              e.preventDefault();
              choose(next, true);
            }
          }}>
            {ORDER.map((a) => {
              const active = a === audience;
              return (
                <button
                  key={a}
                  ref={(el) => { tabs.current[a] = el; }}
                  type="button"
                  role="tab"
                  id={`tab-${a}`}
                  aria-selected={active}
                  aria-controls={`panel-${a}`}
                  tabIndex={active ? 0 : -1}
                  onClick={() => choose(a)}
                  className="relative min-h-11 rounded-full px-6 text-[15px] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--forest)]"
                >
                  {active && <m.span data-audience-pill="" layoutId="audience-pill" transition={SPRING} className="absolute inset-0 rounded-full bg-[var(--forest)]" />}
                  <span className={`relative ${active ? "text-white" : "text-[var(--tint-ink)]"}`}>{AUDIENCES[a].label}</span>
                </button>
              );
            })}
          </div>
          {ORDER.map((a) => (
            <div key={a} role="tabpanel" id={`panel-${a}`} aria-labelledby={`tab-${a}`} hidden={a !== audience} className="mt-8">
              <m.div key={a === audience ? `on-${a}` : `off-${a}`} initial={a === audience && switched ? { opacity: 0, y: 10 } : false} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}>
                <p className="max-w-2xl text-[18px] leading-relaxed text-[var(--tint-ink)]">{AUDIENCES[a].promise}</p>
                {AUDIENCES[a].note && <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-[var(--tint-ink)]">{AUDIENCES[a].note}</p>}
                <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3" role="list">
                  {AUDIENCES[a].features.map((f, i) => (
                    <li key={f.id}>
                      <Reveal delay={i * 0.06} className="h-full">
                        <FeatureCard feature={f} />
                      </Reveal>
                    </li>
                  ))}
                </ul>
              </m.div>
            </div>
          ))}
        </div>
      </section>

      <section id="how-it-works" aria-labelledby="how-title" className="scroll-mt-20 border-t border-[var(--banner-edge)]">
        <div className="mx-auto max-w-[1160px] px-4 py-20 sm:px-6">
          <Reveal>
            <h2 id="how-title" className="max-w-2xl text-3xl font-bold tracking-tight text-[var(--forest)] sm:text-4xl">How it works</h2>
          </Reveal>
          {ORDER.map((a) => (
            <div key={a} hidden={a !== audience} className="mt-12">
              <p className="mb-10 text-[15px] font-semibold text-[var(--tint-ink)]">{AUDIENCES[a].label}</p>
              <WorkflowConnector steps={AUDIENCES[a].steps} />
            </div>
          ))}
        </div>
      </section>
    </>
  );
}
