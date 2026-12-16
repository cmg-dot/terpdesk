import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { homePathForRole } from "@/lib/auth/routes";
import { requirePlatformAdmin } from "@/lib/platform/access";

export const dynamic = "force-dynamic";

/** Behind the guard too, so even a request that gets past the middleware learns nothing from the page title. */
export async function generateMetadata(): Promise<Metadata> {
  await requirePlatformAdmin();
  return { title: "Platform · terpDESK", robots: { index: false, follow: false } };
}

/**
 * The platform panel's own frame, independent of role: it works for an owner signed in with an agency staff login or an interpreter
 * login. Anyone else gets the ordinary 404 (lib/platform/access.ts). Light and dark follow the owner's own appearance setting.
 */
export default async function PlatformLayout({ children }: { children: React.ReactNode }) {
  const admin = await requirePlatformAdmin();
  return (
    <div className="min-h-screen bg-[var(--canvas)]">
      <header className="border-b border-gray-200 bg-white">
        <div className="mx-auto flex min-h-14 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-2">
            <span className="text-[17px] font-semibold tracking-tight text-[var(--ink)]">terpDESK</span>
            <span className="rounded-full bg-[var(--forest)] px-2 py-0.5 text-xs font-semibold text-white">Platform</span>
          </div>
          <div className="flex min-w-0 items-center gap-4">
            <span className="hidden truncate text-[13px] text-gray-600 sm:block">{admin.email}</span>
            <Link href={homePathForRole(admin.role)} className="inline-flex shrink-0 items-center gap-1.5 rounded-full text-[13px] font-medium text-[var(--accent-text)] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--forest)]">
              <ArrowLeft aria-hidden="true" className="h-4 w-4" />
              Back to workspace
            </Link>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">{children}</main>
    </div>
  );
}
