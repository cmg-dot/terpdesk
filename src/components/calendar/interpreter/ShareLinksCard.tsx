"use client";

import { Share2 } from "lucide-react";
import { ShareLinksBody } from "@/components/calendar/interpreter/ShareLinksBody";
import { lockedOf } from "@/components/subscription/ProContext";
import { ProNotice } from "@/components/subscription/ProNotice";
import { useProView } from "@/hooks/useProView";
import { useShareLinks } from "@/hooks/useShareLinks";

/**
 * "Share your open times": up to five private links that show someone outside the app when the interpreter is open for the next four
 * weeks, and nothing about jobs or busy time. Each address is shown once; each link can be revoked on its own.
 */
export function ShareLinksCard({ refreshKey }: { refreshKey: number }) {
  const links = useShareLinks(refreshKey);
  const pro = useProView();
  return (
    <section id="share-links" aria-labelledby="share-links-title" data-share-links="" className="mt-12 scroll-mt-6 space-y-4 rounded-2xl border border-gray-200 bg-white p-5 sm:p-6">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--tint)]"><Share2 className="h-5 w-5 text-[var(--forest)]" aria-hidden="true" /></span>
        <div className="min-w-0">
          <h2 id="share-links-title" className="text-lg font-semibold text-[var(--ink)]">Share your open times</h2>
          <p className="mt-1 text-[13px] leading-relaxed text-[var(--sage)]">
            Send a school, agency or client a private link that shows when you are open. It says nothing about your jobs or busy time.
          </p>
        </div>
      </div>
      <ProNotice what="open-times links" pro={pro} />
      <ShareLinksBody {...links} locked={lockedOf(pro)} />
      <p className="border-t border-[var(--banner-edge)] pt-3 text-[12px] leading-relaxed text-[var(--sage)]">
        Anyone with a link can see your open times until it expires or you revoke it, and can pass it on.
      </p>
    </section>
  );
}
