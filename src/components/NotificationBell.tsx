"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import { Bell } from "lucide-react";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { getMyNotifications, markAllNotificationsRead, markNotificationRead } from "@/app/actions/notificationActions";
import type { MyNotification } from "@/app/actions/notificationActions";
import { NotificationPanel } from "@/components/notifications/NotificationPanel";
import { usePulseChange } from "@/hooks/usePulse";
import type { NotificationFilter } from "@/lib/notificationView";
import { announceNoticesClosed, closeNotices, onNoticesClosed } from "@/lib/noticeSync";

/** How long "All marked as read" stays in the header after the click. */
const MARKED_ALL_MS = 2000;

/** Global bell: the signed-in user's rows from the `notifications` table (the server scopes them to the session). */
export function NotificationBell() {
  const { status } = useSession();
  const [isOpen, setIsOpen] = useState(false);
  const [items, setItems] = useState<MyNotification[]>([]);
  const [filter, setFilter] = useState<NotificationFilter>("all");
  const [justMarkedAll, setJustMarkedAll] = useState(false);
  const router = useRouter();
  const menuRef = useRef<HTMLDivElement>(null);
  // Phones: where the panel starts (just under the header, whatever its height). null = the 4.5rem fallback.
  const [panelTop, setPanelTop] = useState<number | null>(null);

  const refresh = useCallback(async () => {
    try {
      setItems(await getMyNotifications());
    } catch {
      // Signed out or a transient error: keep what is shown.
    }
  }, []);

  // Load on sign-in; after that the 15-second pulse (hooks/usePulse.ts, also on focus) says when there is something new to read.
  useEffect(() => {
    if (status === "authenticated") refresh();
  }, [status, refresh]);
  usePulseChange(() => void refresh());

  // Close when clicking outside, or on Escape.
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) setIsOpen(false);
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setIsOpen(false);
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKey);
    };
  }, []);

  // Closed on a banner or the pop-up: read here too, at once (lib/noticeSync.ts).
  useEffect(() => onNoticesClosed((closed) => {
    setItems((prev) => prev.map((n) => (closed === "all" || closed.includes(n.id) ? { ...n, isRead: true } : n)));
  }), []);

  useEffect(() => {
    if (!justMarkedAll) return;
    const t = window.setTimeout(() => setJustMarkedAll(false), MARKED_ALL_MS);
    return () => window.clearTimeout(t);
  }, [justMarkedAll]);

  const unreadCount = items.filter((n) => !n.isRead).length;

  const markRead = (item: MyNotification) => {
    if (!item.isRead) {
      setItems((prev) => prev.map((n) => (n.id === item.id ? { ...n, isRead: true } : n)));
      void markNotificationRead(item.id).then((ok) => {
        if (!ok) refresh();
      });
    }
    // Read means done: off the banner and the pop-up too (the server closed it on the banner as well).
    announceNoticesClosed([item.id]);
  };

  const handleOpen = (item: MyNotification) => {
    setIsOpen(false);
    markRead(item);
    if (item.href) router.push(item.href);
  };

  const handleMarkAll = async () => {
    setItems((prev) => prev.map((n) => ({ ...n, isRead: true })));
    setJustMarkedAll(true);
    // The write first, then the tab's banners and pop-ups (lib/noticeSync.ts closeNotices).
    if (!(await closeNotices("all", () => markAllNotificationsRead()))) refresh();
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="relative" ref={menuRef}>
        <button
          className="relative -mx-3 -mb-3 -mt-2 p-3 text-slate-600 hover:text-slate-800"
          // The agency banner's "+N more" opens the bell through this.
          data-notification-bell=""
          aria-expanded={isOpen}
          onClick={() => {
            if (!isOpen) {
              refresh();
              const header = menuRef.current?.closest("header");
              if (header) setPanelTop(Math.round(header.getBoundingClientRect().bottom) + 8);
            }
            setIsOpen(!isOpen);
          }}
          aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : "Notifications"}
        >
          <Bell className="h-5 w-5" />
          {unreadCount > 0 && (
            <span className="absolute right-0.5 top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[#9E3929] px-1 text-xs font-bold leading-none text-white">
              {unreadCount > 99 ? "99+" : unreadCount}
            </span>
          )}
        </button>

        <AnimatePresence>
          {isOpen && (
            // Phones: a panel pinned 12px from both screen edges, starting 8px under the header (measured when it opens), so
            // it can never run off-screen and always lines up with the header. 640px and up: the bell-anchored dropdown,
            // roomier (400px) and capped to the viewport.
            <motion.div
              key="panel"
              data-notification-panel=""
              initial={{ opacity: 0, y: -6, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -6, scale: 0.98, transition: { duration: 0.12 } }}
              transition={{ duration: 0.18, ease: [0.2, 0, 0, 1] }}
              style={panelTop === null ? undefined : ({ "--bell-top": `${panelTop}px` } as React.CSSProperties)}
              className="fixed inset-x-3 top-[var(--bell-top,4.5rem)] z-50 flex max-h-[min(30rem,calc(100dvh-var(--bell-top,4.5rem)-5rem))] origin-top-right flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-xl sm:absolute sm:inset-x-auto sm:right-0 sm:top-auto sm:mt-2 sm:w-[400px] sm:max-w-[calc(100vw-2rem)] sm:max-h-[30rem]"
            >
              <NotificationPanel
                items={items}
                filter={filter}
                onFilter={setFilter}
                now={new Date()}
                onOpen={handleOpen}
                onMarkRead={markRead}
                onMarkAll={handleMarkAll}
                justMarkedAll={justMarkedAll}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
}
