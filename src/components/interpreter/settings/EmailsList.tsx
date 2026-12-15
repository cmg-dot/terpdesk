import { Mail } from "lucide-react";

/** The emails an interpreter gets today (lib/jobEmails.ts, lib/jobReminderEmail.ts, lib/bookingRemoval.ts, lib/accountEmail.ts). */
const EMAILS = [
  "Job offers from your agencies",
  "Booking confirmations, including jobs an agency assigns or auto-books for you",
  "A reminder 24 hours before each booked job",
  "A notice if an agency removes you from a booking",
  "After a state (ODHH) job, a reminder to submit your hours in the state portal",
  "Password resets, and a notice when your password changes",
] as const;

/** Read-only: interpreters have no email settings to change, so this says what arrives instead of showing switches that do nothing. */
export function EmailsList() {
  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-5 sm:p-6">
      <ul className="space-y-3">
        {EMAILS.map((item) => (
          <li key={item} className="flex items-start gap-3 text-[14px] leading-snug text-[var(--ink)]">
            <Mail aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-[var(--forest)]" strokeWidth={1.75} />
            {item}
          </li>
        ))}
      </ul>
      <p className="mt-5 border-t border-gray-200 pt-4 text-[13px] leading-relaxed text-[var(--sage)]">
        These come with your bookings and your account, so they are always on. Client names, addresses and job notes are never emailed.
        Sign in to see them.
      </p>
    </div>
  );
}
