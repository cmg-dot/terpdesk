"use client";

import { useState } from "react";
import { FAQ_CARD, FaqDisclosure } from "@/components/marketing/FaqDisclosure";
import { useArmed } from "@/components/marketing/useArmed";

/**
 * One question. On the server, before the page has hydrated, and with scripts off it is a native details element (it opens and closes
 * without JavaScript and holds its answer in the page, so crawlers and everyone can read it). Once hydrated it becomes the animated
 * button version (FaqDisclosure).
 */
export function FaqItem({ id, q, a }: { id: string; q: string; a: string }) {
  const armed = useArmed();
  const [open, setOpen] = useState(false);
  if (armed) return <FaqDisclosure id={id} q={q} a={a} open={open} onToggle={() => setOpen((o) => !o)} />;
  return (
    <details className={`group ${FAQ_CARD} open:shadow-[0_18px_40px_-28px_rgb(var(--forest-rgb)/0.5)]`}>
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-4 text-[17px] font-semibold text-[var(--ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--forest)] [&::-webkit-details-marker]:hidden">
        {q}
        <span aria-hidden="true" className="text-[22px] font-normal text-[var(--forest)] transition-transform group-open:rotate-45 motion-reduce:transition-none">+</span>
      </summary>
      <p className="mt-3 text-[16px] leading-relaxed text-[var(--tint-ink)]">{a}</p>
    </details>
  );
}
