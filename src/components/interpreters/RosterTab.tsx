"use client";

import { useState } from "react";
import { resendRosterInvite } from "@/app/actions/rosterInvite";
import Link from "next/link";
import { motion } from "framer-motion";
import { BellOff, Mail, Phone, Send, ShieldCheck, UserPlus } from "lucide-react";
import { AnimatedPaginatedList } from "@/components/ui/AnimatedPaginatedList";
import type { ManageAccessTarget } from "@/components/interpreters/ManageAccessModal";
import { NonStateRateField } from "@/components/interpreters/NonStateRateField";
import { ConfidentialityBadge } from "@/components/interpreters/ConfidentialityBadge";
import type { ConfidentialityStatus } from "@/lib/confidentiality/rules";
import { ProfileAvatar } from "@/components/profile/ProfileAvatar";
import type { SelectInterpreter } from "@/db/schema";
import { isRegisteredInterpreter } from "@/lib/interpreterAccount";
import { isPlaceholderEmail } from "@/lib/placeholderEmail";
import { submitSafely } from "@/lib/submitSafely";

/**
 * A roster row. `rosterActive` is false for archived interpreters (missing = active, e.g. just added);
 * `photoUrl` is the profile photo path, shown instead of initials when present; `emailNotifications` is the agency's
 * email switch for them (missing = off, the default for someone just added); `nonStateRate` is the agency's Non-state hourly rate
 * ("" when none), agency-only.
 */
export type RosterItem = SelectInterpreter & { rosterActive?: boolean; photoUrl?: string | null; certification?: string; emailNotifications?: boolean; nonStateRate?: string; confidentiality?: ConfidentialityStatus | null };

interface RosterTabProps {
  /** Rows to show (already filtered by the page's search box). */
  items: RosterItem[];
  searchQuery: string;
  /** True when the directory filters are narrowing the list (changes the empty-state message). */
  filtersActive?: boolean;
  onManage: (target: ManageAccessTarget) => void;
  onAddExternal: () => void;
  /** Shows a short message (the result of "Resend invite"). */
  onNotice?: (message: string) => void;
}

function getInterpreterInitials(name: string): string {
  if (!name) return "IN";
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].substring(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function getAvatarBgColor(name: string, isRegistered: boolean): string {
  if (isRegistered) return "bg-[var(--forest)]"; // Rich forest green for registered users
  // Deterministic palette for external shadow interpreters
  const colors = [
    "bg-[#5B3E96]", // Royal purple
    "bg-[#1E40AF]", // Deep blue
    "bg-[#0E7490]", // Cyan slate
    "bg-[#9A3412]", // Warm terracotta
    "bg-[#374151]", // Charcoal slate
  ];
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = name.charCodeAt(i) + ((hash << 5) - hash);
  }
  return colors[Math.abs(hash) % colors.length];
}

/** Interpreters page "Roster" tab: approved connections, with the Manage access action per row. */
export const RosterTab = ({ items, searchQuery, filtersActive = false, onManage, onAddExternal, onNotice }: RosterTabProps) => {
  const [sending, setSending] = useState<string | null>(null);
  // "Resend invite" on a shadow profile with a real address: the action checks the roster and the pace, and says what happened.
  const resend = async (id: string) => {
    setSending(id);
    try {
      const result = await submitSafely(() => resendRosterInvite(id), "We could not send the invitation. Try again.");
      onNotice?.(result.success ? result.message : result.error);
    } finally {
      setSending(null);
    }
  };

  if (items.length === 0) {
    return (
      <div className="bg-white rounded-2xl border border-gray-200 p-8 text-center space-y-3">
        <p className="text-gray-600 text-sm">
          {filtersActive ? "No interpreters match these filters." : searchQuery ? `No interpreters matching "${searchQuery}".` : "No interpreters found in the database."}
        </p>
        <button
          type="button"
          onClick={onAddExternal}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[var(--forest)] text-white text-xs font-medium hover:bg-[var(--forest-hover)] transition-colors"
        >
          <UserPlus className="w-3.5 h-3.5" />
          <span>Add First External Interpreter</span>
        </button>
      </div>
    );
  }

  return (
    <AnimatedPaginatedList
      as="ul"
      items={items}
      itemsPerPage={10}
      className="space-y-4"
      getKey={(interpreter) => interpreter.id}
      renderItem={(interpreter) => {
        const isRegistered = isRegisteredInterpreter(interpreter);
        const initials = getInterpreterInitials(interpreter.name);
        const avatarBg = getAvatarBgColor(interpreter.name, isRegistered);

        return (
          <motion.li
            layout
            initial={{ opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.98 }}
            transition={{ duration: 0.2 }}
            key={interpreter.id}
            className="bg-white rounded-2xl border border-gray-200 p-6 flex flex-col sm:flex-row sm:items-start justify-between gap-4 hover:shadow-sm transition-all list-none"
          >
            <div className="flex items-start gap-4">
              {/* Avatar: the profile photo when there is one, otherwise initials. It also opens the interpreter's
                  detail page; hidden from screen readers to avoid a duplicate link. */}
              <Link
                href={`/interpreters/${interpreter.id}`}
                tabIndex={-1}
                aria-hidden="true"
                className={`w-12 h-12 rounded-full flex items-center justify-center text-white font-semibold text-base shrink-0 shadow-sm ${
                  interpreter.photoUrl ? "" : avatarBg
                }`}
              >
                {interpreter.photoUrl ? <ProfileAvatar photoUrl={interpreter.photoUrl} name={interpreter.name} size={48} /> : initials}
              </Link>

              {/* Profile Details */}
              <div className="flex flex-col space-y-1">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h3 className="text-[17px] font-semibold text-[var(--ink)]">
                    <Link href={`/interpreters/${interpreter.id}`} className="hover:underline focus:underline focus:outline-none">
                      {interpreter.name}
                    </Link>
                  </h3>

                  {/* UI Badging: Registered App User vs Shadow / External */}
                  {isRegistered ? (
                    <span className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--mint-pale)] text-[var(--mint-pale-ink)] border border-[#BCE1D1]">
                      <ShieldCheck className="w-3 h-3 text-[var(--mint-pale-ink)]" />
                      <span>Registered App User</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full text-[11px] font-semibold bg-[#F3F0FA] text-[#553C9A] border border-[#DDD6FE]">
                      <Send className="w-3 h-3 text-[#6D28D9]" />
                      <span>Shadow / External</span>
                    </span>
                  )}

                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-[#F4F3EF] text-gray-600 border border-gray-200/60">
                    {interpreter.rosterActive === false ? "Archived" : "Active on Roster"}
                  </span>

                  <ConfidentialityBadge status={interpreter.confidentiality} />

                  {!interpreter.emailNotifications && (
                    <span
                      title="Email notifications are off. Turn them on from the interpreter's page."
                      className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-amber-50 text-amber-800 border border-amber-200"
                    >
                      <BellOff className="w-3 h-3" aria-hidden="true" />
                      <span>Email off</span>
                    </span>
                  )}
                </div>

                {/* Email and Phone */}
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-[var(--sage)] pt-0.5">
                  <span className="inline-flex items-center gap-1.5 text-gray-600 font-medium">
                    <Mail className="w-3.5 h-3.5 text-gray-400 shrink-0" />
                    {isPlaceholderEmail(interpreter.email) ? "No email on file" : interpreter.email}
                  </span>

                  {interpreter.phone && (
                    <span className="inline-flex items-center gap-1.5 text-gray-500">
                      <Phone className="w-3.5 h-3.5 text-gray-400 shrink-0" />
                      {interpreter.phone}
                    </span>
                  )}
                </div>

                {interpreter.certification && (
                  <p className="pt-0.5 text-[13px] text-gray-600">
                    <span className="font-medium text-gray-700">Credentials:</span> {interpreter.certification}
                  </p>
                )}

                <NonStateRateField interpreterId={interpreter.id} name={interpreter.name} initial={interpreter.nonStateRate ?? ""} />

                {/* Contextual dispatch note */}
                <p className="text-[11.5px] text-gray-400 pt-1">
                  {isRegistered
                    ? "Full terpDESK portal access · Receives calendar invites and in-app offers"
                    : interpreter.emailNotifications
                      ? "External profile · Receives AWS SES email dispatch with one-click token response"
                      : "External profile · No email until notifications are turned on"}
                </p>
              </div>
            </div>

            {/* Action buttons */}
            <div className="flex items-center gap-3 sm:pt-1 self-start sm:self-auto">
              {!isRegistered && !isPlaceholderEmail(interpreter.email) && (
                <button
                  type="button"
                  aria-label={`Resend invite to ${interpreter.name}`}
                  disabled={sending === interpreter.id}
                  onClick={() => void resend(interpreter.id)}
                  className="text-xs px-3.5 py-1.5 rounded-full border border-[var(--forest)] text-[var(--forest)] hover:bg-[var(--mint-pale)] font-medium transition-colors disabled:opacity-60"
                >
                  {sending === interpreter.id ? "Sending…" : "Resend invite"}
                </button>
              )}
              <button
                type="button"
                onClick={() =>
                  onManage({
                    id: interpreter.id,
                    name: interpreter.name,
                    email: interpreter.email,
                    isRegistered,
                    isActive: interpreter.rosterActive !== false,
                  })
                }
                className="text-xs px-3.5 py-1.5 rounded-full border border-gray-200 text-gray-700 hover:bg-gray-50 font-medium transition-colors cursor-pointer"
              >
                Manage access
              </button>
            </div>
          </motion.li>
        );
      }}
    />
  );
};
