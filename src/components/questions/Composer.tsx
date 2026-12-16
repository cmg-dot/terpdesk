"use client";

import { forwardRef, useEffect, useState } from "react";
import { SendHorizontal } from "lucide-react";

interface Props {
  id: string;
  label: string;
  placeholder?: string;
  max: number;
  /** Who will see what is sent, under the box. */
  hint: string;
  sendLabel: string;
  /** Sends the text; resolves to an error to show (the draft is kept) or null (the box is cleared). */
  onSend: (text: string) => Promise<string | null>;
  /** Text shorter than this is not sent (the same rule the server applies). */
  minLength?: number;
  emptyError: string;
}

/**
 * The inline reply / question box on both sides of a conversation: Cmd or Ctrl + Enter sends, Enter is a new line, and the draft stays
 * when sending fails.
 */
export const Composer = forwardRef<HTMLTextAreaElement, Props>(function Composer({ id, label, placeholder, max, hint, sendLabel, onSend, minLength = 1, emptyError }, ref) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mac, setMac] = useState(false);
  useEffect(() => setMac(/Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)), []);

  const send = async () => {
    if (busy) return;
    if (text.trim().length < minLength) return setError(emptyError);
    setBusy(true);
    setError(null);
    try {
      const failed = await onSend(text.trim());
      if (failed) setError(failed);
      else setText("");
    } catch {
      setError("We could not send this. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-2xl border border-gray-200 bg-white transition-colors focus-within:border-[var(--tint-ink)]" data-composer={id}>
      <label htmlFor={`composer-${id}`} className="block px-4 pt-3 text-xs font-semibold text-gray-700">{label}</label>
      <textarea
        ref={ref}
        id={`composer-${id}`}
        rows={2}
        maxLength={max}
        value={text}
        placeholder={placeholder}
        aria-keyshortcuts="Meta+Enter Control+Enter"
        aria-describedby={`composer-${id}-hint`}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
            e.preventDefault();
            void send();
          }
        }}
        className="block min-h-[64px] w-full resize-y bg-transparent px-4 py-2 text-[15px] leading-relaxed text-gray-900 outline-none placeholder:text-gray-500"
      />
      {error && <p role="alert" className="px-4 pb-1 text-sm font-medium text-red-700">{error}</p>}
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-t border-gray-100 px-4 py-2.5">
        <p id={`composer-${id}-hint`} className="min-w-0 flex-1 basis-48 text-xs leading-snug text-gray-600">{hint}</p>
        <div className="flex items-center gap-3">
          <span className="text-xs tabular-nums text-gray-600" aria-hidden="true">{text.length}/{max}</span>
          <button
            type="button"
            onClick={() => void send()}
            disabled={busy}
            className="inline-flex min-h-9 items-center gap-2 rounded-full bg-[var(--forest)] px-4 py-1.5 text-sm font-semibold text-white transition-colors hover:bg-[var(--forest-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tint-ink)] focus-visible:ring-offset-2 disabled:opacity-60"
          >
            {busy ? "Sending…" : sendLabel}
            {!busy && (
              <kbd className="hidden rounded bg-white/15 px-1.5 py-0.5 font-sans text-[11px] font-medium sm:inline" aria-hidden="true">
                {mac ? "⌘ ↵" : "Ctrl ↵"}
              </kbd>
            )}
            {!busy && <SendHorizontal className="h-4 w-4 sm:hidden" aria-hidden="true" />}
          </button>
        </div>
      </div>
    </div>
  );
});
