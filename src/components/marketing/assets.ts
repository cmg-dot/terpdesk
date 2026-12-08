/** The landing page's images, with their real pixel sizes (so the page reserves their space and nothing shifts) and plain-words alt text. */

export interface Asset {
  src: string;
  width: number;
  height: number;
  alt: string;
}

export const ASSETS: Record<"poster" | "og", Asset> = {
  poster: {
    src: "/marketing/demo-poster.webp",
    width: 1280,
    height: 720,
    alt: "The terpDESK owl beside the words A walkthrough of terpDESK.",
  },
  og: {
    src: "/marketing/og.png",
    width: 1200,
    height: 630,
    alt: "terpDESK: your interpreting business, one place.",
  },
};

/**
 * The launch film, played from our own server after a click. A new cut is a new `-vN` file name and a change here, because `/videos/*`
 * is cached as immutable (next.config.mjs): the same name would be served stale for a year.
 */
export const LAUNCH_VIDEO = { src: "/videos/terpdesk-launch-v1.mp4", width: 1920, height: 1080, seconds: 43 } as const;
