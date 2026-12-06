import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { BADGES, HERO } from "@/components/marketing/content";
import { LEGAL_CONTACT } from "@/lib/legal/contact";

(globalThis as { React?: typeof React }).React = React;

/** The hero and the product showcase, as the server sends them. */

const draw = async (demoHref: string | null = null): Promise<string> => {
  const { MotionRoot } = await import("@/components/marketing/MotionRoot");
  const { Hero } = await import("@/components/marketing/Hero");
  return renderToStaticMarkup(React.createElement(MotionRoot, null, React.createElement(Hero, { demoHref, contactHref: `mailto:${LEGAL_CONTACT.email}` })));
};
const text = (html: string): string => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

describe("the headline", () => {
  it("is the one h1 and holds both lines, visible in the server HTML", async () => {
    const html = await draw();
    assert.equal((html.match(/<h1[\s>]/g) ?? []).length, 1);
    const h1 = html.slice(html.indexOf("<h1"), html.indexOf("</h1>"));
    assert.ok(text(h1).includes(HERO.headline[0]) && text(h1).includes(HERO.headline[1]));
    assert.ok(!/opacity:\s*0(?![.\d])/.test(html), "nothing is hidden on the server");
  });
  it("is followed by the two audience sentences", async () => {
    const t = text(await draw());
    assert.ok(t.includes(HERO.agencies) && t.includes(HERO.interpreters));
  });
});

describe("the calls to action", () => {
  it("always offers Talk to us by email, and the demo only when it is configured", async () => {
    const without = await draw();
    assert.ok(without.includes(`href="mailto:${LEGAL_CONTACT.email}"`) && text(without).includes("Talk to us"));
    assert.ok(!without.includes("Explore live demo"));
    const withDemo = await draw("https://demo.example.test/login");
    assert.ok(withDemo.includes('href="https://demo.example.test/login"') && text(withDemo).includes("Explore live demo"));
  });
  it("makes every button at least 44 px high", async () => {
    const html = await draw("https://demo.example.test/login");
    assert.ok(/min-h-11/.test(html));
  });
});

describe("the showcase", () => {
  it("is a drawn stage with no image in the hero", async () => {
    const html = await draw();
    assert.ok(!/<img /.test(html));
    assert.ok(html.includes("var(--forest-deep)") && !html.includes("#163024"));
  });
  it("has each of the three devices once in the server HTML", async () => {
    const html = await draw();
    const at = (k: string) => html.indexOf(`data-device="${k}"`);
    assert.ok(at("tablet") > 0 && at("browser") > 0 && at("phone") > 0);
    for (const k of ["tablet", "browser", "phone"]) assert.equal((html.match(new RegExp(`data-device="${k}"`, "g")) ?? []).length, 1, k);
  });
  it("hides the tablet below 768px", async () => {
    const slot = (await draw()).match(/<[^>]*data-slot="tablet"[^>]*>/)?.[0] ?? "";
    assert.ok(/class="(?:[^"]* )?hidden( |")/.test(slot) && slot.includes("md:block"), slot);
  });
  it("places the devices side by side only from 1280px and lets the desktop take the height of its drawing below that", async () => {
    const html = await draw();
    for (const k of ["desktop", "tablet", "phone"]) {
      const slot = html.match(new RegExp(`<[^>]*data-slot="${k}"[^>]*>`))?.[0] ?? "";
      assert.ok(slot.includes("xl:absolute") && !slot.includes("lg:absolute") && !slot.includes("md:absolute"), k);
    }
    const desktop = html.match(/<[^>]*data-slot="desktop"[^>]*>/)?.[0] ?? "";
    assert.ok(!desktop.includes(" h-[") && !desktop.includes('"h-['), "the desktop has no fixed height when stacked");
  });
  it("draws the phone at real size: as wide as its box up to 354px, and as tall as an iPhone", async () => {
    const slot = (await draw()).match(/<[^>]*data-slot="phone"[^>]*>/)?.[0] ?? "";
    assert.ok(slot.includes("max-w-[354px]") && slot.includes("aspect-[300/570]"), slot);
  });
  it("takes the stage proportions from the geometry, not a copy of its numbers", async () => {
    const html = await draw();
    assert.ok(html.includes("--aspect:1000 / 670") || html.includes("--aspect:1000/670"));
    assert.ok(!html.includes("aspect-[1000/"));
  });
  it("puts the three badges in a row above the devices, each inside an aria-hidden element", async () => {
    const html = await draw();
    const row = html.indexOf("data-badge-row");
    assert.ok(row > 0 && row < html.indexOf("data-device="));
    for (const b of BADGES) {
      const at = html.indexOf(b.text);
      assert.ok(at > row, b.text);
      const start = html.lastIndexOf('<span aria-hidden="true"', at);
      assert.ok(start >= 0 && !html.slice(start, at).includes("</span>"), b.text);
    }
  });
  it("says it is an illustration with invented data", async () => assert.ok(text(await draw()).includes("Illustration with invented data.")));
  it("uses invented data only, with every device hidden from screen readers", async () => {
    const html = await draw();
    assert.ok(!/ASL Professionals|Harborview|Cascadia|Sound Transit|Christy|Ralph/.test(html));
    for (const d of html.match(/<[^>]*data-device[^>]*>/g) ?? []) assert.match(d, /aria-hidden="true"/);
  });
});

describe("the words we never use", () => {
  it("has none in the hero", async () => {
    const t = text(await draw("https://demo.example.test/login"));
    for (const [label, pattern] of [["HIPAA compliant", /hipaa[- ]compliant/i], ["zero PHI", /zero phi/i], ["a price", /\$/], ["a guarantee", /guarantee/i], ["an em-dash", new RegExp(String.fromCharCode(0x2014))]] as const) assert.ok(!pattern.test(t), label);
  });
});
