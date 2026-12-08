import { NextResponse } from "next/server";
import { UNAUTHORIZED, requireInterpreter } from "@/lib/auth/guards";
import { isUuid } from "@/lib/invoicing/guard";
import { signoffImage } from "@/lib/signoffs/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const notFound = () => new NextResponse(null, { status: 404, headers: { "Cache-Control": "private, no-store" } });

/**
 * GET /api/my-work/signoffs/[kind]/[id]/[who]: one picture of the signed-in interpreter's own sign-off, for the screen (the PDF reads them on
 * the server). `kind` is "job" (by personal job id) or "line" (a copy frozen on a sent invoice line, by line id); `who` is "signer" or
 * "interpreter". The interpreter id comes from the session only. Anything else, someone else's, or a database without sign-offs: the same
 * bare 404, so ids cannot be probed. Never cached.
 */
export async function GET(_req: Request, { params }: { params: { kind: string; id: string; who: string } }) {
  let own;
  try {
    own = await requireInterpreter();
  } catch (err) {
    const signedOut = err instanceof Error && err.message === UNAUTHORIZED;
    return new NextResponse(null, { status: signedOut ? 401 : 403, headers: { "Cache-Control": "no-store" } });
  }
  const { kind, id, who } = params;
  if ((kind !== "job" && kind !== "line") || (who !== "signer" && who !== "interpreter") || !isUuid(id)) return notFound();
  const bytes = await signoffImage(own.interpreterId, kind, id, who);
  if (!bytes || bytes.length === 0) return notFound();
  return new NextResponse(new Uint8Array(bytes), {
    status: 200,
    headers: { "Content-Type": "image/png", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer" },
  });
}
