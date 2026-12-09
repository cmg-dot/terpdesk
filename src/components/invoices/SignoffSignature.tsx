"use client";

import { useEffect, useRef, useState } from "react";
import { SIGNATURE_LOAD_ERROR } from "@/lib/signoffs/copy";

/**
 * One sign-off picture from the owner-only route. While it loads, a soft placeholder at its size (an empty box with a line under it looked
 * unsigned); if it cannot load, a sentence saying so. Defined at module level so a parent's re-render never remounts it and fetches it again.
 */
export function SignoffSignature({ src, alt }: { src: string; alt: string }) {
  const [status, setStatus] = useState<"loading" | "loaded" | "error">("loading");
  const img = useRef<HTMLImageElement>(null);
  useEffect(() => {
    // A picture that finished before the page became interactive fired its load event before anyone listened.
    const el = img.current;
    if (el?.complete) setStatus(el.naturalWidth > 0 ? "loaded" : "error");
  }, [src]);

  if (status === "error") return <p role="status" className="mt-1 text-[13px] text-[var(--sage)]">{SIGNATURE_LOAD_ERROR}</p>;
  return (
    <div data-state={status} className="relative mt-1 h-16 w-full max-w-[230px] border-b border-[var(--banner-edge)]">
      {status === "loading" && <div aria-hidden="true" className="absolute inset-0 rounded-md bg-[var(--surface)] motion-safe:animate-pulse" />}
      {/* eslint-disable-next-line @next/next/no-img-element -- a private, never-cached picture from our own route; next/image would cache it */}
      <img
        ref={img}
        src={src}
        alt={alt}
        onLoad={() => setStatus("loaded")}
        onError={() => setStatus("error")}
        className={`relative h-full w-full object-contain object-left-bottom transition-opacity motion-reduce:transition-none ${status === "loaded" ? "opacity-100" : "opacity-0"}`}
      />
    </div>
  );
}
