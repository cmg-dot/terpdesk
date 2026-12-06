import type { CSSProperties } from "react";
import { BADGES } from "@/components/marketing/content";
import { CalendarScreen } from "@/components/marketing/device/CalendarScreen";
import { DeviceFrame } from "@/components/marketing/device/DeviceFrame";
import { PhoneScreen } from "@/components/marketing/device/PhoneScreen";
import { RequestsScreen } from "@/components/marketing/device/RequestsScreen";
import { FloatingBadge } from "@/components/marketing/FloatingBadge";
import { ParallaxLayer, ParallaxStage } from "@/components/marketing/ParallaxLayer";
import { DEVICES, STAGE_H, STAGE_W } from "@/components/marketing/showcaseGeometry";
import type { DeviceName } from "@/components/marketing/showcaseGeometry";

/** A device's place on the stage as CSS variables (percent of the stage), read by the classes below from 768px up. */
const place = (name: DeviceName): CSSProperties => {
  const { x, y, w, h } = DEVICES[name].box;
  return { "--x": `${(x / STAGE_W) * 100}%`, "--y": `${(y / STAGE_H) * 100}%`, "--w": `${(w / STAGE_W) * 100}%`, "--h": `${(h / STAGE_H) * 100}%` } as CSSProperties;
};
const WIDE = "md:absolute md:left-[var(--x)] md:top-[var(--y)] md:h-[var(--h)] md:w-[var(--w)]";

/**
 * The hero's product picture: three drawn devices on a deep forest stage. The agency's Requests board is the desktop at the centre, the
 * agency calendar a tablet at the left, an interpreter's phone at the right. Positions come from showcaseGeometry.ts, which a test uses to
 * prove the devices overlap only on the desktop's empty rail and gutter. On a phone the devices stack (desktop, then phone; no tablet).
 * Everything is server markup; only the small parallax wrappers are client code.
 */
export function ProductShowcase() {
  return (
    <ParallaxStage label="Illustration of terpDESK" className="relative mx-auto mt-14 w-full">
      <div className="rounded-[28px] bg-[var(--forest-deep)] p-4 sm:rounded-[36px] sm:p-8">
        <div data-badge-row="" className="flex flex-wrap justify-center gap-2.5">
          {BADGES.map((b) => <FloatingBadge key={b.id} text={b.text} />)}
        </div>
        <div className="relative mt-6 md:mt-8 md:aspect-[1000/540]">
          <ParallaxLayer layer="back" slot="desktop" style={place("desktop")} className={`h-[340px] w-full ${WIDE}`}><DeviceFrame kind="browser"><RequestsScreen /></DeviceFrame></ParallaxLayer>
          <ParallaxLayer layer="main" slot="tablet" style={place("tablet")} className={`hidden ${WIDE.replace("md:absolute", "md:block md:absolute")}`}><DeviceFrame kind="tablet"><CalendarScreen /></DeviceFrame></ParallaxLayer>
          <ParallaxLayer layer="badge" slot="phone" style={place("phone")} className={`mx-auto mt-6 h-[440px] w-[250px] md:mt-0 md:mx-0 ${WIDE}`}><DeviceFrame kind="phone"><PhoneScreen /></DeviceFrame></ParallaxLayer>
        </div>
        <p className="mt-5 text-center text-[11px] text-[var(--sidebar-muted)]">Illustration with invented data.</p>
      </div>
      <figcaption className="sr-only">An illustration of terpDESK with invented data: an agency's Requests board on a desktop, the agency calendar on a tablet, and an interpreter's phone showing a new offer and the mileage page.</figcaption>
    </ParallaxStage>
  );
}
