import { BatteryFull, Bell, MapPin, Menu, MessageCircleQuestion, Signal, User, Wifi } from "lucide-react";
import type { CSSProperties } from "react";
import { INTERPRETER_BOTTOM_NAV } from "@/components/interpreter/interpreterNav";
import { PHONE_HOME } from "@/components/marketing/showcaseData";
import { PHONE_DESIGN_W } from "@/components/marketing/showcaseGeometry";

/**
 * The hero phone's screen: the real interpreter Home on a phone, scrolled to "Your offers" (src/app/(interpreter)/layout.tsx, the Home page,
 * HomeOfferCard.tsx). It is drawn in design pixels: one em is one pixel of a 340px-wide real phone, scaled by the frame's width, so each
 * size below is the app's own Tailwind size as the same number of em (the app's `p-4` is `p-[16em]`, `text-[13px]` is `text-[13em]`).
 * The bottom bar is the app's own data. Greys are the page's tokens (not the app's gray utilities) so Dark Mode can not reach them.
 */
const SCALE: CSSProperties = { "--fs": `calc(100cqw / ${PHONE_DESIGN_W})` } as CSSProperties;
const BUTTON = "inline-flex items-center justify-center rounded-full px-[16em] py-[8em] text-[13em] font-medium";

export function PhoneHomeScreen() {
  const o = PHONE_HOME.offer;
  return (
    <div style={SCALE} className="flex h-full flex-col bg-[var(--canvas)] [font-size:var(--fs)]">
      <div data-phone-part="status-bar" className="flex h-[46em] shrink-0 items-end justify-between px-[28em] pb-[6em] text-[15em] font-semibold text-[var(--ink)]">
        <span data-ink="">9:41</span>
        <span className="flex items-center gap-[5em]"><Signal className="h-[15em] w-[15em]" /><Wifi className="h-[15em] w-[15em]" /><BatteryFull className="h-[17em] w-[17em]" /></span>
      </div>
      <div className="flex shrink-0 items-center justify-between px-[16em] py-[14em]">
        <span data-ink="" className="text-[14em] font-medium text-[var(--sage)]">{PHONE_HOME.name} · {PHONE_HOME.role}</span>
        <span className="flex items-center gap-[22em] text-[var(--sage)]">
          <Bell data-phone-part="bell" className="h-[20em] w-[20em]" /><Menu data-phone-part="menu" className="h-[24em] w-[24em]" />
        </span>
      </div>
      <div className="min-h-0 flex-1 space-y-[16em] overflow-hidden px-[16em] pt-[4em]">
        <div className="rounded-[16em] border border-[var(--banner-edge)] bg-white p-[24em]">
          <div className="mb-[18em] flex items-center justify-between">
            <p data-ink="" className="text-[18em] font-medium text-[var(--ink)]">{PHONE_HOME.heading}</p>
            <span data-ink="" className="text-[12em] text-[var(--sage)]">{PHONE_HOME.countText}</span>
          </div>
          <div className="flex flex-col gap-[12em] rounded-[12em] border border-[var(--banner-edge)] bg-[var(--canvas)] p-[16em]">
            <div className="flex items-start gap-[12em]">
              <span className="mt-[8em] h-[8em] w-[8em] shrink-0 rounded-full bg-[#9B1C1C]" />
              <div className="min-w-0 flex-1">
                <p data-ink="" className="mb-[4em] text-[15em] font-medium text-[var(--ink)]">Offer received: {o.title}</p>
                <p data-ink="" className="text-[12em] font-semibold uppercase tracking-wide text-[var(--date-ink)]">{o.dateLine}</p>
                <p className="mt-[4em] flex items-start gap-[6em] text-[13em] leading-snug"><MapPin className="mt-[2em] h-[14em] w-[14em] shrink-0 text-[var(--sage)]" /><span data-ink="" className="font-medium text-[var(--ink)]">{o.placePrimary}</span></p>
                <span data-ink="" className="mt-[8em] inline-flex items-center gap-[4em] rounded-full bg-[var(--surface)] px-[10em] py-[2em] text-[12em] font-medium text-[var(--forest-soft)]"><User className="h-[14em] w-[14em]" />{o.tag}</span>
                <p data-ink="" className="mt-[4em] text-[12em] text-[var(--sage)]">Respond by {o.respondBy} · {o.footnote}</p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-[8em] border-t border-[var(--banner-edge)] pt-[12em]">
              <span data-ink="" className={`${BUTTON} gap-[6em] border border-[var(--banner-edge)] bg-white text-[var(--ink)]`}><MessageCircleQuestion className="h-[16em] w-[16em]" />{o.actions[0]}</span>
              <span data-ink="" className={`${BUTTON} border border-red-200 bg-white text-[#9B1C1C]`}>{o.actions[1]}</span>
              <span data-ink="" className={`${BUTTON} flex-1 border border-[var(--banner-edge)] bg-white text-[var(--ink)]`}>{o.actions[2]}</span>
              <span data-ink="" className={`${BUTTON} flex-1 bg-[var(--forest)] text-white`}>{o.actions[3]}</span>
            </div>
          </div>
        </div>
        <div className="rounded-[16em] border border-[var(--banner-edge)] bg-white p-[24em]">
          <p data-ink="" className="text-[18em] font-medium text-[var(--ink)]">{PHONE_HOME.nextHeading}</p>
        </div>
      </div>
      <nav data-phone-part="bottom-bar" className="flex shrink-0 items-center justify-between border-t border-[var(--banner-edge)] bg-[var(--canvas)] px-[8em] pb-[22em] pt-[8em]">
        {INTERPRETER_BOTTOM_NAV.map((item, i) => (
          <span key={item.href} data-nav-label={item.label} data-nav-active={i === 0 ? "true" : undefined} className={`flex flex-col items-center justify-center rounded-[16em] py-[8em] ${item.exact ? "px-[20em]" : "px-[16em]"} ${i === 0 ? "bg-[var(--tint)] text-[var(--tint-ink)]" : "text-[var(--sage)]"}`}>
            <item.Icon className="mb-[4em] h-[20em] w-[20em]" />
            <span data-ink="" className="text-[10em] font-medium">{item.label}</span>
          </span>
        ))}
      </nav>
    </div>
  );
}
