import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { CALENDAR_DAY, REQUESTS_SCREEN, REQUEST_ROWS } from "@/components/marketing/showcaseData";

(globalThis as { React?: typeof React }).React = React;

/** The three drawn screens, as the server sends them: plain markup, hidden from screen readers, all text from showcaseData. */

const text = (html: string): string => html.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ");
const draw = async (name: "RequestsScreen" | "CalendarDayScreen" | "PhoneHomeScreen"): Promise<string> => {
  const mod = await import(`@/components/marketing/device/${name}`);
  return renderToStaticMarkup(React.createElement(mod[name]));
};

describe("RequestsScreen", () => {
  it("shows the title, the action, the tabs and every request row with its status", async () => {
    const t = text(await draw("RequestsScreen"));
    assert.ok(t.includes(REQUESTS_SCREEN.title) && t.includes(REQUESTS_SCREEN.action));
    for (const tab of REQUESTS_SCREEN.tabs) assert.ok(t.includes(tab.label) && t.includes(String(tab.count)));
    for (const r of REQUEST_ROWS) assert.ok(t.includes(r.title) && t.includes(r.status) && t.includes(r.meta), r.title);
  });
  it("truncates a long title instead of widening the row", async () => assert.ok((await draw("RequestsScreen")).includes("truncate")));
  it("marks its text so the browser test can find it", async () => assert.ok(((await draw("RequestsScreen")).match(/data-ink/g) ?? []).length >= 12));
});

describe("CalendarDayScreen", () => {
  it("shows the title, both modes, the Month / Week / Day switch with Day active, and the date", async () => {
    const html = await draw("CalendarDayScreen");
    const t = text(html);
    assert.ok(t.includes(CALENDAR_DAY.title) && t.includes(CALENDAR_DAY.mode) && t.includes(CALENDAR_DAY.otherMode) && t.includes(CALENDAR_DAY.dateLine));
    const views = Array.from(html.matchAll(/data-view="([^"]+)"/g), (m) => m[1]);
    assert.deepEqual(views, [...CALENDAR_DAY.views]);
    assert.deepEqual(Array.from(html.matchAll(/data-view="([^"]+)"[^>]*data-view-active="true"/g), (m) => m[1]), ["Day"]);
  });
  it("draws each appointment as a full Day card: title, time, Organization and status", async () => {
    const t = text(await draw("CalendarDayScreen"));
    for (const c of CALENDAR_DAY.cards) for (const s of [c.title, c.time, `Organization: ${c.organization}`, c.status]) assert.ok(t.includes(s), s);
  });
  it("never cuts a title: no card title is truncated", async () => {
    const html = await draw("CalendarDayScreen");
    const titles = Array.from(html.matchAll(/<[^>]*data-card-title[^>]*>/g), (m) => m[0]);
    assert.equal(titles.length, CALENDAR_DAY.cards.length);
    for (const tag of titles) assert.ok(!tag.includes("truncate"), tag);
  });
  it("replaces the old week grid", () => assert.ok(!existsSync(join(process.cwd(), "src", "components", "marketing", "device", "CalendarScreen.tsx"))));
});

describe("the desktop rail", () => {
  it("shows the real agency nav's first four icons", async () => {
    const html = await draw("RequestsScreen");
    const rail = html.slice(html.indexOf("data-rail"), html.indexOf("</div>", html.indexOf("data-rail")));
    assert.equal((rail.match(/<svg/g) ?? []).length, 4);
  });
});

describe("DeviceFrame", () => {
  it("is aria-hidden, says which device it is, and holds its children", async () => {
    const { DeviceFrame } = await import("@/components/marketing/device/DeviceFrame");
    for (const kind of ["browser", "tablet", "phone"] as const) {
      const html = renderToStaticMarkup(React.createElement(DeviceFrame, { kind, children: React.createElement("p", null, "inside") }));
      assert.match(html, new RegExp(`<div[^>]*data-device="${kind}"`));
      assert.match(html, /aria-hidden="true"/);
      assert.ok(html.includes("inside"));
    }
  });
});

describe("every drawing", () => {
  it("has no dollar sign and no image", async () => {
    for (const n of ["RequestsScreen", "CalendarDayScreen", "PhoneHomeScreen"] as const) {
      const html = await draw(n);
      assert.ok(!html.includes("$") && !/<img/.test(html), n);
    }
  });
});

describe("the drawings add no JavaScript", () => {
  it("has no use client, framer-motion or hook in device/ or tour/", () => {
    for (const dir of ["device", "tour"]) {
      const full = join(process.cwd(), "src", "components", "marketing", dir);
      if (!existsSync(full)) continue;
      for (const f of readdirSync(full)) {
        const src = readFileSync(join(full, f), "utf8");
        assert.ok(!/"use client"|framer-motion|\buse[A-Z]\w*\(/.test(src), `${dir}/${f}`);
      }
    }
  });
});

describe("the drawings scale with their frame", () => {
  const dir = join(process.cwd(), "src", "components", "marketing", "device");
  it("sizes every screen in em (no fixed pixel text size), so a smaller stage shrinks the picture instead of overflowing it", () => {
    for (const f of ["RequestsScreen.tsx", "CalendarDayScreen.tsx"]) {
      const src = readFileSync(join(dir, f), "utf8");
      assert.ok(!/text-\[\d+(\.\d+)?px\]/.test(src), `${f}: a pixel text size`);
      assert.ok(src.includes("SCREEN_ROOT") && src.includes("screenScale("), f);
    }
  });
  it("makes each frame a size container from 1280px, where the stage scales the devices", () => {
    assert.ok(readFileSync(join(dir, "DeviceFrame.tsx"), "utf8").includes("xl:[container-type:inline-size]"));
  });
  it("draws every screen with a font-size variable that is a share of its frame's width", async () => {
    for (const n of ["RequestsScreen", "CalendarDayScreen"] as const) assert.match(await draw(n), /--fs:\d+(\.\d+)?cqw/, n);
  });
});

describe("the smallest drawn text stays readable", () => {
  // The narrowest stage where the devices overlap: a 1280px window (STAGE_AREA_AT_1280). The phone is drawn in design pixels and checked in phone.test.ts.
  it("is at least 10px at the narrowest three-device width, for the desktop and tablet screens", async () => {
    const { DEVICES, STAGE_AREA_AT_1280 } = await import("@/components/marketing/showcaseGeometry");
    const { SCREEN_EM_WIDTH } = await import("@/components/marketing/device/DeviceFrame");
    const area = STAGE_AREA_AT_1280;
    const cases = [["RequestsScreen", "browser", "desktop", 2], ["CalendarDayScreen", "tablet", "tablet", 14]] as const;
    for (const [file, kind, device, border] of cases) {
      const src = readFileSync(join(process.cwd(), "src", "components", "marketing", "device", `${file}.tsx`), "utf8");
      const sizes = Array.from(src.matchAll(/text-\[([0-9.]+)em\]/g), (m) => Number(m[1]));
      const base = (DEVICES[device].box.w * area / 1000 - border) / SCREEN_EM_WIDTH[kind];
      assert.ok(sizes.length > 3, file);
      assert.ok(Math.min(...sizes) * base >= 9.95, `${file}: ${(Math.min(...sizes) * base).toFixed(2)}px`);
    }
  });
});
