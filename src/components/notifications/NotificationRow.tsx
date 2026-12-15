"use client";

import { AnimatePresence, motion } from "framer-motion";
import { AlertTriangle, ArrowRight, Briefcase, CalendarCheck, CalendarX, Check, Clock, MessageSquare, Users } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { MyNotification } from "@/app/actions/notificationActions";
import { CATEGORY_TONE, ROW_TEXT, actionLabel, categoryOf, relativeTime } from "@/lib/notificationView";
import type { NotificationCategory } from "@/lib/notificationView";

const ICON: Record<NotificationCategory, LucideIcon> = {
  booked: CalendarCheck,
  cancelled: CalendarX,
  attention: AlertTriangle,
  hours: Clock,
  offer: Briefcase,
  message: MessageSquare,
  system: Users,
};

interface Props {
  item: MyNotification;
  now: Date;
  onOpen: (item: MyNotification) => void;
  onMarkRead: (item: MyNotification) => void;
}

/**
 * One notice in the bell: a tinted category badge, the title and how long ago, two lines of the message, and where it opens. The row
 * is one button (open it); an unread notice also has a separate Mark as read button beside it (never nested inside), shown on hover
 * or focus where there is a pointer and always on touch screens.
 */
export function NotificationRow({ item, now, onOpen, onMarkRead }: Props) {
  const category = categoryOf(item);
  const Icon = ICON[category];
  const label = actionLabel(item.href);
  const unread = !item.isRead;
  return (
    <motion.li layout="position" exit={{ opacity: 0, x: 24, transition: { duration: 0.18 } }} className="group relative border-b border-gray-100 last:border-b-0">
      <button
        type="button"
        onClick={() => onOpen(item)}
        className={`flex w-full items-start gap-3 py-3.5 pl-4 pr-11 text-left transition-colors duration-300 hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--forest)] ${unread ? "bg-[var(--canvas)]" : "bg-white"}`}
      >
        <span data-category={category} className={`relative mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${CATEGORY_TONE[category]}`}>
          <Icon aria-hidden="true" className="h-[18px] w-[18px]" strokeWidth={2} />
          <AnimatePresence initial={false}>
            {unread && (
              <motion.span
                key="dot"
                aria-hidden="true"
                initial={{ scale: 0 }}
                animate={{ scale: 1 }}
                exit={{ scale: 0, opacity: 0 }}
                className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full bg-[var(--forest)] ring-2 ring-[var(--canvas)]"
              />
            )}
          </AnimatePresence>
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex items-baseline justify-between gap-3">
            <span className={`min-w-0 break-words text-sm ${unread ? `font-semibold ${ROW_TEXT.title}` : `font-medium ${ROW_TEXT.titleRead}`}`}>
              {unread && <span className="sr-only">Unread: </span>}
              {item.title}
            </span>
            <time dateTime={item.createdAt} className={`shrink-0 text-xs tabular-nums ${ROW_TEXT.meta}`}>
              {relativeTime(item.createdAt, now)}
            </time>
          </span>
          <span className={`line-clamp-2 break-words text-[13px] leading-snug ${ROW_TEXT.body}`}>{item.message}</span>
          {label && (
            <span className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent-text)]">
              {label}
              <ArrowRight aria-hidden="true" className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
            </span>
          )}
        </span>
      </button>
      {unread && (
        <button
          type="button"
          onClick={() => onMarkRead(item)}
          aria-label={`Mark as read: ${item.title}`}
          title="Mark as read"
          className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-gray-600 transition hover:bg-gray-200 hover:text-gray-900 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--forest)] group-focus-within:opacity-100 group-hover:opacity-100 [@media(hover:hover)]:opacity-0"
        >
          <Check aria-hidden="true" className="h-4 w-4" strokeWidth={2.25} />
        </button>
      )}
    </motion.li>
  );
}
