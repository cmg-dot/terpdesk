/**
 * Whether this request is the landing page's reviewer preview: exactly the front page with exactly `preview=1`. A signed-in visitor
 * normally goes straight to their workspace from `/`; the preview lets Christy and the owner read the page while signed in. It changes
 * nothing else: no other address, and no other value, is let through. Pure and Edge-safe (used by the middleware).
 */
export function isLandingPreview(pathname: string, search: string): boolean {
  if (pathname !== "/") return false;
  const values = new URLSearchParams(search).getAll("preview");
  return values.length === 1 && values[0] === "1";
}
