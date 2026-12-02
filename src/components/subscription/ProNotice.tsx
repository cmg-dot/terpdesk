import Link from "next/link";
import { usePro } from "@/components/subscription/ProContext";
import { LOCKED_NOTICE, LOCKED_TITLE, UPGRADE_LINK_TEXT, daysLeftNote } from "@/lib/subscription/copy";
import type { ProWhat } from "@/lib/subscription/copy";
import type { ProView } from "@/lib/subscription/entitlement";

const LAST_DAYS = 7;

/**
 * The line above a Pro screen. A lapsed interpreter reads that their records are kept and what stopped, with a link to upgrade; someone in the
 * last week of the trial reads how many days are left. Everyone else (subscribed, early in the trial, Pro not switched on) sees nothing.
 * It takes the view from the page's provider unless one is passed.
 */
export function ProNotice({ what, pro }: { what: ProWhat; pro?: ProView | null }) {
  const fromPage = usePro();
  const view = pro ?? fromPage;
  if (!view || !view.enforced) return null;
  if (!view.canUsePro) {
    return (
      <div role="status" data-pro-notice="locked" className="space-y-1.5 rounded-2xl border border-[var(--banner-edge)] bg-[var(--tint)] px-4 py-3 text-[13px] leading-relaxed text-[var(--tint-ink)]">
        <p className="font-semibold">{LOCKED_TITLE}</p>
        <p>{LOCKED_NOTICE[what]}</p>
        <Link href="/upgrade" className="inline-flex min-h-11 items-center rounded-full bg-[var(--forest)] px-5 text-[14px] font-medium text-white hover:opacity-90 sm:min-h-10">
          {UPGRADE_LINK_TEXT}
        </Link>
      </div>
    );
  }
  if (view.state === "trialing" && view.trialDaysLeft !== null && view.trialDaysLeft <= LAST_DAYS) {
    return (
      <p data-pro-notice="days" className="text-[13px] text-[var(--sage)]">
        {daysLeftNote(view.trialDaysLeft)}{" "}
        <Link href="/upgrade" className="font-medium text-[var(--forest)] underline">See Interpreter Pro</Link>
      </p>
    );
  }
  return null;
}
