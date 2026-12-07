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
