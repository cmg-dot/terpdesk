import type { ShotId } from "@/components/marketing/shotsManifest";

/**
 * The gallery's two tracks: which screens, how wide each item is (px, from 640px up; GalleryBand.tsx sets the same widths as classes) and how
 * many times the set is repeated inside each half of the track. A track moves by exactly half its width, so one half must be at least as wide as
 * the widest screen supported, or a blank strip opens at the edge before the loop restarts. tests/marketing/gallery.test.ts checks the sum.
 */
export const WIDEST_VIEWPORT = 2560;

export const GALLERY_TRACKS = {
  desktop: { ids: ["desk-requests", "desk-calendar", "desk-interpreters", "desk-hours", "desk-website"] as ShotId[], itemPx: 440, repeat: 2 },
  phones: { ids: ["mob-home", "mob-jobs", "mob-calendar", "mob-mileage", "mob-work", "mob-prep"] as ShotId[], itemPx: 220, repeat: 3 },
} as const;
