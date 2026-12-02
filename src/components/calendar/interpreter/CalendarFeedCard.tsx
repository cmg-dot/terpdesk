"use client";

import { CalendarCheck } from "lucide-react";
import { CalendarFeedBody } from "@/components/calendar/interpreter/CalendarFeedBody";
import { lockedOf } from "@/components/subscription/ProContext";
import { ProNotice } from "@/components/subscription/ProNotice";
import { useCalendarFeed } from "@/hooks/useCalendarFeed";
import { useProView } from "@/hooks/useProView";

/**
 * "Subscribe in your calendar app": a private link that shows your confirmed agency jobs, personal jobs and busy time in Apple, Google or
 * any calendar app. The card makes the link (shown once), says how much each event shows, when it last synced, and rotates or revokes it.
 * Syncing to an outside calendar app is part of Interpreter Pro; a lapsed interpreter sees the notice and can only revoke.
 */
export function CalendarFeedCard() {
  const feed = useCalendarFeed();
  const pro = useProView();

  return (
    <section id="calendar-feed" aria-labelledby="calendar-feed-title" data-calendar-feed="" className="mt-12 scroll-mt-6 space-y-4 rounded-2xl border border-gray-200 bg-white p-5 sm:p-6">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--tint)]"><CalendarCheck className="h-5 w-5 text-[var(--forest)]" aria-hidden="true" /></span>
        <div className="min-w-0">
          <h2 id="calendar-feed-title" className="text-lg font-semibold text-[var(--ink)]">Subscribe in your calendar app</h2>
          <p className="mt-1 text-[13px] leading-relaxed text-[var(--sage)]">
            A private link that puts your confirmed agency jobs, personal jobs and busy time in Apple Calendar, Google Calendar or any calendar app, from 30 days back to 6 months ahead. Pending offers are not included.
          </p>
        </div>
      </div>

      <ProNotice what="calendar feed" pro={pro} />
      <CalendarFeedBody feed={feed} locked={lockedOf(pro)} />

      <p className="border-t border-[var(--banner-edge)] pt-3 text-[12px] leading-relaxed text-[var(--sage)]">
        Anyone with the link can see your times, so keep it private. Your calendar app fetches it on its own schedule, often every few hours. Events it has already
        downloaded stay in that app until it refreshes or you remove the subscription: rotating or revoking stops future syncs but cannot take back what was already fetched.
      </p>
    </section>
  );
}
