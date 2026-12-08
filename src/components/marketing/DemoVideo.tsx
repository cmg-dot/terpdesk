"use client";

import { useState } from "react";
import Image from "next/image";
import { m } from "framer-motion";
import { Play } from "lucide-react";
import { ASSETS, LAUNCH_VIDEO } from "@/components/marketing/assets";
import { DEMO_COPY } from "@/components/marketing/content";
import { SPRING } from "@/components/marketing/motionRules";
import { Transcript } from "@/components/marketing/Transcript";

interface ViewProps {
  transcript: string[];
  playing: boolean;
  onPlay: () => void;
  children?: React.ReactNode;
}

/**
 * The demo video frame. Before a click: our own poster and a play button, and nothing of the film is requested. After it: one native
 * video of our own file, with sound and the browser's controls, focused (the button it replaces had the focus). With scripts off, a
 * plain link opens the file.
 */
export function DemoVideoView({ transcript, playing, onPlay, children }: ViewProps) {
  const poster = ASSETS.poster;
  return (
    <div>
      <div className="relative aspect-video w-full overflow-hidden rounded-3xl border border-[var(--banner-edge)] bg-[var(--surface)] shadow-[0_40px_80px_-40px_rgb(var(--forest-rgb)/0.55)]">
        {playing ? (
          <video
            ref={(el) => el?.focus()}
            src={LAUNCH_VIDEO.src}
            poster={poster.src}
            aria-label="terpDESK launch video"
            controls
            autoPlay
            playsInline
            preload="auto"
            className="absolute inset-0 h-full w-full bg-black"
          />
        ) : (
          <>
            <Image src={poster.src} alt={poster.alt} width={poster.width} height={poster.height} sizes="(min-width: 1024px) 1000px, 94vw" className="absolute inset-0 h-full w-full object-cover" />
            <m.button
              type="button"
              aria-label={DEMO_COPY.play}
              onClick={onPlay}
              whileHover={{ scale: 1.06 }}
              whileTap={{ scale: 0.96 }}
              transition={SPRING}
              className="absolute left-1/2 top-1/2 flex h-20 w-20 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-[var(--forest)] text-white shadow-[0_20px_50px_-12px_rgb(var(--forest-rgb)/0.7)] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white"
            >
              <Play className="h-8 w-8 translate-x-0.5 fill-current" aria-hidden="true" />
            </m.button>
            <noscript>
              <a href={LAUNCH_VIDEO.src} className="absolute inset-x-4 bottom-4 rounded-2xl bg-white/95 p-4 text-[15px] font-semibold text-[var(--forest)] underline sm:inset-x-8 sm:bottom-8">Open the film</a>
            </noscript>
          </>
        )}
      </div>
      <p className="mt-5 max-w-3xl text-[16px] leading-relaxed text-[var(--tint-ink)]">{DEMO_COPY.caption}</p>
      <p className="mt-1 max-w-3xl text-[14px] leading-relaxed text-[var(--sage)]">{DEMO_COPY.soundNote}</p>
      <Transcript paragraphs={transcript} />
      {children}
    </div>
  );
}

/** The frame with its own play state. */
export function DemoVideo({ transcript, children }: { transcript: string[]; children?: React.ReactNode }) {
  const [playing, setPlaying] = useState(false);
  return <DemoVideoView transcript={transcript} playing={playing} onPlay={() => setPlaying(true)}>{children}</DemoVideoView>;
}
