import { ShieldCheck } from "lucide-react";

/** A small floating fact in front of the showcase. Decorative: the same statements are in the page's text, so it is hidden from screen readers. */
export function FloatingBadge({ text, className = "" }: { text: string; className?: string }) {
  return (
    <span aria-hidden="true" className={`pointer-events-none inline-flex items-center gap-2 rounded-full border border-[var(--mint-edge)] bg-white/95 px-3.5 py-2 text-[12px] font-semibold text-[var(--forest)] shadow-[0_10px_30px_-12px_rgb(var(--forest-rgb)/0.45)] backdrop-blur ${className}`}>
      <ShieldCheck className="h-4 w-4 text-[var(--mint-line)]" aria-hidden="true" />
      {text}
    </span>
  );
}
