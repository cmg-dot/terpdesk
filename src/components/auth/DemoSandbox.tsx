import { CircleCheck, FlaskConical, Inbox, ReceiptText } from "lucide-react";

/**
 * The demo deployment's "Blueprint sandbox" look for the sign-in pages (LoginBrandPanel renders these only when IS_DEMO_MODE is set,
 * so production's sign-in pages are unchanged). Decoration around the owl, never inside it: the mascot's own drawing is shared.
 */

/** "SANDBOX DEMO": above the headline in the wide panel, and above the card on phones. */
export const SandboxPill = ({ className = "" }: { className?: string }) => (
  <p data-demo="pill" className={`inline-flex w-fit items-center gap-1.5 rounded-full bg-[var(--forest)] px-3 py-1 text-[11px] font-semibold tracking-[0.14em] text-white ${className}`}>
    <FlaskConical className="h-3.5 w-3.5" aria-hidden="true" />
    SANDBOX DEMO
  </p>
);

/** Faint blueprint grid lines across the brand panel. */
export const BlueprintGrid = () => (
  <div
    data-demo="grid"
    aria-hidden="true"
    className="pointer-events-none absolute inset-0 bg-[linear-gradient(rgb(var(--forest-rgb)/0.07)_1px,transparent_1px),linear-gradient(90deg,rgb(var(--forest-rgb)/0.07)_1px,transparent_1px)] bg-[size:32px_32px]"
  />
);

const CHIPS = [
  { text: "3 offers waiting", Icon: Inbox, place: "left-[96%] bottom-[44%]" },
  { text: "Invoice #1042", Icon: ReceiptText, place: "left-[104%] bottom-[27%]" },
  { text: "Timesheet approved", Icon: CircleCheck, place: "left-[94%] bottom-[10%]" },
];

/**
 * Sits in the owl's box (after the owl, so -z-10 puts it behind): a dashed arch labelled DEMO that ends at the panel's bottom edge (the
 * box dips 8% below it), and sample chips to the owl's right, under its speech bubble (z-20, which opens at 60% of the owl's height).
 */
export const DemoOwlFrame = () => (
  <>
    <div data-demo="ring" aria-hidden="true" className="absolute -left-[9%] -right-[9%] -top-[8%] bottom-[8%] -z-10 rounded-t-full border-2 border-b-0 border-dashed border-[rgb(var(--forest-rgb)/0.3)]">
      <span className="absolute left-1/2 top-0 -translate-x-1/2 -translate-y-1/2 rounded-full border border-dashed border-[rgb(var(--forest-rgb)/0.3)] bg-white px-2.5 py-0.5 text-[10px] font-bold tracking-[0.3em] text-[var(--forest)]">DEMO</span>
    </div>
    <div data-demo="chips" aria-hidden="true">
      {CHIPS.map(({ text, Icon, place }) => (
        <span key={text} data-demo="chip" className={`absolute ${place} z-10 flex items-center gap-1.5 whitespace-nowrap rounded-full border border-neutral-200 bg-white px-3 py-1.5 text-xs font-medium text-[var(--ink)] shadow-[0_8px_20px_-12px_rgba(11,59,50,0.35)]`}>
          <Icon className="h-3.5 w-3.5 text-[var(--forest)]" aria-hidden="true" />
          {text}
        </span>
      ))}
    </div>
  </>
);
