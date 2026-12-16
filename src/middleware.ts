import { getToken } from "next-auth/jwt";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getAuthSecret } from "@/lib/auth/secret";
import { idleLoginPath, isIdleExpired, isIdleRole } from "@/lib/auth/idle";
import { isLandingPreview } from "@/lib/marketing/preview";
import { homePathForRole, isAppRole, loginPathForRole, requiredRoleForPath } from "@/lib/auth/routes";
import { isPlatformAdminEmail, isPlatformPath } from "@/lib/platform/allowlist";

/** Public entry pages a signed-in user has no reason to see (the portal chooser and both sign-in portals). */
const ENTRY_PATHS = ["/", "/login", "/login/agency", "/login/interpreter", "/signup/interpreter"];

export async function middleware(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  // The old sign-up address: a real redirect, so it works for browsers and for anything that does not run scripts. 308 keeps the method.
  if (pathname === "/register") return NextResponse.redirect(new URL(`/signup/interpreter${search}`, req.url), 308);
  // The platform panel: never a sign-in redirect (that would reveal it). Anyone without a listed email in an active session is rewritten
  // to a page that does not exist, for the app's own 404 with a 404 status. The page re-checks the email in the database.
  if (isPlatformPath(pathname)) {
    const token = await getToken({ req, secret: getAuthSecret() });
    if (token && !isIdleExpired(token) && isPlatformAdminEmail(token.email)) return NextResponse.next();
    return NextResponse.rewrite(new URL("/_not-found-platform", req.url));
  }
  const isEntryPage = ENTRY_PATHS.includes(pathname);
  const requiredRole = requiredRoleForPath(pathname);
  if (!requiredRole && !isEntryPage) return NextResponse.next();

  const token = await getToken({ req, secret: getAuthSecret() });
  // A login (either portal) idle past the limit counts as signed out everywhere, so the entry pages below do not bounce it back in.
  const idle = isIdleExpired(token);
  const tokenRole = token?.role;
  const role = !idle && isAppRole(tokenRole) ? tokenRole : null;

  if (isEntryPage) {
    if (!role) return NextResponse.next();
    // The landing page's reviewer preview (/?preview=1): a signed-in visitor may read the page. Nothing else is let through.
    if (isLandingPreview(pathname, search)) return NextResponse.next();
    // Already signed in: skip the landing/login page. Honour a same-site callback only if this role may open it.
    const callback = req.nextUrl.searchParams.get("callbackUrl");
    const target =
      callback && callback.startsWith("/") && !callback.startsWith("//") && requiredRoleForPath(callback.split("?")[0]) === role
        ? callback
        : homePathForRole(role);
    return NextResponse.redirect(new URL(target, req.url));
  }

  if (!requiredRole || role === requiredRole) return NextResponse.next();

  if (role) {
    // Signed in, but this is the other role's area (e.g. an interpreter typing /dashboard): no access. They are sent
    // to their own workspace, never into the other one.
    return NextResponse.redirect(new URL(homePathForRole(role), req.url));
  }

  // Idle sign-out (30 minutes, agency staff and interpreters alike): the login's own portal sign-in with the reason, remembering
  // where they were.
  if (idle && isIdleRole(tokenRole)) return NextResponse.redirect(new URL(idleLoginPath(`${pathname}${search}`, tokenRole), req.url));

  // Not signed in: the sign-in portal for the area they were headed to, remembering where that was.
  const loginUrl = new URL(loginPathForRole(requiredRole), req.url);
  loginUrl.searchParams.set("callbackUrl", `${pathname}${search}`);
  return NextResponse.redirect(loginUrl);
}

// Static literals are required here. Keep in sync with AGENCY_PREFIXES / INTERPRETER_PREFIXES in lib/auth/routes.ts.
export const config = {
  matcher: [
    "/",
    "/login",
    "/login/agency",
    "/login/interpreter",
    "/signup/interpreter",
    "/register",
    "/dashboard/:path*",
    "/requests/:path*",
    "/calendar/:path*",
    "/clients/:path*",
    "/interpreters/:path*",
    "/billing/:path*",
    "/settings/:path*",
    "/hours-review/:path*",
    "/website-requests/:path*",
    "/inbox/:path*",
    "/admin/:path*",
    "/jobs/:path*",
    "/interpreter-home/:path*",
    "/interpreter-calendar/:path*",
    "/interpreter-settings/:path*",
    "/agencies/:path*",
    "/profile/:path*",
    "/prep/:path*",
    "/mileage/:path*",
    "/my-work/:path*",
    "/upgrade/:path*",
    "/confidentiality/:path*",
    "/platform",
    "/platform/:path*",
  ],
};
