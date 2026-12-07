import { GALLERY } from "@/components/marketing/content";
import { ShotFrame } from "@/components/marketing/device/ShotFrame";
import { GALLERY_TRACKS } from "@/components/marketing/galleryLayout";
import { EditorialHeading } from "@/components/marketing/EditorialHeading";
import { MarqueeControls } from "@/components/marketing/MarqueeControls";
import type { ShotId } from "@/components/marketing/shotsManifest";

/** The second copy of a set is for the loop only: hidden from screen readers and from the keyboard. (React 18 has no `inert` prop type.) */
const INERT = { inert: "" } as Record<string, string>;

/**
 * One track: its shots repeated `repeat` times, twice over (two equal halves), so moving the track by exactly half its width loops without a jump;
 * `repeat` is chosen (galleryLayout.ts) so that one half is wider than any screen, and no blank strip opens at the edge. Each item has a fixed width and
 * keeps its gap as padding inside, so the two halves are equal. The row is a focusable, named region: focus inside it pauses it (CSS), and
 * under reduced motion it is a static row that scrolls sideways.
 */
function Track({ ids, repeat, direction, itemClass, label, seconds }: { ids: readonly ShotId[]; repeat: number; direction: "left" | "right"; itemClass: string; label: string; seconds: number }) {
  return (
    <div className="marquee" data-direction={direction} tabIndex={0} role="group" aria-label={label} style={{ "--marquee-s": `${seconds}s` } as React.CSSProperties}>
      <div className="marquee-track">
        {Array.from({ length: repeat * 2 }, (_, copy) => (
          <ul key={copy} className="marquee-set" role="list" aria-hidden={copy > 0 ? "true" : undefined} {...(copy > 0 ? INERT : {})}>
            {ids.map((id) => (
              <li key={id} className={`marquee-item shrink-0 ${itemClass}`}>
                <div className="pr-7"><ShotFrame id={id} sizes="(min-width: 768px) 440px, 280px" /></div>
              </li>
            ))}
          </ul>
        ))}
      </div>
    </div>
  );
}

/**
 * The gallery between the hero and the tour: two tracks of real screenshots in device frames, the laptops gliding left over the phones
 * gliding right. Server markup and CSS only (landing.css); the one client part is the pause button. See MarqueeControls.tsx.
 */
export function GalleryBand() {
  return (
    <section id="gallery" aria-labelledby="gallery-title" className="scroll-mt-20 border-t border-[var(--banner-edge)]">
      <div className="mx-auto max-w-[1160px] px-4 pt-20 sm:px-6">
        <EditorialHeading as="h2" id="gallery-title" bold={GALLERY.heading[0]} light={GALLERY.heading[1]} className="max-w-2xl text-3xl tracking-tight text-[var(--forest)] sm:text-5xl" />
        <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
          <p className="max-w-xl text-[17px] leading-relaxed text-[var(--tint-ink)]">{GALLERY.caption}</p>
          <MarqueeControls targetId="gallery" pause={GALLERY.pause} play={GALLERY.play} />
        </div>
      </div>
      <div className="mt-10 space-y-8 pb-20">
        <Track ids={GALLERY_TRACKS.desktop.ids} repeat={GALLERY_TRACKS.desktop.repeat} direction="left" itemClass="w-[300px] sm:w-[440px]" label={GALLERY.desktopLabel} seconds={80} />
        <Track ids={GALLERY_TRACKS.phones.ids} repeat={GALLERY_TRACKS.phones.repeat} direction="right" itemClass="w-[190px] sm:w-[220px]" label={GALLERY.phoneLabel} seconds={70} />
      </div>
    </section>
  );
}
