/**
 * PLATFORM_ADMIN_EMAILS (comma-separated), matched trimmed and case-insensitively. Pure and edge-safe: the middleware uses it as the
 * first gate (on the cookie's email), and lib/platform/access.ts as the real one (on the login's current email in the database).
 */
export function isPlatformAdminEmail(email: string | null | undefined, raw: string | undefined = process.env.PLATFORM_ADMIN_EMAILS): boolean {
  const wanted = email?.trim().toLowerCase();
  if (!wanted) return false;
  return (raw ?? "").split(",").some((entry) => entry.trim().toLowerCase() === wanted);
}

export const isPlatformPath = (pathname: string): boolean => pathname === "/platform" || pathname.startsWith("/platform/");
