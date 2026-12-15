import { before, describe, it } from "node:test";
import assert from "node:assert/strict";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";

(globalThis as { React?: typeof React }).React = React;

// The production build never sets NEXT_PUBLIC_DEMO_MODE; it is cleared before the sign-in frame is loaded.
let html = "";
before(async () => {
  delete process.env.NEXT_PUBLIC_DEMO_MODE;
  const { LoginShell } = await import("@/components/auth/LoginShell");
  html = renderToStaticMarkup(React.createElement(LoginShell, { title: "Sign in", subtitle: "Choose how you use terpDESK.", children: React.createElement("p", null, "THE CARD") }));
});

describe("the production sign-in frame", () => {
  it("carries none of the demo sandbox theme", () => {
    assert.ok(!html.includes("data-demo"));
    assert.ok(!html.includes("SANDBOX DEMO"));
    assert.ok(!html.includes("Try terpDESK"));
  });
  it("keeps its headline and the link to the demo", () => {
    assert.ok(html.includes("Your interpreting business."));
    assert.ok(html.includes("Explore the demo"));
  });
});
