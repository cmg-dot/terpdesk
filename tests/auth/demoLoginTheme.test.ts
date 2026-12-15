import { before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";

(globalThis as { React?: typeof React }).React = React;

// IS_DEMO_MODE is read once at import (Next inlines it at build), so the switch is set before the sign-in frame is loaded. Node runs
// each test file in its own process, so this does not reach any other test.
let html = "";
before(async () => {
  process.env.NEXT_PUBLIC_DEMO_MODE = "true";
  const { LoginShell } = await import("@/components/auth/LoginShell");
  html = renderToStaticMarkup(React.createElement(LoginShell, { title: "Sign in", subtitle: "Choose how you use terpDESK.", brandCopy: "The portal pitch.", children: React.createElement("p", null, "THE CARD") }));
});

const count = (what: string) => html.split(`data-demo="${what}"`).length - 1;

describe("the demo sign-in frame (Blueprint sandbox)", () => {
  it("shows a SANDBOX DEMO pill in the wide brand panel and another above the card for phones", () => {
    assert.equal(count("pill"), 2);
    assert.equal(html.split("SANDBOX DEMO").length - 1, 2);
  });
  it("leads with the sandbox headline and keeps the portal's own pitch under it", () => {
    assert.ok(html.includes("Try terpDESK") && html.includes("with sample data."));
    assert.ok(!html.includes("Your interpreting business."));
    assert.ok(html.includes("The portal pitch."));
  });
  it("draws blueprint grid lines behind the panel and a dashed DEMO ring around the owl", () => {
    assert.equal(count("grid"), 1);
    assert.equal(count("ring"), 1);
    assert.match(html, /data-demo="ring"[^>]*>(?:(?!<\/div>)[\s\S])*DEMO/);
  });
  it("floats three sample chips beside the owl, hidden from screen readers", () => {
    assert.equal(count("chip"), 3);
    for (const text of ["3 offers waiting", "Invoice #1042", "Timesheet approved"]) assert.ok(html.includes(text), text);
    assert.match(html, /aria-hidden="true"[^>]*data-demo="chips"|data-demo="chips"[^>]*aria-hidden="true"/);
  });
  it("keeps the card, the owl and the sandbox note", () => {
    assert.ok(html.includes("THE CARD"));
    assert.ok(html.includes("every agency, client and interpreter here is fictional"));
  });
  it("has no em dash anywhere on the page or in the theme's source", () => {
    assert.ok(!html.includes("—"));
    assert.ok(!readFileSync(join(process.cwd(), "src", "components", "auth", "DemoSandbox.tsx"), "utf8").includes("—"));
  });
});
