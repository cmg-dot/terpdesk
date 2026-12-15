"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, KeyRound } from "lucide-react";
import { getJoinCodeStatus } from "@/app/actions/joinCodes";
import type { JoinCodeStatus } from "@/app/actions/joinCodes";

const day = (iso: string): string => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

/** The status line. Never a code: codes are stored hashed and shown only once, when created on Interpreters > Join requests. */
export function joinCodeLine(status: JoinCodeStatus | null): string {
  if (status === null) return "Checking...";
  if (status.status !== "ok") return status.status === "not_ready" ? "Join codes are not set up on this database yet." : "We could not read the join code. Please refresh the page.";
  return status.active ? `Active code ending ${status.active.hint}, expires ${day(status.active.expiresAt)}` : "No active join code";
}

/** Settings > Agency: whether the agency's join code is on, and the way to Interpreters > Join requests, where it is managed. */
export function JoinCodeStatusCard() {
  const [status, setStatus] = useState<JoinCodeStatus | null>(null);

  useEffect(() => {
    getJoinCodeStatus().then(setStatus, () => setStatus({ status: "error" }));
  }, []);

  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-5 sm:p-6" data-join-code-status-card="">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--tint)] text-[var(--tint-ink)]">
            <KeyRound className="h-[18px] w-[18px]" strokeWidth={1.75} />
          </span>
          <div className="min-w-0">
            <h3 className="text-[15px] font-semibold text-[var(--ink)]">Agency join code</h3>
            <p className="mt-0.5 text-[13px] text-[var(--sage)]">Interpreters enter it under Agencies to ask to join. You still approve each request.</p>
            <p aria-live="polite" className="mt-2 text-[14px] font-medium text-[var(--ink)] transition-opacity duration-200" data-join-code-line="">
              {joinCodeLine(status)}
            </p>
          </div>
        </div>
        <Link
          href="/interpreters?tab=requests"
          className="group inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-full border border-gray-200 bg-white px-5 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--forest)]"
        >
          Manage join code
          <ArrowRight aria-hidden="true" className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5" />
        </Link>
      </div>
    </div>
  );
}
