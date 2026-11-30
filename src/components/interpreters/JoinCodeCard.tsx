"use client";

import { useEffect, useState } from "react";
import { Check, Copy, KeyRound } from "lucide-react";
import { createJoinCode, getJoinCodeStatus, turnOffJoinCode } from "@/app/actions/joinCodes";
import type { JoinCodeStatus } from "@/app/actions/joinCodes";

const SOLID = "min-h-11 rounded-full bg-[var(--forest)] px-5 text-sm font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-50 sm:min-h-10";
const QUIET = "min-h-11 rounded-full border border-gray-300 bg-white px-5 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50 sm:min-h-10";
const day = (iso: string): string => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

/** The agency's join code, on the Join requests tab. A new code is shown once; afterwards only its ending and expiry are known. */
export function JoinCodeCard() {
  const [status, setStatus] = useState<JoinCodeStatus | null>(null);
  const [fresh, setFresh] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<"new" | "off" | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getJoinCodeStatus().then(setStatus, () => setStatus({ status: "error" }));
  }, []);

  const active = status?.status === "ok" ? status.active : null;

  const make = async () => {
    setBusy(true);
    setError(null);
    setCopied(false);
    const result = await createJoinCode().catch(() => ({ success: false as const, error: "Something went wrong. Please try again." }));
    if (result.success) {
      setFresh(result.code);
      setStatus({ status: "ok", active: { hint: result.hint, expiresAt: result.expiresAt } });
    } else setError(result.error);
    setConfirming(null);
    setBusy(false);
  };

  const off = async () => {
    setBusy(true);
    setError(null);
    const result = await turnOffJoinCode().catch(() => ({ success: false as const, error: "Something went wrong. Please try again." }));
    if (result.success) {
      setFresh(null);
      setStatus({ status: "ok", active: null });
    } else setError(result.error);
    setConfirming(null);
    setBusy(false);
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(fresh ?? "");
      setCopied(true);
    } catch {
      setError("Could not copy. Select the code and copy it.");
    }
  };

  return (
    <section data-join-code="" aria-labelledby="join-code-title" className="space-y-3 rounded-2xl border border-gray-200 bg-white p-5">
      <div className="flex items-start gap-3">
        <KeyRound className="mt-0.5 h-5 w-5 shrink-0 text-[var(--forest)]" aria-hidden="true" />
        <div className="min-w-0 space-y-1">
          <h2 id="join-code-title" className="text-[16px] font-semibold text-[var(--ink)]">Join code</h2>
          <p className="text-[13px] text-[var(--sage)]">Give it to interpreters you want to hear from. They still wait for your approval.</p>
          <p className="text-[14px] font-medium text-[var(--ink)]" data-join-code-status="" aria-live="polite">
            {status === null && "Checking..."}
            {status?.status === "not_ready" && "Join codes are not set up on this database yet."}
            {status?.status === "error" && "We could not read the join code. Please refresh the page."}
            {status?.status === "ok" && (active ? `Active code ending ${active.hint}, expires ${day(active.expiresAt)}` : "No active join code")}
          </p>
        </div>
      </div>

      {fresh && (
        <div className="space-y-2 rounded-xl border border-[rgb(var(--mint-edge-rgb))] bg-[rgb(var(--mint-rgb))] p-4">
          <p className="text-[13px] font-semibold text-[var(--forest)]">This code is shown only once.</p>
          <div className="flex flex-wrap items-center gap-3">
            <code data-join-code-value="" className="select-all break-all text-[20px] font-semibold tracking-widest text-[var(--ink)]">{fresh}</code>
            <button type="button" onClick={copy} className={`${QUIET} inline-flex items-center gap-2`}>
              {copied ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
              {copied ? "Copied" : "Copy"}
            </button>
          </div>
        </div>
      )}

      {status?.status === "ok" && (
        <div className="flex flex-wrap items-center gap-3">
          {confirming ? (
            <>
              <span className="text-[13px] text-[var(--sage)]">{confirming === "new" ? "The current code will stop working." : "Nobody will be able to join with a code."}</span>
              <button type="button" onClick={confirming === "new" ? make : off} disabled={busy} className={SOLID}>
                {confirming === "new" ? "Yes, create a new code" : "Yes, turn it off"}
              </button>
              <button type="button" onClick={() => setConfirming(null)} disabled={busy} className={QUIET}>Keep it</button>
            </>
          ) : (
            <>
              <button type="button" onClick={() => (active ? setConfirming("new") : make())} disabled={busy} className={SOLID}>Create new code</button>
              {active && <button type="button" onClick={() => setConfirming("off")} disabled={busy} className={QUIET}>Turn off</button>}
            </>
          )}
        </div>
      )}
      {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-[13px] text-red-800">{error}</p>}
    </section>
  );
}
