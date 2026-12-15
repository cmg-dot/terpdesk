"use client";

import { useId } from "react";
import { AnimatePresence, LayoutGroup, motion } from "framer-motion";
import { BellOff, Check, CheckCheck } from "lucide-react";
import type { MyNotification } from "@/app/actions/notificationActions";
import { NotificationRow } from "@/components/notifications/NotificationRow";
import { CATEGORY_TONE, filterNotifications } from "@/lib/notificationView";
import type { NotificationFilter } from "@/lib/notificationView";

const SPRING = { type: "spring", stiffness: 520, damping: 40, mass: 0.8 } as const;
const TABS: { id: NotificationFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "unread", label: "Unread" },
];

interface Props {
  items: MyNotification[];
  filter: NotificationFilter;
  onFilter: (filter: NotificationFilter) => void;
  now: Date;
  onOpen: (item: MyNotification) => void;
  onMarkRead: (item: MyNotification) => void;
  onMarkAll: () => void;
  /** True for a moment after Mark all as read, to say it worked. */
  justMarkedAll: boolean;
}

/** The bell's popover body: the header with the unread count and Mark all as read, the All / Unread tabs, and the list. */
export function NotificationPanel({ items, filter, onFilter, now, onOpen, onMarkRead, onMarkAll, justMarkedAll }: Props) {
  const id = useId();
  const unread = items.filter((n) => !n.isRead).length;
  const shown = filterNotifications(items, filter);
  return (
    <>
      <div className="border-b border-gray-100 px-4 pb-3 pt-3.5">
        <div className="flex min-h-7 items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <h3 className="text-[15px] font-semibold tracking-tight text-gray-900">Notifications</h3>
            {unread > 0 && (
              <span className="rounded-full bg-[#9E3929] px-2 py-0.5 text-xs font-bold tabular-nums leading-none text-white">{unread > 99 ? "99+" : unread}</span>
            )}
          </div>
          <span aria-live="polite">
            {justMarkedAll ? (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent-text)]">
                <Check aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={2.5} />
                All marked as read
              </span>
            ) : (
              unread > 0 && (
                <button type="button" onClick={onMarkAll} className="rounded text-xs font-medium text-[var(--accent-text)] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--forest)]">
                  Mark all as read
                </button>
              )
            )}
          </span>
        </div>
        <LayoutGroup id={id}>
          <div role="tablist" aria-label="Show" className="mt-3 inline-grid grid-cols-2 gap-1 rounded-full border border-gray-200 bg-[var(--canvas)] p-1">
            {TABS.map((tab) => {
              const on = tab.id === filter;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  id={`${id}-${tab.id}`}
                  aria-selected={on}
                  aria-controls={`${id}-list`}
                  onClick={() => onFilter(tab.id)}
                  className={`relative inline-flex min-h-8 min-w-[84px] items-center justify-center gap-1.5 rounded-full px-3 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--forest)] ${on ? "text-[var(--ink)]" : "text-[var(--sage)] hover:text-[var(--ink)]"}`}
                >
                  {on && <motion.span data-tab-pill="" layoutId="notification-tab" transition={SPRING} aria-hidden="true" className="absolute inset-0 rounded-full bg-white shadow-sm" />}
                  <span className="relative">{tab.label}</span>
                  {tab.id === "unread" && unread > 0 && <span className="relative text-xs tabular-nums text-[var(--sage)]">{unread}</span>}
                </button>
              );
            })}
          </div>
        </LayoutGroup>
      </div>

      <div id={`${id}-list`} role="tabpanel" aria-labelledby={`${id}-${filter}`} className="slim-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain">
        {shown.length === 0 ? (
          <Empty caughtUp={filter === "unread"} />
        ) : (
          <ul className="flex flex-col">
            <AnimatePresence initial={false} mode="popLayout">
              {shown.map((n) => (
                <NotificationRow key={n.id} item={n} now={now} onOpen={onOpen} onMarkRead={onMarkRead} />
              ))}
            </AnimatePresence>
          </ul>
        )}
      </div>
    </>
  );
}

function Empty({ caughtUp }: { caughtUp: boolean }) {
  const Icon = caughtUp ? CheckCheck : BellOff;
  return (
    <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="flex flex-col items-center px-6 py-10 text-center">
      <span className={`flex h-12 w-12 items-center justify-center rounded-2xl ${caughtUp ? CATEGORY_TONE.booked : CATEGORY_TONE.system}`}>
        <Icon aria-hidden="true" className="h-6 w-6" strokeWidth={2} />
      </span>
      <p className="mt-3 text-sm font-semibold text-gray-900">{caughtUp ? "You're all caught up" : "No notifications yet"}</p>
      <p className="mt-1 max-w-[16rem] text-[13px] leading-snug text-gray-600">
        {caughtUp ? "Nothing unread. New notices will show up here." : "Notices about your jobs will show up here."}
      </p>
    </motion.div>
  );
}
