import type { ReactNode } from "react";
import { IphoneBezel, MacbookBezel } from "@/components/marketing/device/Bezels";

/** `macbook` and `iphone` are the real-device frames around a screenshot (Bezels.tsx); the three drawn kinds are retired with the drawings. */
export type DeviceKind = "browser" | "tablet" | "phone" | "macbook" | "iphone";
type DrawnKind = "browser" | "tablet" | "phone";

const BODY: Record<DrawnKind, string> = {
  browser: "rounded-2xl border border-[var(--banner-edge)]",
  tablet: "rounded-[26px] border-[7px] border-[var(--canvas)]",
  phone: "rounded-[46px] border-[7px] border-[var(--ink)]",
};

/**
 * The bezel around a drawn screen. A drawing only: hidden from screen readers, the page's caption says what it is. It fills the box its
 * parent gives it, so the stage (showcaseGeometry.ts) alone decides where it sits. From 1280px, where the stage scales the devices with
 * its width, the browser and tablet frames are size containers: the screen inside sets its text size from the frame's width (see
 * `screenScale`) and draws in `em`, so the whole picture shrinks together and never overflows. The phone frame is a size container at
 * every width (a real-size phone that only shrinks in a narrower box) and its screen uses a design-pixel unit instead. Server markup, no script.
 */
export function DeviceFrame({ kind, children, className = "" }: { kind: DeviceKind; children: ReactNode; className?: string }) {
  if (kind === "macbook") return <MacbookBezel className={className}>{children}</MacbookBezel>;
  if (kind === "iphone") return <IphoneBezel className={className}>{children}</IphoneBezel>;
  return (
    <div data-device={kind} data-phone-part={kind === "phone" ? "bezel" : undefined} aria-hidden="true" className={`relative flex h-full w-full flex-col overflow-hidden bg-white shadow-[0_36px_70px_-28px_rgba(0,0,0,0.6)] ${kind === "phone" ? "[container-type:inline-size]" : "xl:[container-type:inline-size]"} ${BODY[kind]} ${className}`}>
      {kind === "browser" && (
        <div className="flex shrink-0 items-center gap-1.5 border-b border-[var(--banner-edge)] bg-[#F3F2EE] px-3 py-2">
          <span className="h-2.5 w-2.5 rounded-full bg-[#D9D5CA]" /><span className="h-2.5 w-2.5 rounded-full bg-[#D9D5CA]" /><span className="h-2.5 w-2.5 rounded-full bg-[#D9D5CA]" />
          <span className="ml-3 h-4 flex-1 rounded-full bg-white/80" />
        </div>
      )}
      {kind === "phone" && <span data-phone-part="island" className="absolute left-1/2 top-[2.4cqw] z-10 h-[7cqw] w-[31cqw] -translate-x-1/2 rounded-full bg-[var(--ink)]" />}
      {kind === "phone" && <span data-phone-part="home-indicator" className="absolute bottom-[1.8cqw] left-1/2 z-10 h-[1.4cqw] w-[36cqw] -translate-x-1/2 rounded-full bg-[var(--ink)]" />}
      <div className="min-h-0 flex-1">{children}</div>
    </div>
  );
}

/** Each screen is drawn in `em`, designed this many `em` wide; from 1280px its font size is that share of its frame's width. */
export const SCREEN_EM_WIDTH = { browser: 40, tablet: 26, phone: 18 } as const;
export const screenScale = (kind: DrawnKind): Record<string, string> => ({ "--fs": `${100 / SCREEN_EM_WIDTH[kind]}cqw` });
/** The root class every screen carries: 12px where devices stack, the frame-relative size from 1280px. */
export const SCREEN_ROOT = "text-[12px] xl:[font-size:var(--fs)]";
