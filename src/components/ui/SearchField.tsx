"use client";

import { useRef } from "react";
import type { RefObject } from "react";
import { Search, X } from "lucide-react";
import { useSlashToFocus } from "@/hooks/useSlashToFocus";

interface Props {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  ariaLabel: string;
  maxLength: number;
  /** Lets the screen put the cursor back here (after Clear filters). */
  inputRef?: RefObject<HTMLInputElement>;
}

/** A rounded search box: press "/" to jump to it, Escape clears it (or leaves it when empty), and a clear button shows while there is text. */
export function SearchField({ value, onChange, placeholder, ariaLabel, maxLength, inputRef }: Props) {
  const own = useRef<HTMLInputElement>(null);
  const search = inputRef ?? own;
  useSlashToFocus(search);
  return (
    <div className="relative">
      <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--sage)]" aria-hidden="true" />
      <input
        ref={search}
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            if (value) onChange("");
            else event.currentTarget.blur();
          }
        }}
        maxLength={maxLength}
        placeholder={placeholder}
        aria-label={ariaLabel}
        className="h-11 w-full rounded-full border border-[var(--banner-edge)] bg-white pl-11 pr-12 text-[14px] text-[var(--ink)] placeholder:text-[var(--placeholder)] focus:border-[var(--forest)] focus:outline-none focus:ring-2 focus:ring-[var(--forest)]/20 [&::-webkit-search-cancel-button]:hidden"
      />
      {value ? (
        <button type="button" onClick={() => { onChange(""); search.current?.focus(); }} aria-label="Clear search" className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-[var(--sage)] hover:bg-[var(--tint)]">
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      ) : (
        <kbd aria-hidden="true" className="pointer-events-none absolute right-4 top-1/2 hidden h-6 min-w-6 -translate-y-1/2 items-center justify-center rounded-md border border-[var(--banner-edge)] bg-[var(--canvas)] px-1.5 text-[12px] font-medium text-[var(--sage)] md:flex">
          /
        </kbd>
      )}
    </div>
  );
}
