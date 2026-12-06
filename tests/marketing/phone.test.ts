import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import * as data from "@/components/marketing/showcaseData";
import { INTERPRETER_BOTTOM_NAV } from "@/components/interpreter/interpreterNav";
import { DEVICES, PHONE_BORDER, PHONE_DESIGN_W, STAGE_AREA_AT_1280 } from "@/components/marketing/showcaseGeometry";

(globalThis as { React?: typeof React }).React = React;

/** The hero phone: an authentic iPhone frame around the real interpreter Home (scrolled to "Your offers"). Invented job and person. */

const text = (html: string): string => html.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#x27;/g, "'").replace(/\s+/g, " ");
const screen = async (): Promise<string> => {
  const { PhoneHomeScreen } = await import("@/components/marketing/device/PhoneHomeScreen");
  return renderToStaticMarkup(React.createElement(PhoneHomeScreen));
};
const framed = async (): Promise<string> => {
  const { DeviceFrame } = await import("@/components/marketing/device/DeviceFrame");
  const { PhoneHomeScreen } = await import("@/components/marketing/device/PhoneHomeScreen");
  return renderToStaticMarkup(React.createElement(DeviceFrame, { kind: "phone", children: React.createElement(PhoneHomeScreen) }));
};
const strings = (value: unknown, out: string[] = []): string[] => {
  if (typeof value === "string") out.push(value);
  else if (Array.isArray(value)) value.forEach((v) => strings(v, out));
  else if (value && typeof value === "object") Object.values(value).forEach((v) => strings(v, out));
  return out;
};

describe("the phone's bottom bar", () => {
  it("is exactly the app's own bar: the same items in the same order, Home the active one", async () => {
    const html = await screen();
    const labels = Array.from(html.matchAll(/data-nav-label="([^"]+)"/g), (m) => m[1]);
    assert.deepEqual(labels, INTERPRETER_BOTTOM_NAV.map((i) => i.label));
    const active = Array.from(html.matchAll(/data-nav-label="([^"]+)"[^>]*data-nav-active="true"|data-nav-active="true"[^>]*data-nav-label="([^"]+)"/g), (m) => m[1] ?? m[2]);
    assert.deepEqual(active, ["Home"]);
  });
});

describe("the phone's header and offer card", () => {
  it("has the real sticky header: the name and role, a bell and a menu", async () => {
    const html = await screen();
    assert.ok(text(html).includes(`${data.PHONE_HOME.name} · ${data.PHONE_HOME.role}`));
    assert.ok(html.includes('data-phone-part="bell"') && html.includes('data-phone-part="menu"'));
  });
  it("has the Your offers card with the real offer card: title, date line, place, Solo, the deadline line", async () => {
    const t = text(await screen());
    const o = data.PHONE_HOME.offer;
    for (const s of [data.PHONE_HOME.heading, data.PHONE_HOME.countText, `Offer received: ${o.title}`, o.dateLine, o.placePrimary, o.tag, `Respond by ${o.respondBy} · ${o.footnote}`, data.PHONE_HOME.nextHeading, data.PHONE_HOME.openCalendar]) assert.ok(t.includes(s), s);
  });
  it("has the four buttons in the real order", async () => {
    const t = text(await screen());
    const at = data.PHONE_HOME.offer.actions.map((a) => t.indexOf(a, t.indexOf("Respond by")));
    assert.ok(at.every((i) => i > 0), at.join());
    assert.deepEqual([...at].sort((a, b) => a - b), at);
  });
  it("never says the dropped line, anywhere in the drawing data", () => {
    assert.deepEqual(strings({ ...data }).filter((s) => /no conflicts with your calendar/i.test(s)), []);
  });
});

describe("the iPhone frame", () => {
  it("has a dark bezel, a Dynamic Island, a status bar and a home indicator", async () => {
    const html = await framed();
    for (const part of ["bezel", "island", "status-bar", "home-indicator"]) assert.ok(html.includes(`data-phone-part="${part}"`), part);
    assert.ok(/data-phone-part="bezel"[^>]*border-\[var\(--ink\)\]|border-\[var\(--ink\)\][^>]*data-phone-part="bezel"/.test(html));
    assert.ok(html.includes('data-device="phone"') && html.includes('aria-hidden="true"'));
  });
  it("is a size container at every width, so it is a real-size phone that only shrinks in a narrower box", async () => {
    const html = await framed();
    assert.ok(/data-device="phone"[^>]*\[container-type:inline-size\]|\[container-type:inline-size\][^>]*data-device="phone"/.test(html));
  });
  it("is drawn in design pixels: one unit (--u) is a 340th of its frame's width, and no size is in em (em on an element that sets its own text size compounds)", async () => {
    assert.match(await screen(), /--u:calc\(100cqw ?\/ ?340\)/);
    const src = readFileSync(join(process.cwd(), "src", "components", "marketing", "device", "PhoneHomeScreen.tsx"), "utf8");
    assert.ok(!/-\[[0-9.]+em\]/.test(src), "an em size in the phone");
  });
});

describe("the phone's text sizes", () => {
  it("stay readable at the narrowest overlapped stage: body text 10px or more, the real 10px labels 8px or more", () => {
    const src = readFileSync(join(process.cwd(), "src", "components", "marketing", "device", "PhoneHomeScreen.tsx"), "utf8");
    const sizes = Array.from(src.matchAll(/text-\[length:calc\(var\(--u\)\*([0-9.]+)\)\]/g), (m) => Number(m[1]));
    const scale = (DEVICES.phone.box.w * STAGE_AREA_AT_1280 / 1000 - 2 * PHONE_BORDER) / PHONE_DESIGN_W;
    assert.ok(sizes.length > 8);
    for (const s of sizes) {
      const px = s * scale;
      assert.ok(px >= 8, `${s} gives ${px.toFixed(1)}px`);
      if (px < 10) assert.equal(s, 10, `${s} (${px.toFixed(1)}px) is body text under 10px; only the real 10px labels may be`);
    }
  });
});
