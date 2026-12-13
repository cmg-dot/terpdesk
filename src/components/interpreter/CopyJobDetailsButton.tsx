"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Copy } from "lucide-react";

const COPIED_MS = 2000;
const FAILED = "Couldn't copy. The details are on this page.";

/**
 * "Copy job details" on a booked job (the text comes from lib/jobCopyText.ts). The result is shown on the button and announced through
 * a polite status, and a blocked clipboard says so instead of failing silently.
 */
export function CopyJobDetailsButton({ text }: { text: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const copy = async () => {
    window.clearTimeout(timer.current);
    try {
      await navigator.clipboard.writeText(text);
      setState("copied");
      timer.current = window.setTimeout(() => setState("idle"), COPIED_MS);
    } catch {
      setState("failed");
    }
  };

  return (
    <span className="inline-flex flex-col items-start gap-1">
      <button
        type="button"
        onClick={() => void copy()}
        data-copy-job-details=""
        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-gray-200 bg-white px-4 py-1.5 text-sm text-[var(--ink)] transition-colors hover:bg-gray-50 sm:min-h-0"
      >
        {state === "copied" ? <Check className="h-4 w-4 text-green-600" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
        {state === "copied" ? "Copied" : "Copy job details"}
      </button>
      {state === "failed" && <span className="text-xs text-red-700">{FAILED}</span>}
      <span role="status" aria-live="polite" className="sr-only">
        {state === "copied" ? "Job details copied" : state === "failed" ? FAILED : ""}
      </span>
    </span>
  );
}
