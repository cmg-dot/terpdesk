import type { CSSProperties } from "react";
import { BADGES } from "@/components/marketing/content";
import { ShotFrame } from "@/components/marketing/device/ShotFrame";
import { FloatingBadge } from "@/components/marketing/FloatingBadge";
import { ParallaxLayer, ParallaxStage } from "@/components/marketing/ParallaxLayer";
import { DEVICES, STAGE_H, STAGE_W } from "@/components/marketing/showcaseGeometry";
import type { DeviceName } from "@/components/marketing/showcaseGeometry";

/** A device's place on the stage as CSS variables (percent of the stage), read by the classes below from 1280px up. */
const place = (name: DeviceName): CSSProperties => {
  const { x, y, w } = DEVICES[name].box;
  return { "--x": `${(x / STAGE_W) * 100}%`, "--y": `${(y / STAGE_H) * 100}%`, "--w": `${(w / STAGE_W) * 100}%` } as CSSProperties;
};
/** From 1280px each device sits at its place on the stage (its height is that of its own picture); below that they stack, so nothing overlaps. */
const WIDE = "xl:absolute xl:left-[var(--x)] xl:top-[var(--y)] xl:w-[var(--w)] xl:max-w-none";

/**
 * The hero's product picture: two real screenshots on a deep forest stage, the agency's Requests board in a MacBook and an interpreter's Home
 * in an iPhone. Positions come from showcaseGeometry.ts, which a test uses to prove the devices never overlap. Below 1280px they stack (the
 * MacBook full width, the phone under it). Server markup; only the small parallax wrappers are client code. Both pictures load first.
 */
export function ProductShowcase() {
  return (
    <ParallaxStage label="terpDESK on a laptop and a phone" className="relative mx-auto mt-14 w-full">
      <div className="rounded-[28px] bg-[var(--forest-deep)] p-4 sm:rounded-[36px] sm:p-8">
        <div data-badge-row="" className="flex flex-wrap justify-center gap-2.5">
          {BADGES.map((b) => <FloatingBadge key={b.id} text={b.text} />)}
        </div>
        <div style={{ "--aspect": `${STAGE_W} / ${STAGE_H}` } as CSSProperties} className="relative mt-6 flex flex-col items-center gap-8 xl:mt-8 xl:block xl:[aspect-ratio:var(--aspect)]">
          <ParallaxLayer layer="back" slot="macbook" style={place("macbook")} className={`w-full ${WIDE}`}><ShotFrame id="desk-requests" priority sizes="(min-width: 1280px) 640px, 90vw" /></ParallaxLayer>
          <ParallaxLayer layer="badge" slot="phone" style={place("phone")} className={`w-full max-w-[260px] ${WIDE}`}><ShotFrame id="mob-home" priority sizes="260px" /></ParallaxLayer>
        </div>
        <p className="mt-5 text-center text-[11px] text-[var(--sidebar-muted)]">Real screens with invented people.</p>
      </div>
      <figcaption className="sr-only">terpDESK with invented people: an agency's Requests board on a laptop, and an interpreter's phone showing the Home screen with new offers.</figcaption>
    </ParallaxStage>
  );
}
