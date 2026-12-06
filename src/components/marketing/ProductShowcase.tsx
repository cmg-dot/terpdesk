import type { CSSProperties } from "react";
import { BADGES } from "@/components/marketing/content";
import { CalendarDayScreen } from "@/components/marketing/device/CalendarDayScreen";
import { DeviceFrame } from "@/components/marketing/device/DeviceFrame";
import { PhoneHomeScreen } from "@/components/marketing/device/PhoneHomeScreen";
import { RequestsScreen } from "@/components/marketing/device/RequestsScreen";
import { FloatingBadge } from "@/components/marketing/FloatingBadge";
import { ParallaxLayer, ParallaxStage } from "@/components/marketing/ParallaxLayer";
import { DEVICES, STAGE_H, STAGE_W } from "@/components/marketing/showcaseGeometry";
import type { DeviceName } from "@/components/marketing/showcaseGeometry";

/** A device's place on the stage as CSS variables (percent of the stage), read by the classes below from 1280px up. */
const place = (name: DeviceName): CSSProperties => {
  const { x, y, w, h } = DEVICES[name].box;
  return { "--x": `${(x / STAGE_W) * 100}%`, "--y": `${(y / STAGE_H) * 100}%`, "--w": `${(w / STAGE_W) * 100}%`, "--h": `${(h / STAGE_H) * 100}%` } as CSSProperties;
};
/** From 1280px each device sits at its place on the stage; below that they stack (see below), so nothing overlaps. */
const WIDE = "xl:absolute xl:left-[var(--x)] xl:top-[var(--y)] xl:h-[var(--h)] xl:w-[var(--w)]";

/**
 * The hero's product picture: three drawn devices on a deep forest stage. The agency's Requests board is the desktop at the centre, the
 * agency calendar a tablet at the left, an interpreter's phone at the right. Positions come from showcaseGeometry.ts, which a test uses to
 * prove the devices overlap only on the desktop's empty rail and gutter. From 1280px they overlap; below that they stack (desktop full width, then the tablet and phone side by side from 768px; no tablet on a phone).
 * Everything is server markup; only the small parallax wrappers are client code.
 */
export function ProductShowcase() {
  return (
    <ParallaxStage label="Illustration of terpDESK" className="relative mx-auto mt-14 w-full">
      <div className="rounded-[28px] bg-[var(--forest-deep)] p-4 sm:rounded-[36px] sm:p-8">
        <div data-badge-row="" className="flex flex-wrap justify-center gap-2.5">
          {BADGES.map((b) => <FloatingBadge key={b.id} text={b.text} />)}
        </div>
        <div style={{ "--aspect": `${STAGE_W} / ${STAGE_H}` } as CSSProperties} className="relative mt-6 flex flex-col items-center gap-6 md:flex-row md:flex-wrap md:justify-center xl:mt-8 xl:block xl:[aspect-ratio:var(--aspect)]">
          <ParallaxLayer layer="back" slot="desktop" style={place("desktop")} className={`w-full md:basis-full ${WIDE}`}><DeviceFrame kind="browser"><RequestsScreen /></DeviceFrame></ParallaxLayer>
          <ParallaxLayer layer="main" slot="tablet" style={place("tablet")} className={`hidden h-[390px] w-[360px] md:block ${WIDE}`}><DeviceFrame kind="tablet"><CalendarDayScreen /></DeviceFrame></ParallaxLayer>
          <ParallaxLayer layer="badge" slot="phone" style={place("phone")} className={`aspect-[300/570] w-full max-w-[354px] xl:aspect-auto ${WIDE}`}><DeviceFrame kind="phone"><PhoneHomeScreen /></DeviceFrame></ParallaxLayer>
        </div>
        <p className="mt-5 text-center text-[11px] text-[var(--sidebar-muted)]">Illustration with invented data.</p>
      </div>
      <figcaption className="sr-only">An illustration of terpDESK with invented data: an agency's Requests board on a desktop, the agency calendar on a tablet, and an interpreter's phone showing the Home screen with a new offer.</figcaption>
    </ParallaxStage>
  );
}
