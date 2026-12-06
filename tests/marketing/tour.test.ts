import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { INTAKE, ROSTER_RULE } from "@/components/marketing/showcaseData";
import { HOURS_ROW, OPEN_TIMES, ROSTER_CALLOUT, WEBSITE_ROW } from "@/components/marketing/showcaseTourData";
import { TOUR, TOUR_HEADING } from "@/components/marketing/content";

(globalThis as { React?: typeof React }).React = React;

/** The product tour: five workflow rows, each with its copy as real text and a drawing (hidden from screen readers unless it is real content). */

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
const DRAWN = ["intake", "hours", "website"];

describe("the product tour", () => {
  it("comes after the hero and before the features", async () => {
    const html = await page();
    const hero = html.indexOf('id="hero-title"');
    const tour = html.indexOf('id="product"');
    const features = html.indexOf('id="features"');
    assert.ok(hero > 0 && tour > hero && features > tour);
  });
  it("has five rows, in order", () => assert.deepEqual(TOUR.map((t) => t.id), ["intake", "roster", "hours", "website", "standalone"]));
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
  it("hides every purely drawn picture from screen readers", async () => {
    const html = await page();
    for (const id of DRAWN) assert.ok(/data-visual=""[^>]*aria-hidden="true"|aria-hidden="true"[^>]*data-visual=""/.test(row(html, id)), id);
  });
});

describe("the tour's honest wording", () => {
  const all = TOUR.map((t) => [t.title, t.body, t.caption, ...t.bullets].join(" ")).join(" ");
  it("never says public link, straight onto the board, or that things appear on their own", () => {
    assert.ok(!/public link|straight onto|automatically appear|instant/i.test(all));
  });
  it("never shows an Invoiced chip, and calls billing preparation and personal invoices coming soon", async () => {
    assert.ok(!/invoiced/i.test(text(await page())));
    const byId = (id: string) => TOUR.find((t) => t.id === id)!;
    assert.match([byId("hours").body, ...byId("hours").bullets].join(" "), /billing preparation[^.]*coming soon/i);
    assert.match(byId("standalone").bullets.join(" "), /personal invoices are coming soon/i);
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
  it("calls out the credentials the real roster card shows, as drawn text", async () => {
    const r = row(await page(), "roster");
    const withoutAlt = r.replace(/alt="[^"]*"/g, "");
    assert.ok(text(withoutAlt).includes(ROSTER_CALLOUT.line));
    assert.ok(text(withoutAlt).includes(ROSTER_CALLOUT.note));
    assert.equal(ROSTER_CALLOUT.line, "Credentials: NIC Advanced");
  });
  it("is not hidden from screen readers, because the screenshot and the rule are real content", async () => {
    const r = row(await page(), "roster");
    assert.ok(!/data-visual=""[^>]*aria-hidden/.test(r));
  });
});

describe("the hours review row", () => {
  it("draws the real hours record: scheduled over actual with the difference, mileage, signature and status", async () => {
    const t = text(row(await page(), "hours"));
    const h = HOURS_ROW;
    for (const s of [h.heading, h.note, h.record.title, h.record.interpreter, h.record.date, `Scheduled ${h.record.scheduled}`, `Actual ${h.record.actual}`, h.record.difference, h.record.mileage, h.record.signed, h.record.status, h.actions.approve, h.actions.correction, h.footnote]) assert.ok(t.includes(s), s);
  });
  it("marks billing preparation Coming soon", async () => {
    const t = text(row(await page(), "hours"));
    assert.ok(t.includes(HOURS_ROW.billing.label) && t.includes(HOURS_ROW.billing.chip));
    assert.equal(HOURS_ROW.billing.chip, "Coming soon");
  });
  it("says approval is not pay or an invoice", async () => assert.match(text(row(await page(), "hours")), /not (a payment|create pay)|does not create pay/i));
});

describe("the drawings add no script", () => {
  it("has no use client, framer-motion or hook in tour/ or device/", () => {
    for (const dir of ["tour", "device"]) {
      const full = join(process.cwd(), "src", "components", "marketing", dir);
      for (const f of readdirSync(full)) assert.ok(!/"use client"|framer-motion|\buse[A-Z]\w*\(/.test(readFileSync(join(full, f), "utf8")), `${dir}/${f}`);
    }
  });
});

describe("the website requests and open times row", () => {
  it("draws the real Website requests list: heading, note, one guest request card with its chip, status and button", async () => {
    const t = text(row(await page(), "website"));
    const w = WEBSITE_ROW;
    for (const s of [w.heading, w.note, w.card.organization, w.card.when, ...w.card.chips, w.card.status, w.card.button]) assert.ok(t.includes(s), s);
  });
  it("draws the real read-only open-times page: name, zone line, expiry, days with times and one with none", async () => {
    const t = text(row(await page(), "website"));
    const o = OPEN_TIMES;
    for (const s of [o.name, o.zoneLine, o.expires, o.none, ...o.days.map((d) => d.label), ...o.days.flatMap((d) => d.ranges)]) assert.ok(t.includes(s), s);
  });
  it("says a request form sends a draft for staff review, and keeps open times apart from the board", () => {
    const w = TOUR.find((x) => x.id === "website")!;
    const copy = [w.body, ...w.bullets].join(" ");
    assert.match(copy, /request form/i);
    assert.match(copy, /draft/i);
    assert.match(copy, /staff review/i);
    const open = w.bullets.find((b) => /open times/i.test(b)) ?? "";
    assert.ok(open && !/request|board|appears|feeds/i.test(open), open);
    assert.match(open, /read-only/i);
  });
  it("is aria-hidden, drawn only", async () => {
    assert.ok(/data-visual=""[^>]*aria-hidden="true"|aria-hidden="true"[^>]*data-visual=""/.test(row(await page(), "website")));
  });
});
