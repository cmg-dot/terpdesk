"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import { Check, Copy } from "lucide-react";
import type { ShareLinksState } from "@/app/actions/availabilityShare";
import { CARD_BUTTON } from "@/components/calendar/interpreter/cardStyles";
import { ShareLinkRow } from "@/components/calendar/interpreter/ShareLinkRow";
import type { ShareBusy } from "@/hooks/useShareLinks";
import { DEFAULT_SHARE_DAYS, LABEL_MAX, MAX_ACTIVE_LINKS, SHARE_DAYS_OPTIONS } from "@/lib/validation/availabilityShare";
import type { ShareDays } from "@/lib/validation/availabilityShare";

/** Everything inside the share-links card, drawn from what it is given. */

export interface ShareLinksBodyProps {
  state: ShareLinksState | "loading";
  url: string | null;
  busy: ShareBusy;
  error: string | null;
  create: (label: string, days: ShareDays) => Promise<boolean>;
  revoke: (linkId: string) => Promise<void>;
  /** A lapsed interpreter (Interpreter Pro): no new links, but the ones they have can still be revoked. */
  locked?: boolean;
}

const PROBLEMS = {
  not_ready: "Share links are not set up on this database yet. Please check back soon.",
  not_linked: "Connect your interpreter profile (use the link we emailed you) before sharing your times.",
  error: "We couldn't load your share links. Please refresh the page.",
} as const;
const WARNING = "rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-[13px] text-amber-900";

function NewAddress({ url }: { url: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // Clipboard blocked: the address is selectable in the box.
    }
  };
  return (
    <div className="space-y-2 rounded-xl border border-[var(--forest)] bg-[var(--tint)] p-4" data-share-address="">
      <p className="text-[13px] font-medium text-[var(--tint-ink)]">Copy this link now. For your security it is shown only once.</p>
      <div className="flex flex-col gap-2 sm:flex-row">
        <input readOnly value={url} aria-label="Your new share link" onFocus={(e) => e.currentTarget.select()} className="h-11 min-w-0 flex-1 rounded-xl border border-stone-200 bg-white px-3 text-[13px] text-gray-900" />
        <button type="button" onClick={() => void copy()} className={`${CARD_BUTTON} inline-flex items-center justify-center gap-2 bg-[var(--forest)] text-white hover:opacity-90`}>
          {copied ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
          {copied ? "Copied" : "Copy link"}
        </button>
      </div>
    </div>
  );
}

function NewLinkForm({ full, busy, create }: { full: boolean; busy: ShareBusy; create: ShareLinksBodyProps["create"] }) {
  const [label, setLabel] = useState("");
  const [days, setDays] = useState<ShareDays>(DEFAULT_SHARE_DAYS);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (await create(label, days)) setLabel("");
  };
  return (
    <form onSubmit={(e) => void submit(e)} className="space-y-3">
      <div>
        <label htmlFor="share-label" className="text-[13px] font-medium text-gray-700">Label</label>
        <input id="share-label" value={label} onChange={(e) => setLabel(e.target.value)} maxLength={LABEL_MAX} disabled={full} placeholder="Northside school" aria-describedby="share-label-hint" className="mt-1 h-11 w-full rounded-xl border border-stone-200 bg-white px-3 text-[14px] text-gray-900 disabled:opacity-50" />
        <p id="share-label-hint" className="mt-1 text-[12px] text-[var(--sage)]">Only you see this. No client names or patient details.</p>
      </div>
      <fieldset disabled={full}>
        <legend className="text-[13px] font-medium text-gray-700">Link lasts</legend>
        <div className="mt-1 flex flex-wrap gap-2">
          {SHARE_DAYS_OPTIONS.map((option) => (
            <label key={option} className={`inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border px-4 text-[13px] font-medium sm:min-h-10 ${days === option ? "border-[var(--forest)] bg-[var(--tint)] text-[var(--tint-ink)]" : "border-[var(--banner-edge)] bg-white text-[var(--ink)]"}`}>
              <input type="radio" name="share-days" value={option} checked={days === option} onChange={() => setDays(option)} className="accent-[var(--forest)]" />
              {`${option} days`}
            </label>
          ))}
        </div>
      </fieldset>
      <button type="submit" disabled={busy !== null || full} className={`${CARD_BUTTON} bg-[var(--forest)] text-white hover:opacity-90`}>
        {busy === "create" ? "Creating..." : "Create link"}
      </button>
      {full && <p className="text-[13px] text-[var(--sage)]">Revoke one to make another.</p>}
    </form>
  );
}

export function ShareLinksBody({ state, url, busy, error, create, revoke, locked = false }: ShareLinksBodyProps) {
  return (
    <div className="space-y-4">
      {state === "loading" && <p className="text-[13px] text-[var(--sage)]" role="status">Loading...</p>}
      {state !== "loading" && state.status !== "ok" && <p role="alert" className={WARNING}>{PROBLEMS[state.status]}</p>}
      {url && <NewAddress url={url} />}
      {state !== "loading" && state.status === "ok" && (
        <>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-[13px] text-[var(--ink)]">{`Viewers see: ${state.viewerName}, your time zone, and open times for the next 4 weeks.`}</p>
            <p className="text-[12px] font-medium text-[var(--sage)]">{`${state.links.length} of ${MAX_ACTIVE_LINKS} links`}</p>
          </div>
          {locked ? null : state.hasWeeklyHours ? (
            <NewLinkForm full={state.links.length >= MAX_ACTIVE_LINKS} busy={busy} create={create} />
          ) : (
            <p className={WARNING}>
              <a href="#weekly-hours" className="font-medium underline">Set your usual weekly hours first.</a>
              {state.links.length > 0 && " Until then your links show no open times, apart from dates you have opened separately."}
            </p>
          )}
          {state.links.length > 0 && (
            <ul className="divide-y divide-[var(--banner-edge)] border-t border-[var(--banner-edge)]">
              {state.links.map((link) => (
                <ShareLinkRow key={link.id} link={link} busy={busy} onRevoke={(id) => void revoke(id)} />
              ))}
            </ul>
          )}
        </>
      )}
      {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-[13px] font-medium text-red-800">{error}</p>}
    </div>
  );
}
