import Link from "next/link";
import { ArrowRight, LayoutDashboard } from "lucide-react";

/** Settings > Platform, for the platform owners only (PlatformSettingsSection decides): the way into /platform. */
export function PlatformCard() {
  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-5 sm:p-6" data-platform-card="">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--tint)] text-[var(--tint-ink)]">
            <LayoutDashboard className="h-[18px] w-[18px]" strokeWidth={1.75} />
          </span>
          <div className="min-w-0">
            <h3 className="text-[15px] font-semibold text-[var(--ink)]">Platform panel</h3>
            <p className="mt-0.5 text-[13px] text-[var(--sage)]">Accounts, subscriptions and system health across terpDESK. Only platform owners see this.</p>
          </div>
        </div>
        <Link
          href="/platform"
          className="group inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-full bg-[var(--forest)] px-5 text-sm font-medium text-white transition-colors hover:bg-[var(--forest-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--forest)] focus-visible:ring-offset-2"
        >
          Open Platform
          <ArrowRight aria-hidden="true" className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5" />
        </Link>
      </div>
    </div>
  );
}
