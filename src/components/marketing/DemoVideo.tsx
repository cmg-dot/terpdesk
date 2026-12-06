"use client";

import { useState } from "react";
import Image from "next/image";
import { m } from "framer-motion";
import { Play } from "lucide-react";
import { ASSETS } from "@/components/marketing/assets";
import { DEMO_COPY } from "@/components/marketing/content";
import { SPRING } from "@/components/marketing/motionRules";
import { Transcript } from "@/components/marketing/Transcript";
import { videoEmbedUrl } from "@/lib/marketing/video";

interface ViewProps {
  /** A validated YouTube id, or null while there is no video yet. */
  videoId: string | null;
  transcript: string[];
  playing: boolean;
  onPlay: () => void;
  children?: React.ReactNode;
}

/**
 * The demo video frame. With no video id: a "coming soon" card. With one: our own poster and a play button; nothing is requested from
 * YouTube until the button is pressed, and then only the privacy-enhanced player (captions on) is drawn in the frame's place.
 */
export function DemoVideoView({ videoId, transcript, playing, onPlay, children }: ViewProps) {
  const poster = ASSETS.poster;
  return (
    <div>
      <div className="relative aspect-video w-full overflow-hidden rounded-3xl border border-[var(--banner-edge)] bg-[var(--surface)] shadow-[0_40px_80px_-40px_rgb(var(--forest-rgb)/0.55)]">
        {videoId && playing ? (
          <iframe
            src={videoEmbedUrl(videoId)}
            title="terpDESK demo walkthrough"
            referrerPolicy="strict-origin-when-cross-origin"
            allow="autoplay; encrypted-media; picture-in-picture"
            allowFullScreen
            loading="lazy"
            className="absolute inset-0 h-full w-full border-0"
          />
        ) : (
          <>
            <Image src={poster.src} alt={poster.alt} width={poster.width} height={poster.height} sizes="(min-width: 1024px) 1000px, 94vw" className="absolute inset-0 h-full w-full object-cover" />
            {videoId ? (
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
            ) : (
              <div className="absolute inset-x-4 bottom-4 rounded-2xl border border-[var(--banner-edge)] bg-white/95 p-5 backdrop-blur sm:inset-x-8 sm:bottom-8 sm:max-w-xl">
                <p className="text-[18px] font-semibold tracking-tight text-[var(--forest)]">{DEMO_COPY.soonTitle}</p>
                <p className="mt-1.5 text-[14px] leading-relaxed text-[var(--tint-ink)]">{DEMO_COPY.soonNote}</p>
              </div>
            )}
          </>
        )}
      </div>
      <Transcript paragraphs={transcript} />
      {children}
    </div>
  );
}

/** The frame with its own play state. */
export function DemoVideo({ videoId, transcript, children }: { videoId: string | null; transcript: string[]; children?: React.ReactNode }) {
  const [playing, setPlaying] = useState(false);
  return <DemoVideoView videoId={videoId} transcript={transcript} playing={playing} onPlay={() => setPlaying(true)}>{children}</DemoVideoView>;
}
