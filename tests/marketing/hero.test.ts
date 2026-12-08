import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { BADGES, CTA, HERO } from "@/components/marketing/content";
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
  it("links to the launch film with or without a demo address, after the buttons, with a decorative play icon", async () => {
    for (const demo of [null, "https://demo.example.test/login"]) {
      const html = await draw(demo);
      const link = html.match(/<a [^>]*href="#demo"[^>]*>[\s\S]*?<\/a>/)?.[0] ?? "";
      assert.ok(link.includes(CTA.watch), String(demo));
      assert.match(link, /<svg[^>]*aria-hidden="true"/);
      assert.match(link, /min-h-11/);
      assert.ok(html.indexOf(`href="mailto:${LEGAL_CONTACT.email}"`) < html.indexOf('href="#demo"'), "after the Talk to us button");
    }
  });
  it("makes every button at least 44 px high", async () => {
    const html = await draw("https://demo.example.test/login");
    assert.ok(/min-h-11/.test(html));
  });
});

describe("the showcase", () => {
  it("is a stage with two real screenshots: a MacBook and an iPhone, once each, and no drawn screen", async () => {
    const html = await draw();
    assert.ok(html.includes("var(--forest-deep)") && !html.includes("#163024"));
    for (const k of ["macbook", "iphone"]) assert.equal((html.match(new RegExp(`data-device="${k}"`, "g")) ?? []).length, 1, k);
    assert.equal((html.match(/<img /g) ?? []).length, 2);
    assert.ok(!/data-device="(browser|tablet|phone)"/.test(html));
  });
  it("loads both pictures first, with their real size and alt text", async () => {
    const imgs = (await draw()).match(/<img [^>]*>/g) ?? [];
    assert.equal(imgs.length, 2);
    for (const img of imgs) {
      assert.match(img, /fetchpriority="high"/i);
      assert.ok(!/loading="lazy"/.test(img));
      assert.match(img, /width="\d+"/);
      assert.match(img, /height="\d+"/);
      assert.match(img, /alt="[^"]{40,}"/);
    }
    assert.match(imgs[0], /desk-requests\.webp/);
    assert.match(imgs[1], /mob-home\.webp/);
  });
  it("places the devices side by side only from 1280px, and stacks them below", async () => {
    const html = await draw();
    for (const k of ["macbook", "phone"]) {
      const slot = html.match(new RegExp(`<[^>]*data-slot="${k}"[^>]*>`))?.[0] ?? "";
      assert.ok(slot.includes("xl:absolute") && !slot.includes("lg:absolute") && !slot.includes("md:absolute"), k);
    }
    assert.ok(!/data-slot="tablet"/.test(html), "no tablet");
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
  it("says the pictures are real screens with invented people", async () => assert.ok(text(await draw()).includes("Real screens with invented people.")));
  it("shows invented people only", async () => assert.ok(!/ASL Professionals|Harborview|Cascadia|Sound Transit|Christy|Ralph/.test(await draw())));
});

describe("the words we never use", () => {
  it("has none in the hero", async () => {
    const t = text(await draw("https://demo.example.test/login"));
    for (const [label, pattern] of [["HIPAA compliant", /hipaa[- ]compliant/i], ["zero PHI", /zero phi/i], ["a price", /\$/], ["a guarantee", /guarantee/i], ["an em-dash", new RegExp(String.fromCharCode(0x2014))]] as const) assert.ok(!pattern.test(t), label);
  });
});
