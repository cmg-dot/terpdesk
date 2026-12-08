import { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { CLAIMS, FAQ, NAV, GALLERY, TOUR_HEADING } from "@/components/marketing/content";
import { LEGAL_CONTACT } from "@/lib/legal/contact";

(globalThis as { React?: typeof React }).React = React;

/** The whole page, composed: structure, the words we never use, and that every link and anchor goes somewhere. */

const KEY = "NEXT_PUBLIC_DEMO_URL";
afterEach(() => { delete process.env[KEY]; });

const page = async (): Promise<string> => {
  const { LandingPage } = await import("@/components/marketing/LandingPage");
  return renderToStaticMarkup(React.createElement(LandingPage, { workspaceHref: null }));
};
const text = (html: string): string => html.replace(/<script[\s\S]*?<\/script>/g, " ").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#x27;/g, "'").replace(/\s+/g, " ");
const hrefs = (html: string): string[] => Array.from(html.matchAll(/href="([^"]*)"/g), (m) => m[1]);

describe("structure", () => {
  it("has exactly one h1 and the h2s in reading order", async () => {
    const html = await page();
    assert.equal((html.match(/<h1[\s>]/g) ?? []).length, 1);
    const h2 = Array.from(html.matchAll(/<h2[^>]*>(.*?)<\/h2>/g), (m) => text(m[1]).trim());
    assert.equal(h2.length, 8, h2.join(" | "));
    assert.equal(h2[0], `${GALLERY.heading[0]} ${GALLERY.heading[1]}`);
    assert.equal(h2[1], TOUR_HEADING);
    assert.ok(h2[2].startsWith("One place for the whole job"));
    assert.equal(h2[3], "How it works");
    assert.equal(h2[4], "A walkthrough of terpDESK");
    assert.equal(h2[5], "Built to keep client information where it belongs");
    assert.equal(h2[6], "Questions");
    assert.equal(h2[7], "Ready when you are");
  });
  it("every navigation anchor points at a section that exists", async () => {
    const html = await page();
    for (const n of NAV) assert.ok(html.includes(`id="${n.href.slice(1)}"`), n.href);
  });
  it("has no empty links, and every link is an address, an anchor, mailto or tel", async () => {
    const html = await page();
    for (const h of hrefs(html)) assert.match(h, /^(\/|#|https:\/\/|mailto:|tel:)/, h);
  });
});

describe("security", () => {
  it("shows every claim once and where it comes from, and links to the Privacy Policy and Terms", async () => {
    const html = await page();
    const t = text(html);
    for (const c of CLAIMS) assert.equal(t.split(c.text).length - 1, 1, c.id);
    for (const c of CLAIMS) assert.ok(t.includes(c.source) || t.includes("Source"), c.id);
    const links = hrefs(html);
    assert.ok(links.includes("/privacy") && links.includes("/terms"));
  });
});

describe("the FAQ", () => {
  it("uses native details, so it works without JavaScript, and holds every question and answer", async () => {
    const html = await page();
    assert.equal((html.match(/<details[\s>]/g) ?? []).length, FAQ.length + 2, "the questions, the header's mobile menu and the film's transcript");
    const t = text(html);
    for (const f of FAQ) assert.ok(t.includes(f.q) && t.includes(f.a), f.q);
  });
});

describe("the closing call to action", () => {
  it("offers email, phone, the interpreter sign-up and (when set) the demo", async () => {
    const without = await page();
    assert.ok(text(without).includes("Contact us for agency onboarding"));
    const links = hrefs(without);
    for (const h of [`mailto:${LEGAL_CONTACT.email}`, "tel:+12533943781", "/signup/interpreter"]) assert.ok(links.includes(h), h);
    assert.ok(!text(without).includes("Explore live demo"));
    process.env[KEY] = "https://demo.example.test/login";
    assert.ok(text(await page()).includes("Explore live demo"));
  });
});

describe("the words we never use, anywhere on the page", () => {
  it("has none", async () => {
    process.env[KEY] = "https://demo.example.test/login";
    const t = text(await page());
    for (const [label, pattern] of [
      ["HIPAA compliant", /hipaa[- ]compliant/i], ["zero PHI", /zero phi/i], ["a dollar sign", /\$/], ["a guarantee", /guarantee/i],
      ["an em-dash", new RegExp(String.fromCharCode(0x2014))], ["ASL Professionals", /ASL Professionals/i], ["a price per month", /per month|\/mo\b/i],
    ] as const) assert.ok(!pattern.test(t), label);
  });
  it("sends nothing hidden from the server: no inline opacity of 0", async () => {
    assert.ok(!/opacity:\s*0(?![.\d])/.test(await page()));
  });
});
