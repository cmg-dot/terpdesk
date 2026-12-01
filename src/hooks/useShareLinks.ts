"use client";

import { useEffect, useRef, useState } from "react";
import { createShareLink, getMyShareLinks, revokeShareLink } from "@/app/actions/availabilityShare";
import type { ShareLinkChange, ShareLinksState } from "@/app/actions/availabilityShare";
import type { ShareDays } from "@/lib/validation/availabilityShare";

/** What is being saved: "create", the id of the link being revoked, or nothing. */
export type ShareBusy = string | null;

/**
 * The Calendar page's share-links card: the links that are on, and making and revoking them. A new link's address is only ever held
 * here, in memory, for as long as the card is open: the server never has it again. `refreshKey` changes when weekly hours are saved.
 */
export function useShareLinks(refreshKey: number) {
  const [state, setState] = useState<ShareLinksState | "loading">("loading");
  const [fresh, setFresh] = useState<{ url: string; id: string | null } | null>(null);
  const [busy, setBusy] = useState<ShareBusy>(null);
  const [error, setError] = useState<string | null>(null);
  // Set at once, so a second press before the next render is ignored.
  const saving = useRef(false);

  useEffect(() => {
    let alive = true;
    getMyShareLinks()
      .then((next) => alive && setState(next))
      .catch(() => alive && setState({ status: "error" }));
    return () => {
      alive = false;
    };
  }, [refreshKey]);

  const run = async (what: string, call: () => Promise<ShareLinkChange>): Promise<ShareLinkChange | null> => {
    if (saving.current) return null;
    saving.current = true;
    setBusy(what);
    setError(null);
    try {
      const result = await call();
      if (result.success) setState(result.state);
      else setError(result.error);
      return result;
    } catch {
      setError("Something went wrong. Please try again.");
      return null;
    } finally {
      saving.current = false;
      setBusy(null);
    }
  };

  return {
    state,
    url: fresh?.url ?? null,
    busy,
    error,
    create: async (label: string, days: ShareDays): Promise<boolean> => {
      const result = await run("create", () => createShareLink({ label, days }));
      if (!result?.success) return false;
      // The list is newest first, so its first row is the link just made.
      if (result.url) setFresh({ url: result.url, id: result.state.status === "ok" ? (result.state.links[0]?.id ?? null) : null });
      return true;
    },
    revoke: async (linkId: string): Promise<void> => {
      const result = await run(linkId, () => revokeShareLink({ linkId }));
      // An address still on screen is only cleared when it is the one that was just turned off.
      if (result?.success) setFresh((shown) => (shown?.id === linkId ? null : shown));
    },
  };
}
