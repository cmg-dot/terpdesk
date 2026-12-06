import { BatteryFull, Bell, MapPin, Menu, MessageCircleQuestion, Signal, User, Wifi } from "lucide-react";
import type { CSSProperties } from "react";
import { INTERPRETER_BOTTOM_NAV } from "@/components/interpreter/interpreterNav";
import { PHONE_HOME } from "@/components/marketing/showcaseData";
import { PHONE_DESIGN_W } from "@/components/marketing/showcaseGeometry";

/**
 * The hero phone's screen: the real interpreter Home on a phone, scrolled to "Your offers" (src/app/(interpreter)/layout.tsx, the Home page,
 * HomeOfferCard.tsx). It is drawn in design pixels: one unit (`--u`) is one pixel of a 340px-wide real phone, scaled by the frame's width,
 * so each size below is the app's own Tailwind size times that unit (the app's `p-4` is `p-[calc(var(--u)*16)]`, `text-[13px]` is
 * `text-[length:calc(var(--u)*13)]`). Not `em`: an em length on an element that also sets its own text size compounds with it.
 * The bottom bar is the app's own data. Greys are the page's tokens (not the app's gray utilities) so Dark Mode can not reach them.
 */
const SCALE: CSSProperties = { "--u": `calc(100cqw / ${PHONE_DESIGN_W})` } as CSSProperties;
const BUTTON = "inline-flex items-center justify-center rounded-full px-[calc(var(--u)*16)] py-[calc(var(--u)*8)] text-[length:calc(var(--u)*13)] font-medium";

export function PhoneHomeScreen() {
  const o = PHONE_HOME.offer;
  return (
    <div style={SCALE} className="flex h-full flex-col bg-[var(--canvas)] [font-size:calc(var(--u)*13)]">
      <div data-phone-part="status-bar" className="flex h-[calc(var(--u)*46)] shrink-0 items-end justify-between px-[calc(var(--u)*28)] pb-[calc(var(--u)*6)] text-[length:calc(var(--u)*15)] font-semibold text-[var(--ink)]">
        <span data-ink="">9:41</span>
        <span className="flex items-center gap-[calc(var(--u)*5)]"><Signal className="h-[calc(var(--u)*15)] w-[calc(var(--u)*15)]" /><Wifi className="h-[calc(var(--u)*15)] w-[calc(var(--u)*15)]" /><BatteryFull className="h-[calc(var(--u)*17)] w-[calc(var(--u)*17)]" /></span>
      </div>
      <div className="flex shrink-0 items-center justify-between px-[calc(var(--u)*16)] py-[calc(var(--u)*14)]">
        <span data-ink="" className="text-[length:calc(var(--u)*14)] font-medium text-[var(--sage)]">{PHONE_HOME.name} · {PHONE_HOME.role}</span>
        <span className="flex items-center gap-[calc(var(--u)*22)] text-[var(--sage)]">
          <Bell data-phone-part="bell" className="h-[calc(var(--u)*20)] w-[calc(var(--u)*20)]" /><Menu data-phone-part="menu" className="h-[calc(var(--u)*24)] w-[calc(var(--u)*24)]" />
        </span>
      </div>
      <div className="min-h-0 flex-1 space-y-[calc(var(--u)*16)] overflow-hidden px-[calc(var(--u)*16)] pt-[calc(var(--u)*4)]">
        <div className="rounded-[calc(var(--u)*16)] border border-[var(--banner-edge)] bg-white p-[calc(var(--u)*24)]">
          <div className="mb-[calc(var(--u)*18)] flex items-center justify-between">
            <p data-ink="" className="text-[length:calc(var(--u)*18)] font-medium text-[var(--ink)]">{PHONE_HOME.heading}</p>
            <span data-ink="" className="text-[length:calc(var(--u)*12)] text-[var(--sage)]">{PHONE_HOME.countText}</span>
          </div>
          <div className="flex flex-col gap-[calc(var(--u)*12)] rounded-[calc(var(--u)*12)] border border-[var(--banner-edge)] bg-[var(--canvas)] p-[calc(var(--u)*16)]">
            <div className="flex items-start gap-[calc(var(--u)*12)]">
              <span className="mt-[calc(var(--u)*8)] h-[calc(var(--u)*8)] w-[calc(var(--u)*8)] shrink-0 rounded-full bg-[#9B1C1C]" />
              <div className="min-w-0 flex-1">
                <p data-ink="" className="mb-[calc(var(--u)*4)] text-[length:calc(var(--u)*15)] font-medium text-[var(--ink)]">Offer received: {o.title}</p>
                <p data-ink="" className="text-[length:calc(var(--u)*12)] font-semibold uppercase tracking-wide text-[var(--date-ink)]">{o.dateLine}</p>
                <p className="mt-[calc(var(--u)*4)] flex items-start gap-[calc(var(--u)*6)] text-[length:calc(var(--u)*13)] leading-snug"><MapPin className="mt-[calc(var(--u)*2)] h-[calc(var(--u)*14)] w-[calc(var(--u)*14)] shrink-0 text-[var(--sage)]" /><span data-ink="" className="font-medium text-[var(--ink)]">{o.placePrimary}</span></p>
                <span data-ink="" className="mt-[calc(var(--u)*8)] inline-flex items-center gap-[calc(var(--u)*4)] rounded-full bg-[var(--surface)] px-[calc(var(--u)*10)] py-[calc(var(--u)*2)] text-[length:calc(var(--u)*12)] font-medium text-[var(--forest-soft)]"><User className="h-[calc(var(--u)*14)] w-[calc(var(--u)*14)]" />{o.tag}</span>
                <p data-ink="" className="mt-[calc(var(--u)*4)] text-[length:calc(var(--u)*12)] text-[var(--sage)]">Respond by {o.respondBy} · {o.footnote}</p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-[calc(var(--u)*8)] border-t border-[var(--banner-edge)] pt-[calc(var(--u)*12)]">
              <span data-ink="" className={`${BUTTON} gap-[calc(var(--u)*6)] border border-[var(--banner-edge)] bg-white text-[var(--ink)]`}><MessageCircleQuestion className="h-[calc(var(--u)*16)] w-[calc(var(--u)*16)]" />{o.actions[0]}</span>
              <span data-ink="" className={`${BUTTON} border border-red-200 bg-white text-[#9B1C1C]`}>{o.actions[1]}</span>
              <span data-ink="" className={`${BUTTON} flex-1 border border-[var(--banner-edge)] bg-white text-[var(--ink)]`}>{o.actions[2]}</span>
              <span data-ink="" className={`${BUTTON} flex-1 bg-[var(--forest)] text-white`}>{o.actions[3]}</span>
            </div>
          </div>
        </div>
        <div className="flex items-center justify-between gap-[calc(var(--u)*8)]">
          <p data-ink="" className="text-[length:calc(var(--u)*18)] font-medium text-[var(--ink)]">{PHONE_HOME.nextHeading}</p>
          <span data-ink="" className="whitespace-nowrap text-[length:calc(var(--u)*13)] font-medium text-[var(--sage)]">{PHONE_HOME.openCalendar}</span>
        </div>
      </div>
      <nav data-phone-part="bottom-bar" className="flex shrink-0 items-center justify-between border-t border-[var(--banner-edge)] bg-[var(--canvas)] px-[calc(var(--u)*8)] pb-[calc(var(--u)*22)] pt-[calc(var(--u)*8)]">
        {INTERPRETER_BOTTOM_NAV.map((item, i) => (
          <span key={item.href} data-nav-label={item.label} data-nav-active={i === 0 ? "true" : undefined} className={`flex flex-col items-center justify-center rounded-[calc(var(--u)*16)] py-[calc(var(--u)*8)] ${item.exact ? "px-[calc(var(--u)*20)]" : "px-[calc(var(--u)*16)]"} ${i === 0 ? "bg-[var(--tint)] text-[var(--tint-ink)]" : "text-[var(--sage)]"}`}>
            <item.Icon className="mb-[calc(var(--u)*4)] h-[calc(var(--u)*20)] w-[calc(var(--u)*20)]" />
            <span data-ink="" className="text-[length:calc(var(--u)*10)] font-medium">{item.label}</span>
          </span>
        ))}
      </nav>
    </div>
  );
}
