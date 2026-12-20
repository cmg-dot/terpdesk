import { Briefcase, Building, Calendar, ClipboardList, FileText, Home, Navigation, Settings, ShieldCheck, User } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { ConfidentialityStatus } from "@/lib/confidentiality/rules";
import type { TourTarget } from "@/lib/onboardingTour";

/**
 * The interpreter workspace's navigation, in one place (agencyNav.ts is the agency's). The desktop sidebar and the mobile menu list
 * every item; the bottom bar on phones keeps its five. Pure data plus one test for "is this the page I am on".
 */
export interface InterpreterNavItem {
  href: string;
  label: string;
  Icon: LucideIcon;
  /** Home is active only on its own path; every other item is active on its path and anything below it. */
  exact?: boolean;
  /** The onboarding tour's `data-tour` marker (lib/onboardingTour.ts), on the sidebar, the menu and the bottom bar. */
  tour?: TourTarget;
}

export const INTERPRETER_NAV: readonly InterpreterNavItem[] = [
  { href: "/interpreter-home", label: "Home", Icon: Home, exact: true },
  { href: "/jobs", label: "Jobs", Icon: Briefcase, tour: "nav-jobs" },
  { href: "/interpreter-calendar", label: "Calendar", Icon: Calendar, tour: "nav-calendar" },
  { href: "/mileage", label: "Mileage", Icon: Navigation },
  { href: "/my-work", label: "My work", Icon: ClipboardList },
  { href: "/prep", label: "Prep", Icon: FileText },
  { href: "/agencies", label: "Agencies", Icon: Building },
  { href: "/confidentiality", label: "Confidentiality", Icon: ShieldCheck },
  { href: "/profile", label: "My Profile", Icon: User },
  { href: "/interpreter-settings", label: "Settings", Icon: Settings, tour: "nav-settings" },
];

/** The five items on the phone's bottom bar (a subset of the list above). */
export const INTERPRETER_BOTTOM_NAV: readonly InterpreterNavItem[] = INTERPRETER_NAV.filter((item) =>
  ["/interpreter-home", "/jobs", "/interpreter-calendar", "/mileage", "/interpreter-settings"].includes(item.href),
);

export interface NavBadge {
  label: "Due" | "Overdue" | "Signed";
  tone: "due" | "overdue" | "signed";
}

/** The Confidentiality item's pill; null (item hidden) while loading, when nothing is published, or without migration 0024. */
export function confidentialityNavBadge(status: ConfidentialityStatus | null): NavBadge | null {
  if (status === "signed") return { label: "Signed", tone: "signed" };
  if (status === "overdue") return { label: "Overdue", tone: "overdue" };
  if (status === "due") return { label: "Due", tone: "due" };
  return null;
}

/** The sidebar and menu list: every item, with Confidentiality only once there is an agreement to show. */
export const interpreterNavFor = (status: ConfidentialityStatus | null): readonly InterpreterNavItem[] =>
  confidentialityNavBadge(status) ? INTERPRETER_NAV : INTERPRETER_NAV.filter((item) => item.href !== "/confidentiality");

export const isNavActive =(pathname: string, item: InterpreterNavItem): boolean =>
  item.exact ? pathname === item.href : pathname.startsWith(item.href);
