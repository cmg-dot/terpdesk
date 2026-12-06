import type { Metadata } from "next";

const TITLE = "terpDESK | Your interpreting business. One place.";
const DESCRIPTION =
  "terpDESK brings requests, staffing, hours and billing preparation for interpreting agencies, and offers, calendar, mileage and records for interpreters, into one place.";
const IMAGE = { url: "/marketing/og.png", width: 1200, height: 630, alt: "terpDESK: your interpreting business, one place." };

/** The page's metadata. A reviewer's preview (`/?preview=1`) is never indexed and points search engines at the real page. */
export function seoFor(preview: boolean): Metadata {
  return {
    title: TITLE,
    description: DESCRIPTION,
    alternates: { canonical: "/" },
    openGraph: { title: TITLE, description: DESCRIPTION, url: "/", siteName: "terpDESK", type: "website", images: [IMAGE] },
    twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION, images: [IMAGE.url] },
    ...(preview ? { robots: { index: false, follow: false } } : {}),
  };
}
