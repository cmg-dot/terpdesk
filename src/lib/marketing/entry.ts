import { homePathForRole, isAppRole } from "@/lib/auth/routes";

/** What the front page `/` is for a given visitor, and the small links the page builds. Pure. */

export type LandingDecision = { kind: "redirect"; to: string } | { kind: "page"; workspaceHref: string | null };

export interface VisitorSession {
  role: string | undefined;
  idleExpired?: boolean;
}

/**
 * - The demo deployment keeps its sandbox front door: straight to sign-in.
 * - A signed-out visitor (or one idle past the limit) gets the page.
 * - A signed-in visitor goes to their own workspace, unless they asked for the reviewer preview: then they see the page, with a link back.
 */
export function landingDecision(input: { demoMode: boolean; session: VisitorSession | null; preview: boolean }): LandingDecision {
  if (input.demoMode) return { kind: "redirect", to: "/login" };
  const role = input.session && !input.session.idleExpired && isAppRole(input.session.role) ? input.session.role : null;
  if (!role) return { kind: "page", workspaceHref: null };
  const home = homePathForRole(role);
  return input.preview ? { kind: "page", workspaceHref: home } : { kind: "redirect", to: home };
}

/** `?preview=1`, exactly once (the page's own check; the middleware applies the same rule to let a signed-in visitor through). */
export function previewRequested(searchParams: Record<string, string | string[] | undefined>): boolean {
  return searchParams.preview === "1";
}

/** The demo's address from NEXT_PUBLIC_DEMO_URL: an https address only. Anything else (unset, relative, http, other schemes) means no demo button. */
export function demoHref(raw: string | undefined): string | null {
  const value = (raw ?? "").trim();
  if (!/^https:\/\//i.test(value)) return null;
  try {
    return new URL(value).protocol === "https:" ? value : null;
  } catch {
    return null;
  }
}

/** A dialable link from a US phone number written any way ("253-394-3781"). */
export const telHref = (phone: string): string => `tel:+1${phone.replace(/\D/g, "").slice(-10)}`;

/**
 * Pages that use nothing from the workspace's data and are drawn in the server HTML: the root provider (GlobalContext) draws nothing for
 * any other page until the browser has loaded that data, which would leave these empty for crawlers and for visitors without JavaScript.
 */
export function isServerDrawnPage(pathname: string | null | undefined): boolean {
  if (!pathname) return false;
  return pathname === "/" || pathname === "/terms" || pathname === "/privacy" || pathname.startsWith("/open-times/") && pathname.length > "/open-times/".length;
}
