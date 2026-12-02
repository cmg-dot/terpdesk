"use client";

import { useState } from "react";
import { CHECKOUT_PROBLEMS, upgradeCopy } from "@/lib/subscription/copy";
import type { ProView } from "@/lib/subscription/entitlement";

type Path = "checkout" | "portal";

const SOLID = "inline-flex min-h-11 items-center justify-center rounded-full bg-[var(--forest)] px-6 text-[14px] font-medium text-white transition-colors hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--forest)] disabled:opacity-60";
const OUTLINE = "inline-flex min-h-11 items-center justify-center rounded-full border border-[var(--banner-edge)] bg-white px-6 text-[14px] font-medium text-[var(--ink)] transition-colors hover:bg-[var(--surface)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--forest)] disabled:opacity-60";

/**
 * The /upgrade page's card: where the interpreter stands, and the one or two things they can do. Upgrade and Manage billing ask the server
 * for a Stripe address and go there; card details are only ever typed on Stripe's own pages. After a Checkout it confirms rather than
 * claims Pro, because only Stripe's message to the webhook makes someone a subscriber.
 */
export function UpgradePanel({ pro, status }: { pro: ProView; status: "success" | "cancelled" | null }) {
  const copy = upgradeCopy(pro, status);
  const [busy, setBusy] = useState<Path | null>(null);
  const [error, setError] = useState<string | null>(null);
  const confirming = status === "success" && !copy.showManage && pro.enforced;

  const go = async (path: Path) => {
    setBusy(path);
    setError(null);
    try {
      const response = await fetch(`/api/subscription/${path}`, { method: "POST" });
      const body = (await response.json()) as { url?: string; error?: string };
      if (response.ok && body.url) {
        window.location.assign(body.url);
        return;
      }
      setError(body.error ?? CHECKOUT_PROBLEMS.failed);
    } catch {
      setError(CHECKOUT_PROBLEMS.failed);
    }
    setBusy(null);
  };

  return (
    <section aria-labelledby="upgrade-title" data-upgrade="" className="space-y-4 rounded-2xl border border-gray-200 bg-white p-5 sm:p-6">
      <h2 id="upgrade-title" className="text-lg font-semibold text-[var(--ink)]">{copy.heading}</h2>
      <div className="space-y-2 text-[14px] leading-relaxed text-[var(--sage)]">
        {copy.lines.map((line) => (
          <p key={line}>{line}</p>
        ))}
      </div>
      <div className="flex flex-wrap gap-3">
        {copy.showUpgrade && (
          <button type="button" disabled={busy !== null} onClick={() => void go("checkout")} className={SOLID}>
            {busy === "checkout" ? "Opening..." : "Upgrade to Interpreter Pro"}
          </button>
        )}
        {copy.showManage && (
          <button type="button" disabled={busy !== null} onClick={() => void go("portal")} className={copy.showUpgrade ? OUTLINE : SOLID}>
            {busy === "portal" ? "Opening..." : "Manage billing"}
          </button>
        )}
        {confirming && (
          <button type="button" onClick={() => window.location.reload()} className={OUTLINE}>
            Check again
          </button>
        )}
      </div>
      {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-[13px] font-medium text-red-800">{error}</p>}
    </section>
  );
}
