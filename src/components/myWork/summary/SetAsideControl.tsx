"use client";

import { useEffect, useRef, useState } from "react";
import { OWN_ESTIMATE } from "@/components/myWork/summary/PeriodCard";
import { inputClass } from "@/components/profile/formParts";
import type { parseSetAside } from "@/lib/summary/setAside";

type Parsed = ReturnType<typeof parseSetAside>;

const QUIET = "inline-flex min-h-11 items-center rounded-full border border-[var(--banner-edge)] bg-white px-5 text-[14px] font-medium text-[var(--ink)] hover:bg-[var(--surface)] sm:min-h-10";

interface FieldProps {
  text: string;
  parsed: Parsed;
  onChange: (text: string) => void;
  onRemove: () => void;
  autoFocus: boolean;
}

/** The percentage field: blank until typed in (no example number that could pass for a value), its note or error, and Remove. */
export function SetAsideField({ text, parsed, onChange, onRemove, autoFocus }: FieldProps) {
  return (
    <div className="min-w-0 flex-1 space-y-1.5">
      <label htmlFor="summary-set-aside" className="block text-[13px] font-medium text-gray-700">Set aside (optional)</label>
      <div className="flex max-w-[16rem] items-center gap-2">
        <input
          id="summary-set-aside"
          type="text"
          inputMode="decimal"
          autoComplete="off"
          autoFocus={autoFocus}
          value={text}
          onChange={(e) => onChange(e.target.value)}
          aria-invalid={!parsed.ok}
          aria-describedby="summary-set-aside-hint"
          className={`${inputClass} max-w-[8rem]`}
        />
        <span aria-hidden="true" className="text-[15px] font-medium text-[var(--sage)]">%</span>
        <button type="button" onClick={onRemove} aria-label="Remove the set-aside" className="min-h-11 px-2 text-[13px] font-medium text-[var(--forest)] underline-offset-4 hover:underline sm:min-h-0">Remove</button>
      </div>
      <p id="summary-set-aside-hint" className={`text-[12px] ${parsed.ok ? "text-[var(--sage)]" : "text-red-700"}`} role={parsed.ok ? undefined : "alert"}>
        {parsed.ok ? `Your own percentage, saved in this browser. ${OWN_ESTIMATE}` : parsed.error}
      </p>
    </div>
  );
}

/** The set-aside stays out of the way until asked for: a quiet button, or the field when opened or when this browser remembers a percentage. */
export function SetAsideControl({ text, setText, parsed }: { text: string; setText: (text: string) => void; parsed: Parsed }) {
  const [opened, setOpened] = useState(false);
  // After Remove the field goes away; focus returns to the button that brings it back, not to the top of the page.
  const reveal = useRef<HTMLButtonElement>(null);
  const [refocus, setRefocus] = useState(false);
  useEffect(() => {
    if (!refocus) return;
    reveal.current?.focus();
    setRefocus(false);
  }, [refocus]);
  if (!opened && text === "") {
    return (
      <div className="flex min-w-0 flex-1 items-end sm:self-end">
        <button ref={reveal} type="button" onClick={() => setOpened(true)} className={QUIET}>+ Estimate a set-aside</button>
      </div>
    );
  }
  return (
    <SetAsideField
      text={text}
      parsed={parsed}
      // Typing marks it opened, so clearing a remembered value to type a new one keeps the field (and the cursor) in place.
      onChange={(next) => {
        setOpened(true);
        setText(next);
      }}
      onRemove={() => {
        setText("");
        setOpened(false);
        setRefocus(true);
      }}
      autoFocus={opened}
    />
  );
}
