"use client";

import { useCallback, useEffect, useState } from "react";
import { MotionConfig } from "framer-motion";
import { BellOff } from "lucide-react";
import { useRouter } from "next/navigation";
import { getMyNotifications, markNotificationRead } from "@/app/actions/notificationActions";
import type { MyNotification } from "@/app/actions/notificationActions";
import { NotificationRow } from "@/components/notifications/NotificationRow";
import { useMinuteClock } from "@/hooks/useMinuteClock";
import { usePulseChange } from "@/hooks/usePulse";
import { CATEGORY_TONE } from "@/lib/notificationView";
import { announceNoticesClosed, onNoticesClosed } from "@/lib/noticeSync";

const SHOWN = 5;

interface ListProps {
  /** The signed-in interpreter's notices, newest first; null until the first load answers. */
  items: MyNotification[] | null;
  now: Date;
  onOpen: (item: MyNotification) => void;
  onMarkRead: (item: MyNotification) => void;
}

/** The newest five notices, in the bell's own rows. Pure: the card below loads and updates them. */
export function RecentActivityList({ items, now, onOpen, onMarkRead }: ListProps) {
  if (items === null) {
    return (
      <div aria-busy="true" aria-label="Loading recent activity" className="space-y-3 px-5 py-4">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-11 animate-pulse rounded-xl bg-gray-100 motion-reduce:animate-none" />
        ))}
      </div>
    );
  }
  if (items.length === 0) {
    return (
      <div className="flex flex-col items-center px-6 pb-8 pt-4 text-center">
        <span className={`flex h-11 w-11 items-center justify-center rounded-2xl ${CATEGORY_TONE.system}`}>
          <BellOff aria-hidden="true" className="h-5 w-5" strokeWidth={2} />
        </span>
        <p className="mt-3 text-sm font-semibold text-gray-900">No notifications yet</p>
        <p className="mt-1 max-w-[16rem] text-[13px] leading-snug text-gray-600">Offers, bookings and reminders about your jobs will show up here.</p>
      </div>
    );
  }
  return (
    <ul className="flex flex-col border-t border-gray-100">
      {items.slice(0, SHOWN).map((n) => (
        <NotificationRow key={n.id} item={n} now={now} onOpen={onOpen} onMarkRead={onMarkRead} />
      ))}
    </ul>
  );
}

/**
 * Interpreter Home's "Recent activity": the same notices as the bell, loaded the same way (on mount, then whenever the 15-second pulse
 * says something changed). Reading one here reads it in the bell too, and the other way round (lib/noticeSync.ts).
 */
export function RecentActivityCard() {
  const [items, setItems] = useState<MyNotification[] | null>(null);
  const router = useRouter();
  const now = new Date(useMinuteClock());

  const refresh = useCallback(async () => {
    try {
      setItems(await getMyNotifications());
    } catch {
      // A transient error: keep what is shown, or show the empty state rather than loading forever.
      setItems((prev) => prev ?? []);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);
  usePulseChange(() => void refresh());
  useEffect(() => onNoticesClosed((closed) => {
    setItems((prev) => prev && prev.map((n) => (closed === "all" || closed.includes(n.id) ? { ...n, isRead: true } : n)));
  }), []);

  const markRead = (item: MyNotification) => {
    if (!item.isRead) {
      setItems((prev) => prev && prev.map((n) => (n.id === item.id ? { ...n, isRead: true } : n)));
      void markNotificationRead(item.id).then((ok) => {
        if (!ok) void refresh();
      });
    }
    announceNoticesClosed([item.id]);
  };

  const open = (item: MyNotification) => {
    markRead(item);
    if (item.href) router.push(item.href);
  };

  return (
    <MotionConfig reducedMotion="user">
      <section aria-labelledby="recent-activity-heading" className="overflow-hidden rounded-2xl border border-gray-200 bg-white">
        <h2 id="recent-activity-heading" className="px-5 pb-3 pt-5 text-lg font-medium text-[var(--ink)]">
          Recent activity
        </h2>
        <RecentActivityList items={items} now={now} onOpen={open} onMarkRead={markRead} />
      </section>
    </MotionConfig>
  );
}
