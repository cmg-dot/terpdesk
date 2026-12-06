import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { CLAIMS, SECURITY } from "@/components/marketing/content";
import { Reveal } from "@/components/marketing/Reveal";

/** What a visitor reads for where a statement comes from (the internal document names are never shown). */
export function sourceLabel(source: string): string {
  if (source === "Privacy Policy") return "our Privacy Policy";
  if (source.startsWith("security.md")) return "our security rules";
  return "how terpDESK works";
}

/** The security and privacy statements, each with where it comes from. Only things that are written in our Privacy Policy or security rules. */
export function SecuritySection() {
  return (
    <section id="security" aria-labelledby="security-title" className="scroll-mt-20 border-t border-[var(--banner-edge)]">
      <div className="mx-auto max-w-[1160px] px-4 py-20 sm:px-6">
        <Reveal>
          <h2 id="security-title" className="max-w-2xl text-3xl font-bold tracking-tight text-[var(--forest)] sm:text-4xl">{SECURITY.heading}</h2>
          <p className="mt-3 max-w-2xl text-[17px] leading-relaxed text-[var(--tint-ink)]">{SECURITY.intro}</p>
        </Reveal>
        <ul role="list" className="mt-10 grid gap-4 md:grid-cols-2">
          {CLAIMS.map((c, i) => (
            <li key={c.id}>
              <Reveal delay={i * 0.05} className="h-full">
                <div className="flex h-full gap-4 rounded-2xl border border-[var(--banner-edge)] bg-white p-5">
                  <span aria-hidden="true" className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--tint)] text-[var(--forest)]">
                    <ShieldCheck className="h-5 w-5" />
                  </span>
                  <div>
                    <p className="text-[16px] leading-relaxed text-[var(--ink)]">{c.text}</p>
                    <p className="mt-2 text-[12px] text-[var(--sage)]">Source: {sourceLabel(c.source)}</p>
                  </div>
                </div>
              </Reveal>
            </li>
          ))}
        </ul>
        <p className="mt-8 text-[15px] text-[var(--tint-ink)]">
          Read the full <Link href="/privacy" className="font-semibold text-[var(--forest)] underline underline-offset-4">Privacy Policy</Link> and{" "}
          <Link href="/terms" className="font-semibold text-[var(--forest)] underline underline-offset-4">Terms &amp; Conditions</Link>.
        </p>
      </div>
    </section>
  );
}
