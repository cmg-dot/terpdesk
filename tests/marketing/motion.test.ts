import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { SPRING, isRevealed, shouldHide } from "@/components/marketing/motionRules";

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

describe("isRevealed (once, 20 percent)", () => {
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
