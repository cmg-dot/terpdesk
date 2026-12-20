import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { TourCard } from "@/components/interpreter/tour/TourCard";
import { TourReplayRow } from "@/components/interpreter/settings/TourReplayRow";
import { placeCard } from "@/lib/tourPlacement";
import { tourSteps } from "@/lib/onboardingTour";

/** The tour's card (owl, step count, buttons), where it sits beside its target, and the Settings row that replays it. */

(globalThis as { React?: typeof React }).React = React;

const noop = () => undefined;
const card = (index: number, proNudge = false) => {
  const steps = tourSteps({ firstName: "Kim", proNudge });
  return renderToStaticMarkup(
    React.createElement(TourCard, { step: steps[index], index, total: steps.length, titleId: "t", bodyId: "b", onBack: noop, onNext: noop, onClose: noop }),
  );
};

describe("TourCard", () => {
  it("a labelled dialog with the decorative owl, its step count, and a close button", () => {
    const html = card(0);
    assert.match(html, /role="dialog"/);
    assert.match(html, /aria-labelledby="t"/);
    assert.match(html, /aria-describedby="b"/);
    assert.match(html, /<svg[^>]*aria-hidden="true"/);
    assert.match(html, /Step 1 of 5/);
    assert.match(html, /aria-label="Close tour"/);
    assert.match(html, /Welcome to terpDESK, Kim!/);
  });

  it("the first step has Skip and Next but no Back; a middle step has all three", () => {
    const first = card(0);
    assert.match(first, />Skip tour</);
    assert.match(first, />Next</);
    assert.doesNotMatch(first, />Back</);
    const middle = card(2);
    assert.match(middle, />Back</);
    assert.match(middle, />Next</);
  });

  it("the last step says Done, drops Skip, and shows the Pro link only when asked", () => {
    const last = card(4);
    assert.match(last, />Done</);
    assert.doesNotMatch(last, />Skip tour</);
    assert.doesNotMatch(last, /\/upgrade/);
    const pro = card(4, true);
    assert.match(pro, /href="\/upgrade"/);
    assert.match(pro, /See Interpreter Pro/);
  });
});

describe("placeCard", () => {
  const desktop = { w: 1280, h: 800 };
  const phone = { w: 390, h: 844 };
  const size = (vp: { w: number }) => ({ w: Math.min(360, vp.w - 32), h: 200 });

  it("no target: centered", () => {
    assert.deepEqual(placeCard(null, desktop, size(desktop)), { side: "center", left: 460, top: 300 });
  });

  it("a sidebar item: to its right, kept on screen", () => {
    const item = { top: 760, left: 16, width: 224, height: 38, right: 240, bottom: 798 };
    const at = placeCard(item, desktop, size(desktop));
    assert.equal(at.side, "right");
    assert.equal(at.left, 252);
    assert.equal(at.top, 800 - 200 - 16);
  });

  it("a wide card with room below: underneath it", () => {
    const offers = { top: 300, left: 288, width: 700, height: 120, right: 988, bottom: 420 };
    assert.deepEqual(placeCard(offers, desktop, size(desktop)), { side: "below", left: 458, top: 432 });
  });

  it("a phone's bottom bar item: above it, inside the 16px gutters", () => {
    const tab = { top: 790, left: 160, width: 70, height: 54, right: 230, bottom: 844 };
    const at = placeCard(tab, phone, size(phone));
    assert.equal(at.side, "above");
    assert.equal(at.left, 16);
    assert.equal(at.top, 790 - 12 - 200);
    assert.ok(at.left + size(phone).w <= phone.w - 16);
  });
});

describe("TourReplayRow", () => {
  it("links to Home with ?tour=1", () => {
    const html = renderToStaticMarkup(React.createElement(TourReplayRow));
    assert.match(html, /href="\/interpreter-home\?tour=1"/);
    assert.match(html, /Take a quick tour/);
  });
});
