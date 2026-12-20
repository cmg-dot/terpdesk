import type { MascotMood } from "@/lib/mascotPoses";
import type { ProView } from "@/lib/subscription/entitlement";
import { AGENCY_FREE } from "@/lib/subscription/copy";

/**
 * The interpreter onboarding tour (docs/superpowers/specs/2026-12-21-interpreter-onboarding-tour-design.md): who it starts for, what
 * the browser remembers, and every word it says. Pure: safe to import from client components. No prices, no em dashes.
 */

/** Logins created from this moment (2026-12-20 00:00 Pacific, the day it was built) see the tour on their first visit to Home. */
export const TOUR_RELEASED_AT = new Date("2026-12-20T08:00:00.000Z");
export const TOUR_REPLAY_HREF = "/interpreter-home?tour=1";

export type TourTarget = "offers" | "nav-jobs" | "nav-calendar" | "nav-settings";

export interface TourStep {
  id: string;
  /** The `data-tour` marker to spotlight; null for a centered card. */
  target: TourTarget | null;
  title: string;
  body: string;
  /** The sign-in owl's pose for this stop (lib/mascotPoses.ts): only its friendly ones, never the password or code poses. */
  mood: MascotMood;
  pro?: { text: string; label: string; href: "/upgrade" };
}

export interface TourContext {
  newLogin: boolean;
  proNudge: boolean;
}

export const CLOSED_TOUR_CONTEXT: TourContext = { newLogin: false, proNudge: false };

export function isNewLogin(createdAt: Date | null | undefined, releasedAt: Date = TOUR_RELEASED_AT): boolean {
  return createdAt instanceof Date && !Number.isNaN(createdAt.getTime()) && createdAt.getTime() >= releasedAt.getTime();
}

/** Only where Pro is switched on, and only for someone on the free tier (never during a trial or a subscription). */
export const showProNudge = (view: Pick<ProView, "enforced" | "state">): boolean => view.enforced && view.state === "free";

export const tourRequested = (search: string): boolean => new URLSearchParams(search).get("tour") === "1";

export function tourStart(input: { requested: boolean; newLogin: boolean; seen: boolean }): "replay" | "auto" | null {
  if (input.requested) return "replay";
  return input.newLogin && !input.seen ? "auto" : null;
}

type TourStorage = Pick<Storage, "getItem" | "setItem">;

export const tourSeenKey = (userId: string): string => `terpdesk.tour.v1:${userId}`;

/** Blocked or missing storage reads as not seen; neither call ever throws. */
export function readTourSeen(storage: TourStorage | null | undefined, userId: string): boolean {
  try {
    return storage?.getItem(tourSeenKey(userId)) === "1";
  } catch {
    return false;
  }
}

export function markTourSeen(storage: TourStorage | null | undefined, userId: string): void {
  try {
    storage?.setItem(tourSeenKey(userId), "1");
  } catch {
    // Private windows and blocked site data: the tour may show again, nothing breaks.
  }
}

/**
 * What Home does as it opens. Someone who has seen the tour (and did not ask for it) costs no server call. An older login that will
 * never auto-start is marked too, so it is not asked about again. `load` is getTourContext; its failure answers no and no.
 */
export async function openingTour(input: {
  search: string;
  userId: string;
  storage: TourStorage | null | undefined;
  load: () => Promise<TourContext>;
}): Promise<{ start: "replay" | "auto" | null; context: TourContext; clearQuery: boolean }> {
  const requested = tourRequested(input.search);
  if (!requested && readTourSeen(input.storage, input.userId)) return { start: null, context: CLOSED_TOUR_CONTEXT, clearQuery: false };
  const context = await input.load().catch(() => CLOSED_TOUR_CONTEXT);
  const start = tourStart({ requested, newLogin: context.newLogin, seen: false });
  if (!start) markTourSeen(input.storage, input.userId);
  return { start, context, clearQuery: requested };
}

export const firstNameOf = (name: string | null | undefined): string => (name ?? "").trim().split(/\s+/)[0] ?? "";

export const PRO_NUDGE = {
  text: "Want more? Interpreter Pro adds invoices, a glossary, CEU renewals, a calendar feed and open-times links.",
  label: "See Interpreter Pro",
  href: "/upgrade",
} as const;

export function tourSteps({ firstName, proNudge }: { firstName: string; proNudge: boolean }): TourStep[] {
  return [
    {
      id: "welcome",
      target: null,
      title: firstName ? `Welcome to terpDESK, ${firstName}!` : "Welcome to terpDESK!",
      body: `I'll show you around in four quick stops. ${AGENCY_FREE}`,
      mood: "idle",
    },
    {
      id: "offers",
      target: "offers",
      title: "Your offers",
      body: "New requests from your agencies show up here. Accept or decline them right from Home.",
      mood: "wrongPortal",
    },
    {
      id: "jobs",
      target: "nav-jobs",
      title: "Jobs",
      body: "Open your booked jobs, submit your hours, and reach the ODHH Verification Form for State jobs. Hours reminders stop once your hours are in.",
      mood: "email",
    },
    {
      id: "calendar",
      target: "nav-calendar",
      title: "Calendar",
      body: "Switch between month, week and day, and block off time you are not available. A billable cancellation stays on in gray, marked Cancelled · billable.",
      mood: "email",
    },
    {
      id: "settings",
      target: "nav-settings",
      title: "You're all set!",
      body: "Settings is where you change how terpDESK looks, choose which agencies may book you directly, see the emails you get, and replay this tour any time.",
      mood: "success",
      ...(proNudge ? { pro: { ...PRO_NUDGE } } : {}),
    },
  ];
}
