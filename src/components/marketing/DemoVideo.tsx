"use client";

import { useEffect, useRef, useState } from "react";
import { m } from "framer-motion";
import { Play } from "lucide-react";
import { ASSETS, LAUNCH_VIDEO } from "@/components/marketing/assets";
import { DEMO_COPY } from "@/components/marketing/content";
import { SPRING } from "@/components/marketing/motionRules";
import { Transcript } from "@/components/marketing/Transcript";

interface ViewProps {
  transcript: string[];
  playing: boolean;
  /** The film could not be loaded (an error from the video element). */
  failed?: boolean;
  videoRef?: React.Ref<HTMLVideoElement>;
  onPlay: () => void;
  onError?: () => void;
  children?: React.ReactNode;
}

/**
 * Starts the film. Called from the tap itself, on the video that is already in the page: iOS WebKit only lets a video with sound start
 * from a play() made inside the gesture, and a video swapped in after the tap counts as a second one. A refused play() is fine: the
 * browser's own controls appear and the visitor can press them.
 */
export function playFilm(el: HTMLVideoElement | null): void {
  void el?.play()?.catch(() => undefined);
}

/**
 * The demo video frame. The video is in the page from the start (preload "none": none of the film is downloaded, only our own poster is
 * shown) with the play button over it; a tap plays it and takes the button away, then the browser's controls take over. With scripts
 * off, a plain link opens the file.
 */
export function DemoVideoView({ transcript, playing, failed = false, videoRef, onPlay, onError, children }: ViewProps) {
  const poster = ASSETS.poster;
  return (
    <div>
      <div className="relative aspect-video w-full overflow-hidden rounded-3xl border border-[var(--banner-edge)] bg-[var(--surface)] shadow-[0_40px_80px_-40px_rgb(var(--forest-rgb)/0.55)]">
        <video
          ref={videoRef}
          src={LAUNCH_VIDEO.src}
          poster={poster.src}
          aria-label={DEMO_COPY.videoLabel}
          aria-describedby="demo-caption"
          onError={onError}
          controls={playing}
          playsInline
          preload="none"
          className="absolute inset-0 h-full w-full bg-black object-cover focus-visible:outline focus-visible:outline-4 focus-visible:-outline-offset-4 focus-visible:outline-white"
        />
        {!playing && (
          <>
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
              <a href={LAUNCH_VIDEO.src} className="absolute inset-x-4 bottom-4 rounded-2xl bg-white/95 p-4 text-[15px] font-semibold text-[var(--forest)] underline sm:inset-x-8 sm:bottom-8">{DEMO_COPY.openFilm}</a>
            </noscript>
          </>
        )}
      </div>
      {failed && (
        <p role="alert" className="mt-4 max-w-3xl rounded-2xl border border-[var(--banner-edge)] bg-white p-4 text-[15px] leading-relaxed text-[var(--tint-ink)]">
          {DEMO_COPY.failed} <a href={LAUNCH_VIDEO.src} className="font-semibold text-[var(--forest)] underline">{DEMO_COPY.openFilm}</a>
        </p>
      )}
      <p id="demo-caption" className="mt-5 max-w-3xl text-[16px] leading-relaxed text-[var(--tint-ink)]">{DEMO_COPY.caption}</p>
      <p className="mt-1 max-w-3xl text-[14px] leading-relaxed text-[var(--sage)]">{DEMO_COPY.soundNote}</p>
      <Transcript paragraphs={transcript} />
      {children}
    </div>
  );
}

/** The frame with its own play state. */
export function DemoVideo({ transcript, children }: { transcript: string[]; children?: React.ReactNode }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  // The button that had the focus is gone: once the video has its controls (a video without them cannot take focus), the focus goes to it.
  useEffect(() => {
    if (playing) videoRef.current?.focus();
  }, [playing]);
  const tap = () => {
    playFilm(videoRef.current);
    setPlaying(true);
  };
  return <DemoVideoView transcript={transcript} playing={playing} failed={failed} videoRef={videoRef} onPlay={tap} onError={() => setFailed(true)}>{children}</DemoVideoView>;
}
