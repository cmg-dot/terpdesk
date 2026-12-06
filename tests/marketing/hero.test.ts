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
  it("has the roster screenshot with alt text, real dimensions and high fetch priority, and every image has alt and size", async () => {
    const html = await draw();
    const imgs = html.match(/<img [^>]*>/g) ?? [];
    assert.ok(imgs.length >= 1);
    for (const img of imgs) {
      assert.match(img, /alt="[^"]{12,}"/, img);
      assert.match(img, /width="\d+"/, img);
      assert.match(img, /height="\d+"/, img);
    }
    assert.ok(imgs.some((i) => /fetchpriority="high"/i.test(i) && i.includes("showcase-roster")));
  });
  it("shows the three badges, each inside an aria-hidden element, and says the cards are illustrations", async () => {
    const html = await draw();
    for (const b of BADGES) {
      // The badge's own element is an aria-hidden span, and its text sits inside it before that span closes.
      const at = html.indexOf(b.text);
      assert.ok(at > 0, b.text);
      const start = html.lastIndexOf('<span aria-hidden="true"', at);
      assert.ok(start >= 0 && !html.slice(start, at).includes("</span>"), b.text);
    }
    assert.ok(/illustration/i.test(html));
  });
  it("the coded cards use invented data only and are hidden from screen readers", async () => {
    const html = await draw();
    assert.ok(!/ASL Professionals|Harborview|Cascadia|Sound Transit|Christy|Ralph/.test(html));
    assert.ok(/data-preview-card/.test(html));
    for (const card of html.match(/<[^>]*data-preview-card[^>]*>/g) ?? []) assert.match(card, /aria-hidden="true"/);
  });
});

describe("the words we never use", () => {
  it("has none in the hero", async () => {
    const t = text(await draw("https://demo.example.test/login"));
    for (const [label, pattern] of [["HIPAA compliant", /hipaa[- ]compliant/i], ["zero PHI", /zero phi/i], ["a price", /\$/], ["a guarantee", /guarantee/i], ["an em-dash", new RegExp(String.fromCharCode(0x2014))]] as const) assert.ok(!pattern.test(t), label);
  });
});
