const NOTICES = [
  { title: "Offer responses", subtitle: "An interpreter accepts or declines one of your offers." },
  { title: "Give-backs needing replacement", subtitle: "An interpreter releases a booked position." },
  { title: "Access changes on booked positions", subtitle: "Job access is removed or restored on a booked position." },
  { title: "Join requests", subtitle: "Someone asks to connect with your agency." },
  { title: "Service record submissions", subtitle: "An interpreter submits actual hours for review." },
  { title: "Signature exceptions", subtitle: "An interpreter asks for a signature exception." },
] as const;

const BOX = "h-4 w-4 cursor-pointer rounded border-gray-300 accent-[var(--forest)]";

/**
 * Settings > Notifications for agency staff: the activity terpDESK tells them about. The In-app and Email boxes are as they were before
 * this page was redesigned (not yet saved anywhere); the copy says what is always emailed regardless.
 */
export function NotificationsCard() {
  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-5 sm:p-6">
      <p className="text-[14px] leading-relaxed text-[var(--sage)]">
        In-app notices appear in your workspace. Booking and timesheet events (offers accepted, declined or given back, and hours submitted) are
        always emailed to agency staff as well. terpDESK does not send text messages or phone alerts.
      </p>
      <ul className="mt-4 divide-y divide-gray-200">
        {NOTICES.map((item) => (
          <li key={item.title} className="flex flex-col gap-3 py-4 first:pt-2 last:pb-1 md:flex-row md:items-center md:justify-between">
            <div className="min-w-0">
              <h3 className="text-[14px] font-medium text-[var(--ink)]">{item.title}</h3>
              <p className="text-[13px] text-[var(--sage)]">{item.subtitle}</p>
            </div>
            <div className="flex shrink-0 items-center gap-6">
              <label className="flex min-h-11 cursor-pointer items-center gap-2 md:min-h-0">
                <input type="checkbox" defaultChecked className={BOX} />
                <span className="text-[13px] font-medium text-[var(--ink)]">In-app</span>
              </label>
              <label className="flex min-h-11 cursor-pointer items-center gap-2 md:min-h-0">
                <input type="checkbox" className={BOX} />
                <span className="text-[13px] font-medium text-[var(--ink)]">Email</span>
              </label>
            </div>
          </li>
        ))}
      </ul>
      <p className="mt-4 border-t border-gray-200 pt-4 text-[12px] leading-relaxed text-[var(--sage)]">
        Emails carry only the booking reference, date, time, format and generic setting; the SRN, location and notes stay in terpDESK, so sign
        in for those. Account invitations, password recovery and security emails are always sent. terpDESK reports an email as sent once it
        is handed to the mail service; that is not a guarantee it reached your inbox.
      </p>
    </div>
  );
}
