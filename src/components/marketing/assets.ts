/** The landing page's images, with their real pixel sizes (so the page reserves their space and nothing shifts) and plain-words alt text. */

export interface Asset {
  src: string;
  width: number;
  height: number;
  alt: string;
}

export const ASSETS: Record<"roster" | "poster" | "og", Asset> = {
  roster: {
    src: "/marketing/showcase-roster.webp",
    width: 1024,
    height: 720,
    alt: "The terpDESK Interpreters page: an agency's roster of 8 interpreters with search and filters, and each interpreter's credentials, contact details and access shown on a card.",
  },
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
