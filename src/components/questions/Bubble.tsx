import { motion } from "framer-motion";
import type { ReactNode } from "react";

interface Props {
  /** "mine" sits on the right in the accent colours; "theirs" on the left, neutral. The viewer is always on the right. */
  side: "mine" | "theirs";
  /** A small label above the text (the "Answer" badge, a quote of the question answered). */
  top?: ReactNode;
  /** Who and when, under the bubble. */
  meta: ReactNode;
  /** Pills and actions beside the meta line. */
  extra?: ReactNode;
  /** A deep link landed here: a fading accent ring. */
  flash?: boolean;
  dataQuestion?: string;
  children: string;
}

/** One message in a question conversation, on either side (agency card and interpreter job page). New ones fade up 6px. */
export function Bubble({ side, top, meta, extra, flash = false, dataQuestion, children }: Props) {
  const mine = side === "mine";
  return (
    <motion.li
      layout="position"
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, ease: "easeOut" }}
      className={`flex flex-col gap-1 ${mine ? "items-end pl-8 sm:pl-16" : "items-start pr-8 sm:pr-16"}`}
      data-question={dataQuestion}
      data-side={side}
    >
      <div
        className={`max-w-full rounded-2xl px-4 py-2.5 shadow-sm ring-[var(--tint-ink)] transition-shadow duration-1000 ${flash ? "ring-2" : "ring-0"} ${
          mine ? "rounded-br-md bg-[var(--tint)] text-[var(--tint-ink)]" : "rounded-bl-md border border-gray-200 bg-gray-50 text-gray-900"
        }`}
      >
        {top}
        <p className="whitespace-pre-line break-words text-[15px] leading-relaxed">{children}</p>
      </div>
      <div className={`flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-gray-600 ${mine ? "justify-end" : ""}`}>
        {meta}
        {extra}
      </div>
    </motion.li>
  );
}
