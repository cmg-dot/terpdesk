"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { m } from "framer-motion";
import { Play } from "lucide-react";
import { ASSETS, LAUNCH_VIDEO } from "@/components/marketing/assets";
import { DEMO_COPY } from "@/components/marketing/content";
import { SPRING } from "@/components/marketing/motionRules";
import { Transcript } from "@/components/marketing/Transcript";

/** The layer is hidden from the keyboard once it has faded. (React 18 has no `inert` prop type.) */
const INERT = { inert: "" } as Record<string, string>;

interface ViewProps {
  transcript: string[];
  /** The visitor has tapped play. */
  playing: boolean;
  /** The film's first frame is playing: the poster layer can go. */
  ready: boolean;
  /** The film could not be loaded (an error from the video element). */
  failed?: boolean;
  videoRef?: React.Ref<HTMLVideoElement>;
  onPlay: () => void;
  onPlaying?: () => void;
  onError?: () => void;
  children?: React.ReactNode;
}

/**
 * Starts the film. Called from the tap itself, on the video that is already in the page: iOS WebKit only lets a video with sound start
 * from a play() made inside the gesture, and a video swapped in after the tap counts as a second one. If the browser refuses, `onRefused`
 * runs so the poster layer can step aside and the browser's own controls can be pressed.
 */
export function playFilm(el: HTMLVideoElement | null, onRefused?: () => void): void {
  void el?.play()?.catch(() => onRefused?.());
}

/**
 * The demo video frame. The video is in the page from the start (preload "none": none of the film is downloaded). Over it, one layer fills
 * the frame: our poster, with the play button centered in it by flex, so nothing is ever placed by a transform (the button's hover and press
 * scale would replace one and make it jump). A tap plays the film and turns the button into a spinner in the same 80px circle; the poster
 * stays over the video until its first frame is playing (no black flash while it buffers), then the layer fades away and the browser's
 * controls take over. With scripts off, a plain link opens the file.
 */
export function DemoVideoView({ transcript, playing, ready, failed = false, videoRef, onPlay, onPlaying, onError, children }: ViewProps) {
  const poster = ASSETS.poster;
  return (
    <div>
      <div className="relative aspect-video w-full overflow-hidden rounded-3xl border border-[var(--banner-edge)] bg-[var(--surface)] shadow-[0_40px_80px_-40px_rgb(var(--forest-rgb)/0.55)]">
        <video
          ref={videoRef}
          src={LAUNCH_VIDEO.src}
          aria-label={DEMO_COPY.videoLabel}
          aria-describedby="demo-caption"
          onPlaying={onPlaying}
          onError={onError}
          controls={playing}
          playsInline
          preload="none"
          className="absolute inset-0 h-full w-full bg-black object-cover focus-visible:outline focus-visible:outline-4 focus-visible:-outline-offset-4 focus-visible:outline-white"
        />
        <div
          data-demo-overlay=""
          data-ready={ready ? "true" : undefined}
          aria-hidden={ready ? "true" : undefined}
          {...(ready ? INERT : {})}
          className={`absolute inset-0 flex items-center justify-center transition-[opacity,visibility] duration-300 motion-reduce:transition-none ${ready ? "pointer-events-none opacity-0" : ""}`}
        >
          <Image src={poster.src} alt={poster.alt} width={poster.width} height={poster.height} sizes="(min-width: 1024px) 1000px, 94vw" className="absolute inset-0 h-full w-full object-cover" />
          <m.button
            type="button"
            aria-label={playing ? DEMO_COPY.starting : DEMO_COPY.play}
            aria-busy={playing}
            disabled={playing}
            onClick={onPlay}
            whileHover={playing ? undefined : { scale: 1.06 }}
            whileTap={playing ? undefined : { scale: 0.96 }}
            transition={SPRING}
            className="relative flex h-20 w-20 items-center justify-center rounded-full bg-[var(--forest)] text-white shadow-[0_20px_50px_-12px_rgb(var(--forest-rgb)/0.7)] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white disabled:cursor-wait"
          >
            {playing ? (
              <span data-spinner="" className="h-8 w-8 animate-spin rounded-full border-4 border-white/30 border-t-white motion-reduce:animate-none" />
            ) : (
              <Play className="h-8 w-8 translate-x-0.5 fill-current" aria-hidden="true" />
            )}
          </m.button>
          <noscript>
            <a href={LAUNCH_VIDEO.src} className="absolute inset-x-4 bottom-4 rounded-2xl bg-white/95 p-4 text-[15px] font-semibold text-[var(--forest)] underline sm:inset-x-8 sm:bottom-8">{DEMO_COPY.openFilm}</a>
          </noscript>
        </div>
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
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  // The button that had the focus is now disabled: once the video has its controls (a video without them cannot take focus), the focus goes to it.
  useEffect(() => {
    if (playing) videoRef.current?.focus();
  }, [playing]);
  const tap = () => {
    playFilm(videoRef.current, () => setReady(true));
    setPlaying(true);
  };
  const fail = () => {
    setFailed(true);
    setReady(true);
  };
  return <DemoVideoView transcript={transcript} playing={playing} ready={ready} failed={failed} videoRef={videoRef} onPlay={tap} onPlaying={() => setReady(true)} onError={fail}>{children}</DemoVideoView>;
}
