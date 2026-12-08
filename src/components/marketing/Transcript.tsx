import { ChevronDown } from "lucide-react";
import { DEMO_COPY } from "@/components/marketing/content";

/**
 * The film's words as text, in a native details element: closed by default, opened by the browser with no script at all (so it works with
 * scripts off, by keyboard, and find-in-page opens it). The text is in the page's HTML either way. Draws nothing when there are no paragraphs.
 */
export function Transcript({ paragraphs }: { paragraphs: string[] }) {
  if (paragraphs.length === 0) return null;
  return (
    <details className="group mt-6">
      <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-full border border-[var(--banner-edge)] bg-white px-5 text-[14px] font-semibold text-[var(--forest)] hover:bg-[var(--tint)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--forest)] [&::-webkit-details-marker]:hidden">
        {DEMO_COPY.transcriptShow}
        <ChevronDown className="h-4 w-4 transition-transform motion-reduce:transition-none group-open:rotate-180" aria-hidden="true" />
      </summary>
      <div className="mt-4 space-y-3 rounded-2xl border border-[var(--banner-edge)] bg-white p-5 text-[15px] leading-relaxed text-[var(--tint-ink)]">
        {paragraphs.map((p, i) => <p key={i}>{p}</p>)}
      </div>
    </details>
  );
}
