"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { CalendarClock, CalendarMinus, CalendarPlus, CalendarX, MessageCircleReply, X } from "lucide-react";
import { dismissScheduleBanner, getMyScheduleBanners } from "@/app/actions/scheduleBanners";
import type { ScheduleBanner } from "@/app/actions/scheduleBanners";
import { useNoticeDismissFocus } from "@/hooks/useNoticeDismissFocus";
import { usePulseChange } from "@/hooks/usePulse";
import { announceNoticesClosed, onNoticesClosed, withoutClosed } from "@/lib/noticeSync";

const STYLE = {
  booking_added: { box: "border-emerald-200 bg-emerald-50 text-emerald-950", icon: CalendarPlus, iconClass: "text-emerald-700" },
  booking_cancelled: { box: "border-red-200 bg-red-50 text-red-950", icon: CalendarX, iconClass: "text-red-700" },
  booking_removed: { box: "border-red-200 bg-red-50 text-red-950", icon: CalendarMinus, iconClass: "text-red-700" },
  // A moved booking: the interpreter must notice it, so it is the strong amber alert (a thicker border and a stronger fill).
  booking_time_changed: { box: "border-2 border-amber-400 bg-amber-100 text-amber-950", icon: CalendarClock, iconClass: "text-amber-700" },
  question_answered: { box: "border-sky-200 bg-sky-50 text-sky-950", icon: MessageCircleReply, iconClass: "text-sky-700" },
} as const;

/**
 * Top of the interpreter's Home and Jobs: each recent change the agency made to their schedule (a booking added, cancelled, removed or
 * moved to a new time), and each answer to a question they asked, until they close it. The same notice stays in the bell. Shows nothing while loading or on error.
 */
export function ScheduleBanners() {
  const [items, setItems] = useState<ScheduleBanner[]>([]);

  const load = useCallback(() => getMyScheduleBanners().then(setItems).catch(() => undefined), []);

  useEffect(() => {
    void load();
  }, [load]);
  // The 15-second pulse (hooks/usePulse.ts, also on focus) says when a new notice arrived: re-read, so a schedule change shows up
  // without a refresh. (A state update after the page was left is ignored by React.)
  usePulseChange(() => void load());

  // Read in the bell or the pop-up: gone here too, at once (lib/noticeSync.ts).
  useEffect(() => onNoticesClosed((closed) => setItems((prev) => withoutClosed(prev, closed))), []);
  const aimFocus = useNoticeDismissFocus(items);

  const dismiss = (id: string) => {
    aimFocus(items.map((item) => item.id), id);
    setItems((prev) => prev.filter((item) => item.id !== id));
    announceNoticesClosed([id]);
    void dismissScheduleBanner(id);
  };

  if (items.length === 0) return null;
  return (
    <div className="mb-6 space-y-2" data-schedule-banners="">
      {items.map((item) => {
        const style = STYLE[item.kind];
        const Icon = style.icon;
        return (
          <div key={item.id} role="status" className={`flex items-start gap-3 rounded-2xl border px-4 py-3 text-sm ${style.box}`}>
            <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${style.iconClass}`} aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{item.title}</p>
              <p className="mt-0.5 leading-relaxed opacity-90">{item.message}</p>
              {item.href && (
                <Link href={item.href} className="mt-1 inline-block font-medium underline underline-offset-2">
                  {item.kind === "booking_cancelled" || item.kind === "booking_removed" ? "Open your jobs" : item.kind === "question_answered" ? "Read the answer" : "Open the job"}
                </Link>
              )}
            </div>
            <button type="button" data-dismiss-id={item.id} onClick={() => dismiss(item.id)} aria-label={`Dismiss: ${item.title}`} className="rounded-full p-1 opacity-70 transition-opacity hover:opacity-100">
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
