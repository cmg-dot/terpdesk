import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { FAQ } from "@/components/marketing/content";
import { faqMotion } from "@/components/marketing/motionRules";

(globalThis as { React?: typeof React }).React = React;

/** The Questions accordion: native details until the page has hydrated, then buttons that animate their answers open and shut. */

const text = (html: string): string => html.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#x27;/g, "'").replace(/\s+/g, " ");
const section = async (): Promise<string> => {
  const { MotionRoot } = await import("@/components/marketing/MotionRoot");
  const { FaqSection } = await import("@/components/marketing/FaqSection");
  return renderToStaticMarkup(React.createElement(MotionRoot, null, React.createElement(FaqSection)));
};
const disclosure = async (open: boolean): Promise<string> => {
  const { MotionRoot } = await import("@/components/marketing/MotionRoot");
  const { FaqDisclosure } = await import("@/components/marketing/FaqDisclosure");
  return renderToStaticMarkup(React.createElement(MotionRoot, null, React.createElement(FaqDisclosure, { id: "faq-0", q: "A question?", a: "The full answer.", open, onToggle: () => undefined })));
};

describe("the FAQ as the server sends it (no JavaScript needed)", () => {
  it("is native details elements holding every question and every answer, closed", async () => {
    const html = await section();
    assert.equal((html.match(/<details[\s>]/g) ?? []).length, FAQ.length);
    assert.ok(!/<details[^>]*\sopen[\s=>]/.test(html));
    const t = text(html);
    for (const f of FAQ) assert.ok(t.includes(f.q) && t.includes(f.a), f.q);
  });
  it("has no button, and nothing hidden by script, before the page has hydrated", async () => {
    const html = await section();
    assert.ok(!html.includes("<button") && !html.includes("aria-expanded"));
    assert.ok(!/opacity:\s*0(?![.\d])/.test(html));
  });
});

describe("the FAQ once the page has hydrated (FaqDisclosure)", () => {
  it("is a button in a heading with aria-expanded false and aria-controls pointing at a panel that exists even while closed (at no height), so find-in-page and crawlers still have the answer", async () => {
    const html = await disclosure(false);
    assert.match(html, /<h3[^>]*><button[^>]*aria-expanded="false"[^>]*aria-controls="faq-0-panel"|<h3[^>]*><button[^>]*aria-controls="faq-0-panel"[^>]*aria-expanded="false"/);
    assert.ok(html.includes("A question?"));
    assert.ok(html.includes('id="faq-0-panel"') && html.includes("The full answer."));
    assert.match(html, /height:0/);
    assert.match(html, /opacity:0/);
  });
  it("when open has aria-expanded true and the answer in a labelled region with the id the button controls", async () => {
    const html = await disclosure(true);
    assert.match(html, /aria-expanded="true"/);
    assert.match(html, /<div[^>]*id="faq-0-panel"[^>]*role="region"[^>]*aria-labelledby="faq-0-button"|<div[^>]*role="region"[^>]*id="faq-0-panel"/);
    assert.match(html, /id="faq-0-button"/);
    assert.ok(html.includes("The full answer."));
  });
  it("is at least 44px high to tap, and keeps the page's focus ring", async () => {
    const html = await disclosure(false);
    assert.match(html, /min-h-11/);
    assert.match(html, /focus-visible:ring-2/);
  });
  it("turns the plus into a cross by rotating it, only while open, and hides the symbol from screen readers", async () => {
    const closed = await disclosure(false);
    const open = await disclosure(true);
    const icon = (h: string) => h.match(/<span[^>]*data-faq-icon[^>]*>/)?.[0] ?? "";
    assert.match(icon(open), /aria-hidden="true"/);
    assert.match(icon(open), /rotate\(45deg\)/);
    assert.ok(!/rotate\(45deg\)/.test(icon(closed)), icon(closed));
  });
});

describe("faqMotion", () => {
  it("opens and closes in a third of a second, and instantly for someone who asked for less motion", () => {
    assert.equal(faqMotion(false).duration, 0.35);
    assert.equal(faqMotion(true).duration, 0);
  });
});

describe("the FAQ code", () => {
  it("animates height and opacity of an always-mounted panel, and switches to buttons only after hydration (useArmed)", async () => {
    const { readFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const dir = join(process.cwd(), "src", "components", "marketing");
    const disc = readFileSync(join(dir, "FaqDisclosure.tsx"), "utf8");
    // No AnimatePresence: it exists to unmount a closing element, and the answer must stay in the page (find-in-page, crawlers).
    assert.match(disc, /height:\s*0/);
    assert.match(disc, /height:\s*"auto"/);
    assert.match(disc, /opacity/);
    assert.match(disc, /useReducedMotion/);
    // A closed answer is hidden "until-found": the browser opens it when find-in-page matches inside it (React 18 can not set that value as a prop).
    assert.match(disc, /until-found/);
    assert.match(disc, /beforematch/);
    assert.ok(!/\{open && \(/.test(disc), "the panel must stay mounted while closed");
    assert.match(readFileSync(join(dir, "FaqItem.tsx"), "utf8"), /useArmed\(\)/);
  });
});
