import { BatteryFull, Signal, Wifi } from "lucide-react";
import type { ReactNode } from "react";

/**
 * The two real-device frames the landing page puts a screenshot in. Pure CSS and server markup: sharp at any pixel density, a few hundred bytes
 * of HTML, no image. Sizes are in `cqw` (a percent of the frame's own width), so one definition scales from a phone-width column to the hero.
 * Colours are the page's `--device-*` tokens (landing.css). Not hidden from screen readers: the picture inside carries its own alt text.
 */

const SHADOW = "shadow-[0_30px_60px_-30px_rgba(0,0,0,0.55)]";

/** A MacBook: dark lid with a camera, the screen at the shape of a 1440 by 900 browser, a hinge, and a metal base with a thumb notch. */
export function MacbookBezel({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div data-device="macbook" className={`w-full [container-type:inline-size] ${className}`}>
      <div data-mac-part="lid" className={`relative rounded-t-[2.4cqw] bg-[var(--device-bezel)] px-[1.5cqw] pb-[1.5cqw] pt-[2.6cqw] ${SHADOW}`}>
        <span data-mac-part="camera" className="absolute left-1/2 top-[1cqw] h-[0.6cqw] w-[0.6cqw] -translate-x-1/2 rounded-full bg-[var(--device-glow)]" />
        <div data-mac-part="screen" className="aspect-[1440/900] overflow-hidden rounded-[0.5cqw] bg-white">{children}</div>
      </div>
      <div data-mac-part="hinge" className="mx-auto h-[0.6cqw] w-[103%] -translate-x-[1.5%] bg-[var(--device-metal-edge)]" />
      <div data-mac-part="base" className="relative mx-auto h-[1.6cqw] w-[103%] -translate-x-[1.5%] rounded-b-[2cqw] bg-[linear-gradient(180deg,var(--device-metal),var(--device-metal-edge))]">
        <span data-mac-part="notch" className="absolute left-1/2 top-0 h-[0.6cqw] w-[13cqw] -translate-x-1/2 rounded-b-[0.8cqw] bg-[var(--device-metal-edge)]" />
      </div>
    </div>
  );
}

/**
 * An iPhone in dark titanium: a rail, a bezel, a status bar with the Dynamic Island, the screen (the shot is 390 by 844) and a home
 * indicator. The status bar sits above the picture, so the island never covers the app's own header.
 */
export function IphoneBezel({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div data-device="iphone" className={`w-full [container-type:inline-size] ${className}`}>
      <div data-phone-part="rail" className={`rounded-[15cqw] bg-[linear-gradient(145deg,var(--device-titanium),var(--device-bezel))] p-[0.9cqw] ${SHADOW}`}>
        <div data-phone-part="bezel" className="relative rounded-[14cqw] bg-[var(--device-bezel)] p-[2.8cqw]">
          <div data-phone-part="screen" className="relative aspect-[390/890] overflow-hidden rounded-[11.5cqw] bg-[var(--canvas)]">
            <div data-phone-part="status-bar" aria-hidden="true" className="relative flex h-[9.8cqw] items-center justify-between px-[8cqw] text-[3.6cqw] font-semibold text-[var(--ink)]">
              <span>9:41</span>
              <span data-phone-part="island" className="absolute left-1/2 top-[2.2cqw] h-[6.6cqw] w-[28cqw] -translate-x-1/2 rounded-full bg-[var(--device-bezel)]" />
              <span className="flex items-center gap-[1.2cqw]"><Signal className="h-[3.6cqw] w-[3.6cqw]" aria-hidden="true" /><Wifi className="h-[3.6cqw] w-[3.6cqw]" aria-hidden="true" /><BatteryFull className="h-[4.2cqw] w-[4.2cqw]" aria-hidden="true" /></span>
            </div>
            {children}
            <span data-phone-part="home-indicator" className="absolute bottom-[1.4cqw] left-1/2 h-[1.2cqw] w-[34cqw] -translate-x-1/2 rounded-full bg-[var(--device-bezel)]" />
          </div>
        </div>
      </div>
    </div>
  );
}
