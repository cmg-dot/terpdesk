import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { INTAKE, INVOICE_PREVIEW, MILEAGE, PHONE_WEEK, ROSTER_RULE } from "@/components/marketing/showcaseData";
import { TOUR, TOUR_HEADING } from "@/components/marketing/content";

(globalThis as { React?: typeof React }).React = React;

/** The product tour: three workflow rows, each with its copy as real text and a drawing hidden from screen readers. */

const page = async (): Promise<string> => {
  const { LandingPage } = await import("@/components/marketing/LandingPage");
  return renderToStaticMarkup(React.createElement(LandingPage, { workspaceHref: null }));
};
const text = (html: string): string => html.replace(/<script[\s\S]*?<\/script>/g, " ").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#x27;/g, "'").replace(/\s+/g, " ");
const row = (html: string, id: string): string => {
  const start = html.indexOf(`data-tour="${id}"`);
  assert.ok(start > 0, `row ${id}`);
  const next = html.indexOf("data-tour=", start + 10);
  const end = next > 0 ? next : html.indexOf("</section>", start);
  return html.slice(start, end);
};

const READY = TOUR.filter((t) => t.id !== "roster");

describe("the product tour", () => {
  it("comes after the hero and before the features", async () => {
    const html = await page();
    const hero = html.indexOf('id="hero-title"');
    const tour = html.indexOf('id="product"');
    const features = html.indexOf('id="features"');
    assert.ok(hero > 0 && tour > hero && features > tour);
  });
  it("has its heading and no hidden content in the server HTML", async () => {
    const html = await page();
    assert.ok(text(html).includes(TOUR_HEADING));
    assert.ok(!/opacity:\s*0(?![.\d])/.test(html));
  });
  it("gives each row an h3, its paragraph and its bullets as text", async () => {
    const html = await page();
    for (const t of TOUR) {
      const r = row(html, t.id);
      assert.ok(r.includes(`>${t.title}</h3>`), t.id);
      const rt = text(r);
      assert.ok(rt.includes(t.body), t.id);
      for (const b of t.bullets) assert.ok(rt.includes(b), `${t.id}: ${b}`);
    }
  });
  it("hides every drawing from screen readers", async () => {
    const html = await page();
    for (const t of READY) assert.ok(/data-visual=""[^>]*aria-hidden="true"|aria-hidden="true"[^>]*data-visual=""/.test(row(html, t.id)), t.id);
  });
});

describe("the intake row", () => {
  it("says staff review the draft before it is offered, and never says instant", async () => {
    const t = text(row(await page(), "intake"));
    assert.match(t, /review/i);
    assert.match(t, /offered/i);
    assert.ok(!/instant/i.test(t));
  });
  it("draws the email, the draft and the offer chips, with initials only", async () => {
    const r = row(await page(), "intake");
    const t = text(r);
    assert.ok(t.includes(INTAKE.subject) && t.includes(INTAKE.draftHeading) && t.includes(INTAKE.offeredHeading));
    for (const d of INTAKE.draft) assert.ok(t.includes(d.label) && t.includes(d.value), d.label);
    for (const w of INTAKE.offeredTo) assert.ok(t.includes(w), w);
    assert.ok(!r.includes("@"));
  });
});

describe("the roster row", () => {
  it("shows the real screenshot with alt text and size, loaded lazily, beside the travel-time rule", async () => {
    const r = row(await page(), "roster");
    const img = (r.match(/<img [^>]*>/g) ?? [])[0] ?? "";
    assert.match(img, /showcase-roster/);
    assert.match(img, /alt="[^"]{40,}"/);
    assert.match(img, /width="1024"/);
    assert.match(img, /height="720"/);
    assert.ok(!/fetchpriority="high"/i.test(img));
    const t = text(r);
    assert.ok(t.includes(ROSTER_RULE.title) && t.includes(ROSTER_RULE.yes) && t.includes(ROSTER_RULE.no));
  });
  it("is not hidden from screen readers, because the screenshot and the rule are real content", async () => {
    const r = row(await page(), "roster");
    assert.ok(!/data-visual=""[^>]*aria-hidden/.test(r));
  });
  it("mentions credentials only as the real screen has them (the alt text and the copy), not on a drawn chip", async () => {
    const r = row(await page(), "roster");
    const withoutAlt = r.replace(/alt="[^"]*"/g, "").replace(/<figcaption[\s\S]*?<\/figcaption>/g, "");
    const visual = withoutAlt.slice(withoutAlt.indexOf("data-visual"));
    assert.ok(!/credential/i.test(visual));
  });
});

describe("the mobile row", () => {
  it("draws a phone with the week, the mileage totals and the INV-0001 preview marked Coming soon", async () => {
    const r = row(await page(), "mobile");
    const t = text(r);
    assert.ok(r.includes('data-device="phone"'));
    for (const s of [PHONE_WEEK[0].title, MILEAGE.reported.label, MILEAGE.approved.label, INVOICE_PREVIEW.number, INVOICE_PREVIEW.chip, INVOICE_PREVIEW.totalLabel]) assert.ok(t.includes(s), s);
    for (const l of INVOICE_PREVIEW.lines) assert.ok(t.includes(l.hours) && t.includes(l.miles));
  });
  it("shows no money: no dollar sign and no decimal amount beside a currency word", async () => {
    const t = text(row(await page(), "mobile"));
    assert.ok(!t.includes("$") && !/\b(usd|dollars?)\b/i.test(t));
  });
  it("hides the phone from screen readers", async () => assert.ok(/data-visual=""[^>]*aria-hidden="true"|aria-hidden="true"[^>]*data-visual=""/.test(row(await page(), "mobile"))));
});

describe("the drawings add no script", () => {
  it("has no use client, framer-motion or hook in tour/ or device/", () => {
    for (const dir of ["tour", "device"]) {
      const full = join(process.cwd(), "src", "components", "marketing", dir);
      for (const f of readdirSync(full)) assert.ok(!/"use client"|framer-motion|\buse[A-Z]\w*\(/.test(readFileSync(join(full, f), "utf8")), `${dir}/${f}`);
    }
  });
});
