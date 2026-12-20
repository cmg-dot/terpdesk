import Link from "next/link";
import { ArrowRight, Compass } from "lucide-react";
import { TOUR_REPLAY_HREF } from "@/lib/onboardingTour";

/** Settings: replays the onboarding tour on Home (lib/onboardingTour.ts). */
export function TourReplayRow() {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-gray-200 bg-white p-5 sm:p-6">
      <div className="flex min-w-0 items-start gap-3">
        <Compass aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-[var(--forest)]" strokeWidth={1.75} />
        <p className="min-w-0 text-[14px] leading-snug text-[var(--ink)]">A short walk through Home: offers, Jobs, Calendar and Settings.</p>
      </div>
      <Link href={TOUR_REPLAY_HREF} className="inline-flex items-center gap-1.5 text-[14px] font-medium text-[var(--forest)] hover:underline">
        Take a quick tour
        <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
      </Link>
    </div>
  );
}
