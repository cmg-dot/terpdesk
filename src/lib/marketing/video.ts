/**
 * The landing page's demo video. The id comes from NEXT_PUBLIC_DEMO_VIDEO_ID and ends up in an iframe address, so only a plain 11
 * character YouTube id is ever accepted: anything else counts as "no video yet" and the variable can never point the frame elsewhere.
 * The frame is drawn only after a click and always on the privacy-enhanced host. Pure.
 */
const ID = /^[A-Za-z0-9_-]{11}$/;

export function parseVideoId(raw: string | undefined): string | null {
  const id = (raw ?? "").trim();
  return ID.test(id) ? id : null;
}

export const videoEmbedUrl = (id: string): string => `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0&cc_load_policy=1&playsinline=1`;
