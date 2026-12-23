import { ArrowRight, Check, Loader2 } from "lucide-react";

/**
 * The sign-in buttons' shared look (email step and two-step step): full width, a slight lift on hover, its arrow nudging forward.
 * `group` lets SubmitLabel's arrow follow the hover.
 */
export const SUBMIT =
  "group inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[var(--forest)] px-6 text-sm font-medium text-white shadow-[0_1px_2px_rgba(11,59,50,0.12)] transition-[transform,box-shadow,background-color] duration-200 ease-out hover:-translate-y-px hover:bg-[var(--forest-hover)] hover:shadow-[0_8px_18px_-8px_rgba(11,59,50,0.55)] active:translate-y-0 active:shadow-[0_1px_2px_rgba(11,59,50,0.12)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#10B981]/50 focus-visible:ring-offset-2 disabled:translate-y-0 disabled:shadow-none motion-reduce:transform-none";

/**
 * The button's words: its own label and an arrow, a spinner and `busyText` ("Signing in..." unless given) while working, then a check
 * and "Welcome!" once signed in.
 */
export const SubmitLabel = ({ welcomed = false, busy, idle, busyText = "Signing in..." }: { welcomed?: boolean; busy: boolean; idle: string; busyText?: string }) =>
  welcomed ? (
    <>
      <Check className="h-4 w-4" aria-hidden="true" />
      Welcome!
    </>
  ) : busy ? (
    <>
      <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
      {busyText}
    </>
  ) : (
    <>
      {idle}
      <ArrowRight className="h-4 w-4 transition-transform duration-200 ease-out group-hover:translate-x-0.5 group-disabled:translate-x-0 motion-reduce:transition-none" aria-hidden="true" />
    </>
  );
