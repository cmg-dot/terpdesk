import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { GALLERY } from "@/components/marketing/content";
import { GALLERY_TRACKS, WIDEST_VIEWPORT } from "@/components/marketing/galleryLayout";

(globalThis as { React?: typeof React }).React = React;

/** The gallery band: two opposing CSS-only tracks of real screenshots in MacBook and iPhone frames. */

const read = (...p: string[]): string => readFileSync(join(process.cwd(), ...p), "utf8").replace(/\r\n/g, "\n");
const band = async (): Promise<string> => {
  const { GalleryBand } = await import("@/components/marketing/GalleryBand");
  return renderToStaticMarkup(React.createElement(GalleryBand));
};
const page = async (): Promise<string> => {
  const { LandingPage } = await import("@/components/marketing/LandingPage");
  return renderToStaticMarkup(React.createElement(LandingPage, { workspaceHref: null }));
};
const text = (html: string): string => html.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const css = read("src", "app", "landing.css");
const rows = (html: string): { dir: string; html: string }[] =>
  Array.from(html.matchAll(/<div[^>]*class="marquee"[^>]*data-direction="(left|right)"[^>]*>([\s\S]*?)<\/ul><\/div><\/div>/g), (m) => ({ dir: m[1], html: m[0] }));
const alts = (html: string): string[] => Array.from(html.matchAll(/<img [^>]*src="\/marketing\/shots\/([a-z-]+)\.webp"/g), (m) => m[1]);

describe("the gallery's heading", () => {
  it("is one h2 with a bold part and a light part, and says the pictures are real screens with invented people", async () => {
    const html = await band();
    assert.equal((html.match(/<h2[\s>]/g) ?? []).length, 1);
    const h2 = html.slice(html.indexOf("<h2"), html.indexOf("</h2>"));
    assert.match(h2, /font-bold[^>]*>[^<]*Every screen/);
    assert.match(h2, /font-light[^>]*>[^<]*one workspace/);
    assert.equal(text(h2), `${GALLERY.heading[0]} ${GALLERY.heading[1]}`);
    assert.match(text(html), /invented people/i);
  });
  it("sits between the hero and the tour", async () => {
    const html = await page();
    const hero = html.indexOf('id="hero-title"');
    const gallery = html.indexOf('id="gallery-title"');
    const tour = html.indexOf('id="tour-title"');
    assert.ok(hero > 0 && gallery > hero && tour > gallery);
  });
  it("uses none of the words the page never says", async () => assert.ok(!/\$|instant|guarantee|HIPAA compliant|SOC 2/i.test(text(await band()))));
});

describe("the tracks", () => {
  it("hold the five MacBook shots on top (gliding left) and the six iPhone shots below (gliding right), in order", async () => {
    const [top, bottom] = rows(await band());
    assert.equal(top.dir, "left");
    assert.equal(bottom.dir, "right");
    const first = (list: string[], n: number) => list.slice(0, n);
    assert.deepEqual(first(alts(top.html), 5), ["desk-requests", "desk-calendar", "desk-interpreters", "desk-hours", "desk-website"]);
    assert.deepEqual(first(alts(bottom.html), 6), ["mob-home", "mob-jobs", "mob-calendar", "mob-mileage", "mob-work", "mob-prep"]);
  });
  it("each hold their set in two equal halves, with only the very first set readable and reachable: every other copy is aria-hidden and inert", async () => {
    const [top, bottom] = rows(await band());
    for (const [row, track] of [[top!, GALLERY_TRACKS.desktop], [bottom!, GALLERY_TRACKS.phones]] as const) {
      const sets = row.html.match(/<ul [^>]*>/g) ?? [];
      assert.equal(sets.length, track.repeat * 2);
      assert.ok(!sets[0]!.includes("aria-hidden") && !sets[0]!.includes("inert"));
      for (const copy of sets.slice(1)) assert.ok(copy.includes('aria-hidden="true"') && /inert/.test(copy));
      assert.equal(alts(row.html).length, sets.length * track.ids.length);
    }
  });
  it("make each half at least as wide as the widest screen supported, so the track never runs out before it loops (a blank strip at the edge)", () => {
    assert.ok(WIDEST_VIEWPORT >= 2560);
    for (const t of Object.values(GALLERY_TRACKS)) assert.ok(t.repeat * t.ids.length * t.itemPx >= WIDEST_VIEWPORT, t.ids[0]);
  });
  it("are keyboard-focusable regions with a name, so focus can pause them", async () => {
    for (const row of rows(await band())) assert.match(row.html, /tabindex="0"[^>]*aria-label="|aria-label="[^"]+"[^>]*tabindex="0"/);
  });
  it("reserve their space: every picture has its width and height and loads lazily", async () => {
    const html = await band();
    for (const img of html.match(/<img [^>]*>/g) ?? []) {
      assert.match(img, /width="\d+"/);
      assert.match(img, /height="\d+"/);
      assert.match(img, /loading="lazy"/);
      assert.match(img, /alt="[^"]{40,}"/);
    }
  });
  it("keep their gaps as padding inside each item, so the loop is exactly two equal halves", async () => {
    assert.ok(!/\.marquee-track\s*\{[^}]*\bgap:/.test(css));
    assert.ok(!/\.marquee-set\s*\{[^}]*\bgap:/.test(css));
    assert.match(await band(), /marquee-item[^>]*>\s*<div class="[^"]*pr-/);
  });
});

describe("the motion (CSS only)", () => {
  it("glides left from 0 to -50%, and right from -50% to 0", () => {
    assert.match(css, /@keyframes marquee-left\s*\{\s*from\s*\{\s*transform:\s*translateX\(0\);?\s*\}\s*to\s*\{\s*transform:\s*translateX\(-50%\);?\s*\}\s*\}/);
    assert.match(css, /@keyframes marquee-right\s*\{\s*from\s*\{\s*transform:\s*translateX\(-50%\);?\s*\}\s*to\s*\{\s*transform:\s*translateX\(0\);?\s*\}\s*\}/);
    assert.match(css, /\.marquee-track\s*\{[^}]*animation:\s*marquee-left[^}]*linear infinite/);
    assert.match(css, /\.marquee\[data-direction="right"\]\s+\.marquee-track\s*\{[^}]*animation-name:\s*marquee-right/);
  });
  it("pauses under a real pointer until the visitor has chosen, on keyboard focus, and when the gallery is marked paused (a mouse click or a touch does not leave it stuck)", () => {
    assert.match(css, /@media \(hover: hover\) and \(pointer: fine\)\s*\{[^}]*#gallery:not\(\[data-paused\]\) \.marquee:hover \.marquee-track/);
    assert.match(css, /\.marquee:focus-visible \.marquee-track/);
    assert.ok(!/\.marquee:focus-within/.test(css), "focus-within stays true after a click, so the visitor could not resume");
    assert.ok(!/^\.marquee:hover \.marquee-track/m.test(css), "plain :hover sticks after a tap on a phone");
    assert.match(css, /#gallery\[data-paused="true"\] \.marquee-track/);
    assert.match(css, /animation-play-state:\s*paused/);
  });
  it("shows a pointer over a track once the script is ready, so the click is discoverable", () => {
    assert.match(css, /\.marquee\[data-armed\]\s*\{[^}]*cursor:\s*pointer/);
  });
  it("under reduced motion stops, shows one set, and scrolls sideways with snap", () => {
    const start = css.indexOf("@media (prefers-reduced-motion: reduce)", css.indexOf(".marquee-track"));
    assert.ok(start > 0);
    const block = css.slice(start, css.indexOf("\n}\n", start));
    assert.match(block, /\.marquee-track\s*\{[^}]*animation:\s*none/);
    assert.match(block, /\.marquee-set\[aria-hidden="true"\]\s*\{[^}]*display:\s*none/);
    assert.match(block, /overflow-x:\s*auto/);
    assert.match(block, /scroll-snap-type/);
    assert.ok(!css.includes("marquee-controls"), "the standalone pause pill is gone");
  });
  it("uses no script for the motion: no framer-motion or hook in the band", () => {
    const src = read("src", "components", "marketing", "GalleryBand.tsx");
    assert.ok(!/"use client"|framer-motion|\buse[A-Z]\w*\(/.test(src));
  });
});

describe("tap or click a screen to pause and resume (no separate button)", () => {
  it("has no button and no Pause motion pill in the band, and the server HTML promises nothing a script has to deliver (the hint is added to each track's name by the script)", async () => {
    const html = await band();
    assert.ok(!html.includes("<button") && !/Pause motion|Play motion/.test(html));
    assert.ok(!html.includes(GALLERY.hint));
  });
  it("is a client island that draws only an empty polite status before hydration", async () => {
    const { MarqueeControls } = await import("@/components/marketing/MarqueeControls");
    const html = renderToStaticMarkup(React.createElement(MarqueeControls, { targetId: "gallery", hint: GALLERY.hint, paused: GALLERY.statusPaused, playing: GALLERY.statusPlaying }));
    assert.match(html, /^<span[^>]*role="status"[^>]*class="sr-only"[^>]*><\/span>$|^<span[^>]*class="sr-only"[^>]*role="status"[^>]*><\/span>$/);
    assert.ok(read("src", "components", "marketing", "MarqueeControls.tsx").startsWith('"use client"'));
  });
  it("flips between paused and playing on every tap, starting paused", async () => {
    const { nextPaused } = await import("@/components/marketing/MarqueeControls");
    assert.equal(nextPaused(null), "true");
    assert.equal(nextPaused("true"), "false");
    assert.equal(nextPaused("false"), "true");
  });
  it("answers Enter and Space on a focused track, and nothing else", async () => {
    const { isToggleKey } = await import("@/components/marketing/MarqueeControls");
    assert.equal(isToggleKey("Enter"), true);
    assert.equal(isToggleKey(" "), true);
    for (const k of ["Tab", "a", "ArrowRight", "Escape"]) assert.equal(isToggleKey(k), false, k);
  });
  it("listens on each track itself (a phone does not send clicks to a distant ancestor), marks them armed, and cleans up", () => {
    const src = read("src", "components", "marketing", "MarqueeControls.tsx");
    assert.match(src, /querySelectorAll[^)]*\.marquee/);
    assert.match(src, /addEventListener\("click"/);
    assert.match(src, /addEventListener\("keydown"/);
    assert.match(src, /removeEventListener\("click"/);
    assert.match(src, /setAttribute\("data-paused"/);
    assert.match(src, /data-armed|dataset\.armed/);
    assert.match(src, /setAttribute\("aria-label"/, "the hint joins each track's name once the script can act on it");
  });
  it("says the state out loud, and the strings are in content.ts", () => {
    assert.equal(GALLERY.statusPaused, "Motion paused.");
    assert.equal(GALLERY.statusPlaying, "Motion playing.");
    assert.match(GALLERY.hint, /pause/i);
    assert.ok(!("pause" in GALLERY) && !("play" in GALLERY));
  });
});
