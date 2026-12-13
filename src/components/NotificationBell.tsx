"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { Bell } from "lucide-react";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { getMyNotifications, markAllNotificationsRead, markNotificationRead } from "@/app/actions/notificationActions";
import type { MyNotification } from "@/app/actions/notificationActions";
import { usePulseChange } from "@/hooks/usePulse";
import { announceNoticesClosed, closeNotices, onNoticesClosed } from "@/lib/noticeSync";

/** Global bell: the signed-in user's rows from the `notifications` table (the server scopes them to the session). */
export function NotificationBell() {
  const { status } = useSession();
  const [isOpen, setIsOpen] = useState(false);
  const [items, setItems] = useState<MyNotification[]>([]);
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

  // Close when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) setIsOpen(false);
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Closed on a banner or the pop-up: read here too, at once (lib/noticeSync.ts).
  useEffect(() => onNoticesClosed((closed) => {
    setItems((prev) => prev.map((n) => (closed === "all" || closed.includes(n.id) ? { ...n, isRead: true } : n)));
  }), []);

  const unreadCount = items.filter((n) => !n.isRead).length;

  const handleClick = (item: MyNotification) => {
    setIsOpen(false);
    if (!item.isRead) {
      setItems((prev) => prev.map((n) => (n.id === item.id ? { ...n, isRead: true } : n)));
      void markNotificationRead(item.id).then((ok) => {
        if (!ok) refresh();
      });
    }
    // Read means done: off the banner and the pop-up too (the server closed it on the banner as well).
    announceNoticesClosed([item.id]);
    if (item.href) router.push(item.href);
  };

  const handleMarkAll = async () => {
    setItems((prev) => prev.map((n) => ({ ...n, isRead: true })));
    // The write first, then the tab's banners and pop-ups (lib/noticeSync.ts closeNotices).
    if (!(await closeNotices("all", () => markAllNotificationsRead()))) refresh();
  };

  return (
    <div className="relative" ref={menuRef}>
      <button
        className="relative -mx-3 -mb-3 -mt-2 p-3 text-slate-600 hover:text-slate-800"
        // The agency banner's "+N more" opens the bell through this.
        data-notification-bell=""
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

      {isOpen && (
        // Phones: a panel pinned 12px from both screen edges, starting 8px under the header (measured when it opens), so
        // it can never run off-screen and always lines up with the header. 640px and up: the bell-anchored dropdown,
        // roomier (384px) and capped to the viewport.
        <div
          style={panelTop === null ? undefined : ({ "--bell-top": `${panelTop}px` } as React.CSSProperties)}
          className="fixed inset-x-3 top-[var(--bell-top,4.5rem)] z-50 flex max-h-[min(26rem,calc(100dvh-var(--bell-top,4.5rem)-5rem))] origin-top-right flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-lg sm:absolute sm:inset-x-auto sm:right-0 sm:top-auto sm:mt-2 sm:w-96 sm:max-w-[calc(100vw-2rem)] sm:max-h-[26rem]"
        >
          <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between bg-gray-50/50">
            <h3 className="font-semibold text-[15px] text-gray-800 tracking-tight">Notifications</h3>
            {unreadCount > 0 && (
              <button type="button" onClick={handleMarkAll} className="text-xs font-medium text-[var(--forest)] hover:underline">
                Mark all as read
              </button>
            )}
          </div>
          <div className="overflow-y-auto flex-1">
            {items.length === 0 ? (
              <div className="px-4 py-8 text-center text-sm text-gray-500">No notifications yet.</div>
            ) : (
              <div className="flex flex-col">
                {items.map((notif) => (
                  <button
                    key={notif.id}
                    onClick={() => handleClick(notif)}
                    className={`text-left px-4 py-4 border-b border-gray-50 last:border-b-0 hover:bg-gray-50 transition-colors ${
                      notif.isRead ? "bg-white" : "bg-[var(--canvas)]"
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      {!notif.isRead && <div className="mt-1.5 w-2 h-2 rounded-full bg-[var(--forest)] shrink-0" />}
                      <div className={`flex min-w-0 flex-col gap-1 break-words ${notif.isRead ? "ml-5" : ""}`}>
                        <span className={`text-sm ${notif.isRead ? "font-medium text-gray-700" : "font-semibold text-gray-900"}`}>
                          {notif.title}
                        </span>
                        <span className="text-[13px] text-gray-500 leading-snug">{notif.message}</span>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
