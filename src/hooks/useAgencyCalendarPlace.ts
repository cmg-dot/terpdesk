"use client";

import { useEffect, useState } from "react";
import type { CalendarNavigation } from "@/hooks/useCalendarNavigation";
import { AGENCY_CALENDAR_PLACE_KEY, agencyCalendarAddress, placeToRestore, readSavedPlace, savedPlaceText } from "@/lib/agencyCalendarPlace";
import type { CalendarPlace } from "@/lib/agencyCalendarPlace";
import type { CalendarView } from "@/lib/calendarNav";

const readStored = (): CalendarPlace | null => {
  try {
    return typeof window === "undefined" ? null : readSavedPlace(window.sessionStorage.getItem(AGENCY_CALENDAR_PLACE_KEY));
  } catch {
    return null;
  }
};

/**
 * Keeps the agency calendar where it was left (see lib/agencyCalendarPlace): every move is written to the address (replaced, never
 * pushed, so Back still leaves the calendar) and to this tab's session storage; a bare /calendar goes back to the saved place once.
 */
export function useAgencyCalendarPlace(nav: CalendarNavigation, address: { dateKey: string | null; view: CalendarView | null }): void {
  // Read before the first save below overwrites it. Never rendered, so the server's null cannot cause a hydration mismatch.
  const [saved] = useState(readStored);
  const { dateKey, view, goToDate, setView } = nav;

  useEffect(() => {
    const place = placeToRestore(address, saved);
    if (!place) return;
    goToDate(place.dateKey);
    // After the move, so the calendar arrives without the month slide.
    setView(place.view);
  }, [address, saved, goToDate, setView]);

  useEffect(() => {
    window.history.replaceState(window.history.state, "", agencyCalendarAddress(dateKey, view));
    try {
      window.sessionStorage.setItem(AGENCY_CALENDAR_PLACE_KEY, savedPlaceText(dateKey, view));
    } catch {
      // Storage blocked (a private window): the address still keeps the place for Back.
    }
  }, [dateKey, view]);
}
