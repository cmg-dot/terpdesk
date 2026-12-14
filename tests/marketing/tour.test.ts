import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { INTAKE, ROSTER_RULE } from "@/components/marketing/showcaseData";
import { AUDIENCES, TOUR, TOUR_HEADING, buildTour } from "@/components/marketing/content";

(globalThis as { React?: typeof React }).React = React;

/** The product tour: five workflow rows, each an editorial row (a bold lead and a light rest, copy as real text) beside a picture. */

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
const imgs = (html: string): string[] => html.match(/<img [^>]*>/g) ?? [];
const SHOT_ROWS: Record<string, string[]> = { roster: ["desk-interpreters"], hours: ["desk-hours"], website: ["desk-website"], standalone: ["mob-work", "mob-prep"] };

describe("the product tour", () => {
  it("comes after the gallery and before the features", async () => {
    const html = await page();
    const gallery = html.indexOf('id="gallery-title"');
    const tour = html.indexOf('id="product"');
    const features = html.indexOf('id="features"');
    assert.ok(gallery > 0 && tour > gallery && features > tour);
  });
  it("has five rows, in order", () => assert.deepEqual(TOUR.map((t) => t.id), ["intake", "roster", "hours", "website", "standalone"]));
  it("has its heading and no hidden content in the server HTML", async () => {
    const html = await page();
    assert.ok(text(html).includes(TOUR_HEADING));
    assert.ok(!/opacity:\s*0(?![.\d])/.test(html));
  });
  it("gives each row an editorial h3 (a bold lead, a light rest), its paragraph and its bullets as text", async () => {
    const html = await page();
    for (const t of TOUR) {
      assert.ok(t.title.startsWith(t.lead) && t.lead.length > 3 && t.lead.length < t.title.length, t.id);
      const r = row(html, t.id);
      const h3 = r.slice(r.indexOf("<h3"), r.indexOf("</h3>"));
      assert.match(h3, /font-bold/, t.id);
      assert.match(h3, /font-light/, t.id);
      assert.equal(text(h3).trim(), t.title, t.id);
      const rt = text(r);
      assert.ok(rt.includes(t.body), t.id);
      for (const b of t.bullets) assert.ok(rt.includes(b), `${t.id}: ${b}`);
    }
  });
});

describe("the screenshots in the tour", () => {
  it("show the right real screens in each row, as images with alt text, their real size and lazy loading", async () => {
    const html = await page();
    for (const [id, shots] of Object.entries(SHOT_ROWS)) {
      const found = imgs(row(html, id));
      assert.deepEqual(found.map((i) => i.match(/shots\/([a-z-]+)\.webp/)?.[1]), shots, id);
      for (const img of found) {
        assert.match(img, /alt="[^"]{40,}"/);
        assert.match(img, /width="\d+"/);
        assert.match(img, /height="\d+"/);
        assert.match(img, /loading="lazy"/);
      }
    }
  });
  it("are real content (not hidden from screen readers); only the drawn email picture is", async () => {
    const html = await page();
    for (const id of Object.keys(SHOT_ROWS)) assert.ok(!/data-visual=""[^>]*aria-hidden/.test(row(html, id)), id);
    assert.ok(/data-visual=""[^>]*aria-hidden="true"|aria-hidden="true"[^>]*data-visual=""/.test(row(html, "intake")));
  });
  it("show the standalone row's own screens: My work and Prep, never the agency's Mileage page", async () => {
    const r = row(await page(), "standalone");
    assert.ok(!r.includes("mob-mileage"));
    const t = text(r) + " " + TOUR.filter((x) => x.id === "standalone").map((x) => [x.body, x.caption, ...x.bullets].join(" ")).join(" ");
    assert.ok(!/approved by agencies|agencies approved|reported for reimbursement/i.test(t));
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
  it("shows the Interpreters screenshot and, under it, the travel-time rule as real text", async () => {
    const r = row(await page(), "roster");
    const t = text(r);
    assert.ok(t.includes(ROSTER_RULE.title) && t.includes(ROSTER_RULE.yes) && t.includes(ROSTER_RULE.no));
    assert.ok(r.indexOf("desk-interpreters") < r.indexOf(ROSTER_RULE.title));
  });
});

describe("the tour's honest wording", () => {
  const all = TOUR.map((t) => [t.title, t.body, t.caption, ...t.bullets].join(" ")).join(" ");
  it("never says public link, straight onto the board, or that things appear on their own", () => assert.ok(!/public link|straight onto|automatically appear|instant/i.test(all)));
  it("never shows an Invoiced chip, calls billing preparation coming soon, and offers personal invoices as live", async () => {
    assert.ok(!/invoiced/i.test(text(await page())));
    const byId = (id: string) => TOUR.find((t) => t.id === id)!;
    assert.match([byId("hours").body, ...byId("hours").bullets].join(" "), /billing preparation[^.]*coming soon/i);
    assert.ok(byId("standalone").bullets.includes("Turn your own jobs into numbered invoices for the organizations you bill directly."));
    assert.ok(!/coming soon/i.test(byId("standalone").bullets.join(" ")));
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
  it("says the standalone row works without an agency, with the sourced privacy wording", () => {
    const s = TOUR.find((x) => x.id === "standalone")!;
    assert.match(s.body, /no agency/i);
    assert.match(s.body, /Interpreter Pro/);
    assert.ok(s.bullets.join(" ").includes("jobs, expenses, CEUs and glossary"));
  });
  it("says approval is not pay or an invoice", async () => assert.match(text(row(await page(), "hours")), /not (a payment|create pay)|does not create pay/i));
});

describe("the drawings and frames add no script", () => {
  it("has no use client, framer-motion or hook in tour/ or device/", () => {
    for (const dir of ["tour", "device"]) {
      const full = join(process.cwd(), "src", "components", "marketing", dir);
      for (const f of readdirSync(full)) assert.ok(!/"use client"|framer-motion|\buse[A-Z]\w*\(/.test(readFileSync(join(full, f), "utf8")), `${dir}/${f}`);
    }
  });
});

describe("the retired drawings are gone", () => {
  it("has none of the hand-drawn screens, their data, or the old roster screenshot", () => {
    for (const rel of [
      ["src", "components", "marketing", "tour", "HoursReviewVisual.tsx"],
      ["src", "components", "marketing", "tour", "WebsiteOpenTimesVisual.tsx"],
      ["src", "components", "marketing", "tour", "StandaloneVisual.tsx"],
      ["src", "components", "marketing", "showcaseTourData.ts"],
      ["public", "marketing", "showcase-roster.webp"],
    ]) assert.ok(!existsSync(join(process.cwd(), ...rel)), rel.join("/"));
  });
});

describe("the tour rows on a narrow phone", () => {
  it("let a picture shrink to the screen instead of widening the page: a one-column grid whose items have min-w-0", async () => {
    const html = await page();
    for (const t of TOUR) {
      const r = row(html, t.id);
      const open = html.slice(html.lastIndexOf("<article", html.indexOf(`data-tour="${t.id}"`)), html.indexOf(`data-tour="${t.id}"`) + 120);
      assert.ok(open.includes("grid-cols-1"), `${t.id}: grid-cols-1`);
      assert.ok((r.match(/min-w-0/g) ?? []).length >= 2, `${t.id}: items with min-w-0`);
    }
  });
});

describe("Coming soon follows the features' own status (content.ts is the one switch)", () => {
  const copy = (rows: ReturnType<typeof buildTour>, id: string): string => rows.filter((r) => r.id === id).map((r) => [r.body, r.caption, ...r.bullets].join(" ")).join(" ");
  it("says coming soon while billing and personal invoices are soon, and stops when they are live", () => {
    const soon = buildTour({ billing: "soon", invoices: "soon" });
    const live = buildTour({ billing: "live", invoices: "live" });
    assert.match(copy(soon, "hours"), /billing preparation[^.]*coming soon/i);
    assert.match(copy(soon, "standalone"), /personal invoices are coming soon/i);
    assert.ok(!/coming soon/i.test(copy(live, "hours")), copy(live, "hours"));
    assert.ok(!/coming soon/i.test(copy(live, "standalone")), copy(live, "standalone"));
  });
  it("is the tour the page draws: TOUR is built from the statuses the features grid shows", () => {
    const status = (audience: "agencies" | "interpreters", id: string) => AUDIENCES[audience].features.find((f) => f.id === id)!.status;
    assert.deepEqual(TOUR, buildTour({ billing: status("agencies", "billing"), invoices: status("interpreters", "personal-invoices") }));
  });
});
