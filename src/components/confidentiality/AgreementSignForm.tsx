"use client";

import { useEffect, useRef, useState } from "react";
import { signConfidentiality } from "@/app/actions/confidentiality";
import { scrolledToEnd } from "@/lib/confidentiality/readState";

export interface AgreementVersion {
  id: string;
  title: string;
  body: string;
  textSha256: string;
}

interface Props {
  version: AgreementVersion;
  periodLabel: string;
  onSigned: (signedAt: string) => void;
}

/**
 * Read, then sign: the agreement sits in its own focusable scroll region (arrow keys scroll it), and "I agree" unlocks once it has been read
 * to the end. Screen reader users reach "Mark as read" right after the text. A failed save keeps the name and the tick, with the reason.
 */
export function AgreementSignForm({ version, periodLabel, onSigned }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [read, setRead] = useState(false);
  const [name, setName] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  // Short enough to fit without scrolling: already read.
  useEffect(() => {
    if (box.current && scrolledToEnd(box.current)) setRead(true);
  }, []);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!agreed || pending) return;
    setPending(true);
    setError("");
    try {
      const result = await signConfidentiality({ versionId: version.id, textSha256: version.textSha256, typedName: name, agreed: true });
      if (result.success) onSigned(result.signedAt);
      else setError(result.error);
    } catch {
      setError("We couldn't save your signature. Please try again.");
    } finally {
      setPending(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-5" data-agreement-form="">
      <p className="text-sm text-[var(--sage)]">For {periodLabel}. Read the agreement to the end, then type your full name to sign.</p>
      <div
        ref={box}
        role="region"
        aria-label={version.title}
        tabIndex={0}
        onScroll={(e) => !read && scrolledToEnd(e.currentTarget) && setRead(true)}
        className="max-h-[55vh] overflow-y-auto rounded-2xl border border-gray-200 bg-white p-5 text-[15px] leading-relaxed text-gray-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--forest)]"
        data-agreement-text=""
      >
        <h2 className="mb-3 text-lg font-semibold text-[var(--ink)]">{version.title}</h2>
        <div className="whitespace-pre-line">{version.body}</div>
        <button type="button" onClick={() => setRead(true)} className="mt-4 min-h-[44px] rounded-full border border-gray-300 px-4 text-sm font-medium text-[var(--ink)] hover:bg-gray-50">
          Mark as read
        </button>
      </div>

      <div>
        <label htmlFor="agreement-name" className="mb-1.5 block text-sm font-medium text-[var(--ink)]">Full name</label>
        <input
          id="agreement-name"
          type="text"
          autoComplete="name"
          maxLength={120}
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="block min-h-[44px] w-full rounded-xl border border-gray-300 px-4 text-[15px] text-[var(--ink)] focus:border-[var(--forest)] focus:outline-none focus:ring-2 focus:ring-[var(--forest)]/20"
        />
      </div>

      <label className={`flex min-h-[44px] items-start gap-3 ${read ? "cursor-pointer" : "cursor-not-allowed opacity-60"}`}>
        <input type="checkbox" checked={agreed} disabled={!read} onChange={(e) => setAgreed(e.target.checked)} className="mt-1 h-5 w-5 rounded border-gray-300 text-[var(--forest)]" />
        <span className="text-[15px] text-[var(--ink)]">
          <span className="font-medium">I agree</span> to this confidentiality agreement.
          {!read && <span className="block text-xs text-[var(--sage)]">Read to the end of the agreement first.</span>}
        </span>
      </label>

      {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>}

      <button
        type="submit"
        disabled={!agreed || name.trim().length < 2 || pending}
        className="min-h-[44px] w-full rounded-full bg-[var(--forest-bright)] px-6 text-[15px] font-semibold text-white hover:bg-[var(--forest-bright-hover)] disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
      >{pending ? "Signing…" : "Sign agreement"}</button>
    </form>
  );
}
