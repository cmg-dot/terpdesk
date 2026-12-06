"use client";

import { useState } from "react";
import { DEMO_COPY } from "@/components/marketing/content";

/**
 * The narration as text, behind a button (collapsed by default). The text is in the page's HTML either way, so it can be read without
 * JavaScript and found by a search engine. Draws nothing when there are no paragraphs yet.
 */
export function Transcript({ paragraphs }: { paragraphs: string[] }) {
  const [open, setOpen] = useState(false);
  if (paragraphs.length === 0) return null;
  return (
    <div className="mt-6">
      <button
        type="button"
        aria-expanded={open}
        aria-controls="demo-transcript"
        onClick={() => setOpen((v) => !v)}
        className="min-h-11 rounded-full border border-[var(--banner-edge)] bg-white px-5 text-[14px] font-semibold text-[var(--forest)] hover:bg-[var(--tint)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--forest)]"
      >
        {open ? DEMO_COPY.transcriptHide : DEMO_COPY.transcriptShow}
      </button>
      <div id="demo-transcript" hidden={!open} className="mt-4 space-y-3 rounded-2xl border border-[var(--banner-edge)] bg-white p-5 text-[15px] leading-relaxed text-[var(--tint-ink)]">
        {paragraphs.map((p, i) => <p key={i}>{p}</p>)}
      </div>
    </div>
  );
}
