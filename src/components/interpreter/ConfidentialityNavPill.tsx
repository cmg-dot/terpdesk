"use client";

import { useEffect, useState } from "react";
import { getMyConfidentialityStatus } from "@/app/actions/confidentiality";
import type { ConfidentialityStatus } from "@/lib/confidentiality/rules";
import type { NavBadge } from "@/components/interpreter/interpreterNav";

const SIGNED_EVENT = "terpdesk:confidentiality-signed";

/** Told by /confidentiality right after a signature saves, so the sidebar says Signed without another server read. */
export const announceConfidentialitySigned = (): void => {
  window.dispatchEvent(new Event(SIGNED_EVENT));
};

/** The signed-in interpreter's agreement status for the sidebar: read once when the workspace loads, null until then or on error. */
export function useConfidentialityNavStatus(): ConfidentialityStatus | null {
  const [status, setStatus] = useState<ConfidentialityStatus | null>(null);
  useEffect(() => {
    let live = true;
    getMyConfidentialityStatus()
      .then((next) => live && setStatus(next))
      .catch(() => undefined);
    const onSigned = () => setStatus("signed");
    window.addEventListener(SIGNED_EVENT, onSigned);
    return () => {
      live = false;
      window.removeEventListener(SIGNED_EVENT, onSigned);
    };
  }, []);
  return status;
}

const TONES: Record<"dark" | "light", Record<NavBadge["tone"], string>> = {
  dark: { due: "bg-amber-300/20 text-amber-100", overdue: "bg-red-300/25 text-red-100", signed: "bg-emerald-300/20 text-emerald-100" },
  light: { due: "bg-amber-100 text-amber-900", overdue: "bg-red-100 text-red-900", signed: "bg-emerald-100 text-emerald-900" },
};

/** The small Due / Overdue / Signed pill at the end of the Confidentiality item (words, not only colour). */
export function ConfidentialityNavPill({ badge, surface }: { badge: NavBadge; surface: "dark" | "light" }) {
  return (
    <span data-confidentiality-nav={badge.tone} className={`ml-auto rounded-full px-2 py-0.5 text-[11px] font-semibold ${TONES[surface][badge.tone]}`}>
      {badge.label}
    </span>
  );
}
