import Link from "next/link";
import type { Ref } from "react";
import { X } from "lucide-react";
import { OwlLogo } from "@/components/brand/OwlLogo";
import type { TourStep } from "@/lib/onboardingTour";

interface TourCardProps {
  step: TourStep;
  index: number;
  total: number;
  titleId: string;
  bodyId: string;
  onBack: () => void;
  onNext: () => void;
  onClose: () => void;
  /** The Next / Done button, focused on each step. */
  primaryRef?: Ref<HTMLButtonElement>;
}

/**
 * One stop of the onboarding tour: the owl beside a speech-bubble card (styled like the sign-in owl's bubble, MascotSpeechBubble),
 * the step count, the words, and Skip / Back / Next (Done on the last). The owl is decorative; the dialog is named by its title.
 */
export function TourCard({ step, index, total, titleId, bodyId, onBack, onNext, onClose, primaryRef }: TourCardProps) {
  const last = index === total - 1;
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={bodyId}
      data-tour-card={step.id}
      className="rounded-2xl border border-gray-200 bg-white p-4 text-left text-[var(--ink)] shadow-[0_12px_32px_-12px_rgba(11,59,50,0.45)]"
    >
      <div className="flex items-start gap-3">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[var(--tint)]">
          <OwlLogo className="h-9 w-9" />
        </span>
        <div className="min-w-0 flex-1 pt-0.5">
          <p className="text-[12px] font-medium text-gray-600">
            Step {index + 1} of {total}
          </p>
          <h2 id={titleId} className="text-[16px] font-semibold leading-snug text-[var(--ink)]">
            {step.title}
          </h2>
        </div>
        <button
          type="button"
          aria-label="Close tour"
          onClick={onClose}
          className="-mr-1 -mt-1 rounded-full p-1.5 text-gray-600 transition-colors hover:bg-gray-100 hover:text-[var(--ink)]"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <p id={bodyId} className="mt-3 text-[14px] leading-relaxed text-[var(--ink)]">
        {step.body}
      </p>

      {step.pro && (
        <p className="mt-3 rounded-xl bg-[var(--tint)] px-3 py-2.5 text-[13px] leading-relaxed text-[var(--tint-ink)]">
          {step.pro.text}{" "}
          <Link href={step.pro.href} className="font-semibold underline underline-offset-4">
            {step.pro.label}
          </Link>
        </p>
      )}

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        {last ? (
          <span />
        ) : (
          <button type="button" onClick={onClose} className="rounded-full px-2 py-1.5 text-[13px] font-medium text-gray-600 hover:text-[var(--ink)] hover:underline">
            Skip tour
          </button>
        )}
        <div className="flex items-center gap-2">
          {index > 0 && (
            <button
              type="button"
              onClick={onBack}
              className="rounded-full border border-gray-200 bg-white px-4 py-2 text-[13px] font-medium text-[var(--ink)] transition-colors hover:bg-gray-100"
            >
              Back
            </button>
          )}
          <button
            ref={primaryRef}
            type="button"
            onClick={last ? onClose : onNext}
            className="rounded-full bg-[var(--forest)] px-5 py-2 text-[13px] font-semibold text-white transition-colors hover:bg-[var(--forest-hover)]"
          >
            {last ? "Done" : "Next"}
          </button>
        </div>
      </div>
    </div>
  );
}
