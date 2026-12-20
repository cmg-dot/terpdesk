"use client";

import { useCallback, useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { getTourContext } from "@/app/actions/onboardingTour";
import { CLOSED_TOUR_CONTEXT, markTourSeen, openingTour } from "@/lib/onboardingTour";
import type { TourContext } from "@/lib/onboardingTour";

/** The browser's storage, or null where reading it throws (blocked site data). */
const tourStorage = (): Storage | null => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};

/**
 * Whether the onboarding tour is open on Home, which step it is on, and whether its last step may mention Pro. It opens once per
 * page load, as `openingTour` decides; ?tour=1 is then taken out of the address so a refresh does not replay it. Closing marks it seen.
 */
export function useOnboardingTour() {
  const { data } = useSession();
  const userId = data?.user?.id;
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);
  const [context, setContext] = useState<TourContext>(CLOSED_TOUR_CONTEXT);

  useEffect(() => {
    if (!userId) return;
    let live = true;
    void openingTour({ search: window.location.search, userId, storage: tourStorage(), load: getTourContext }).then((result) => {
      if (!live) return;
      if (result.clearQuery) {
        const url = new URL(window.location.href);
        url.searchParams.delete("tour");
        window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
      }
      if (!result.start) return;
      setContext(result.context);
      setIndex(0);
      setOpen(true);
    });
    return () => {
      live = false;
    };
  }, [userId]);

  const close = useCallback(() => {
    if (userId) markTourSeen(tourStorage(), userId);
    setOpen(false);
  }, [userId]);

  return { open, index, setIndex, context, close };
}
