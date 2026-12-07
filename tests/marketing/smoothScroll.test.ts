import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { LENIS_OPTIONS, shouldSmoothScroll } from "@/components/marketing/smoothScrollRules";

(globalThis as { React?: typeof React }).React = React;

/** Inertial smooth scrolling (lenis): the landing page only, never for reduced motion, torn down when the page goes. */

const read = (...p: string[]): string => readFileSync(join(process.cwd(), ...p), "utf8").replace(/\r\n/g, "\n");
const files = (dir: string): string[] => readdirSync(join(process.cwd(), dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : [join(dir, e.name)]));

describe("shouldSmoothScroll", () => {
  it("is off for someone who asked for less motion, and on a touch screen (the phone's own scrolling is already smooth, and lenis would only add listeners that block it)", () => {
    assert.equal(shouldSmoothScroll(true, false), false);
    assert.equal(shouldSmoothScroll(false, true), false);
    assert.equal(shouldSmoothScroll(true, true), false);
  });
  it("is on for a mouse or trackpad with no motion preference", () => assert.equal(shouldSmoothScroll(false, false), true));
});

describe("LENIS_OPTIONS", () => {
  it("smooths the wheel with a gentle inertia, runs its own frame loop, and never takes over touch scrolling", () => {
    assert.equal(LENIS_OPTIONS.smoothWheel, true);
    assert.equal(LENIS_OPTIONS.autoRaf, true);
    // Same-page links are scrolled by lenis itself (it honours scroll-margin), so a click during wheel inertia is not undone by the animation.
    assert.equal(LENIS_OPTIONS.anchors, true);
    assert.equal(LENIS_OPTIONS.syncTouch, false);
    assert.ok(LENIS_OPTIONS.lerp >= 0.05 && LENIS_OPTIONS.lerp <= 0.2, String(LENIS_OPTIONS.lerp));
  });
});

describe("the smooth-scroll component", () => {
  it("draws nothing (it only starts the scrolling after the page has hydrated)", async () => {
    const { SmoothScroll } = await import("@/components/marketing/SmoothScroll");
    assert.equal(renderToStaticMarkup(React.createElement(SmoothScroll)), "");
  });
  it("loads lenis lazily, only when motion is allowed, follows a change of the preference, and destroys it on unmount", () => {
    const src = read("src", "components", "marketing", "SmoothScroll.tsx");
    assert.ok(src.startsWith('"use client"'));
    assert.match(src, /import\("lenis"\)/);
    assert.ok(!/from "lenis"/.test(src), "a static import would put lenis in the first-load chunk");
    assert.match(src, /prefers-reduced-motion: reduce/);
    assert.match(src, /pointer: coarse/);
    assert.match(src, /addEventListener\("change"/);
    assert.match(src, /removeEventListener\("change"/);
    assert.match(src, /\.destroy\(\)/);
  });
});

describe("where lenis is used", () => {
  it("is imported by one file only, and that file is mounted by the landing page only, so no signed-in route can be touched", () => {
    const users = files("src").filter((f) => /\.(ts|tsx)$/.test(f) && /["']lenis["']/.test(read(f)));
    assert.deepEqual(users.map((f) => f.replace(/\\/g, "/")), ["src/components/marketing/SmoothScroll.tsx"]);
    const mounts = files("src").filter((f) => /\.(ts|tsx)$/.test(f) && /<SmoothScroll\b/.test(read(f)));
    assert.deepEqual(mounts.map((f) => f.replace(/\\/g, "/")), ["src/components/marketing/LandingPage.tsx"]);
  });
  it("has the class rules lenis needs, keyed on the class it adds to the page while it runs", () => {
    const css = read("src", "app", "landing.css");
    assert.match(css, /html\.lenis/);
    assert.match(css, /\.lenis\.lenis-smooth\s*\{[^}]*scroll-behavior:\s*auto/);
  });
});
