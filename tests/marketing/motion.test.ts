import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { SPRING, isRevealed, phaseFor, revealMotion, shouldHide } from "@/components/marketing/motionRules";

(globalThis as { React?: typeof React }).React = React;

/** Motion never hides anything on the server: content is hidden only after the page has hydrated, and never for reduced motion. */

describe("shouldHide", () => {
  it("is true only when armed, not yet seen, and motion is allowed", () => {
    for (const armed of [true, false]) for (const inView of [true, false]) for (const reduce of [true, false]) {
      assert.equal(shouldHide({ armed, inView, reduce }), armed && !inView && !reduce, `${armed}/${inView}/${reduce}`);
    }
  });
});

describe("SPRING", () => {
  it("is the app's own toggle feel", () => assert.deepEqual(SPRING, { type: "spring", stiffness: 400, damping: 30 }));
});

describe("isRevealed (20 percent)", () => {
  const view = { isIntersecting: true, ratio: 0.2, visibleHeight: 100 };
  it("needs the element to be intersecting", () => assert.equal(isRevealed({ ...view, isIntersecting: false }, 0.2, 800), false));
  it("is true at 20 percent of the element", () => {
    assert.equal(isRevealed({ ...view, ratio: 0.2 }, 0.2, 800), true);
    assert.equal(isRevealed({ ...view, ratio: 0.19, visibleHeight: 10 }, 0.2, 800), false);
  });
  it("is true for an element taller than the screen once a fifth of the screen shows it, so it can never stay hidden", () => {
    assert.equal(isRevealed({ isIntersecting: true, ratio: 0.05, visibleHeight: 170 }, 0.2, 800), true);
    assert.equal(isRevealed({ isIntersecting: true, ratio: 0.05, visibleHeight: 100 }, 0.2, 800), false);
  });
});

describe("what the server sends", () => {
  it("a Reveal inside the motion root puts its content in the HTML with nothing hidden (the no-JavaScript guarantee)", async () => {
    const { MotionRoot } = await import("@/components/marketing/MotionRoot");
    const { Reveal } = await import("@/components/marketing/Reveal");
    const html = renderToStaticMarkup(React.createElement(MotionRoot, null, React.createElement(Reveal, null, React.createElement("p", null, "Everything a visitor needs"))));
    assert.ok(html.includes("Everything a visitor needs"));
    assert.ok(!/opacity:\s*0(?![.\d])/.test(html), html);
    assert.ok(html.includes("data-reveal"));
  });
  it("is not armed on the first render", async () => {
    const { useArmed } = await import("@/components/marketing/useArmed");
    const Probe = () => React.createElement("span", null, String(useArmed()));
    assert.equal(renderToStaticMarkup(React.createElement(Probe)), "<span>false</span>");
  });
});

describe("phaseFor: a section is in while a fifth of it shows and out when less does, and it can go either way again and again", () => {
  const at = (ratio: number) => ({ isIntersecting: ratio > 0, ratio, visibleHeight: ratio * 400 });
  it("goes in, out, in and out as the visitor scrolls down and back up", () => {
    const seen = [0, 0.1, 0.25, 0.6, 1, 0.5, 0.15, 0, 0.3].map((r) => phaseFor(at(r), 0.2, 800));
    assert.deepEqual(seen, ["out", "out", "in", "in", "in", "in", "out", "out", "in"]);
  });
  it("still counts a section taller than the screen as in once a fifth of the screen shows it", () => {
    assert.equal(phaseFor({ isIntersecting: true, ratio: 0.1, visibleHeight: 200 }, 0.2, 800), "in");
  });
});

describe("revealMotion", () => {
  it("is instant before the first sighting, so a section already on screen does not flash", () => assert.deepEqual(revealMotion({ phase: "unknown", delay: 0.1 }), { duration: 0, delay: 0 }));
  it("eases in with its delay, and eases out a little quicker and with no delay", () => {
    assert.deepEqual(revealMotion({ phase: "in", delay: 0.1 }), { duration: 0.5, delay: 0.1 });
    assert.deepEqual(revealMotion({ phase: "out", delay: 0.1 }), { duration: 0.35, delay: 0 });
  });
});

describe("Reveal observes a box that never moves", () => {
  it("watches a plain outer div and animates an inner one: the 20px move of a section going out must not change what the observer measures, or a section resting at the screen's top edge would flicker in and out for ever", async () => {
    const { MotionRoot } = await import("@/components/marketing/MotionRoot");
    const { Reveal } = await import("@/components/marketing/Reveal");
    const html = renderToStaticMarkup(React.createElement(MotionRoot, null, React.createElement(Reveal, { className: "h-full", children: React.createElement("p", null, "x") })));
    assert.match(html, /^<div[^>]*data-reveal=""[^>]*><div[^>]*data-reveal-inner=""/);
    const { readFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const src = readFileSync(join(process.cwd(), "src", "components", "marketing", "Reveal.tsx"), "utf8");
    assert.match(src, /<div\s+ref=\{ref\}/);
    assert.ok(!/<m\.div[^>]*ref=\{ref\}/.test(src), "the observed element is the animated one");
  });
});

describe("Reveal reveals both ways", () => {
  it("watches the section for as long as it is on the page: the observer is never disconnected when a section is seen", async () => {
    const { readFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const src = readFileSync(join(process.cwd(), "src", "components", "marketing", "Reveal.tsx"), "utf8");
    assert.ok(!/observer\.disconnect\(\);\s*return;/.test(src), "disconnects after the first sighting");
    assert.match(src, /phaseFor\(/);
  });
  it("is shown in full for print, so a printed page is never blank", async () => {
    const { readFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const css = readFileSync(join(process.cwd(), "src", "app", "landing.css"), "utf8");
    assert.match(css, /@media print\s*\{[^}]*\[data-reveal-inner\]/);
  });
});
