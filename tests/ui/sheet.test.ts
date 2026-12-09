import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";

(globalThis as { React?: typeof React }).React = React;

/** The shared Sheet: focus stays inside, typed or drawn work is never thrown away by a stray key or tap, and it scrolls with the house scrollbar. */

describe("focus helpers", () => {
  it("wrapFocusIndex wraps both ways", async () => {
    const { wrapFocusIndex } = await import("@/lib/focusTrap");
    assert.equal(wrapFocusIndex(2, 3, false), 0);
    assert.equal(wrapFocusIndex(0, 3, true), 2);
    assert.equal(wrapFocusIndex(1, 3, false), 2);
    assert.equal(wrapFocusIndex(0, 0, false), -1);
  });
  it("shouldDismiss keeps typed work", async () => {
    const { shouldDismiss } = await import("@/lib/focusTrap");
    assert.equal(shouldDismiss("button", () => false), true);
    assert.equal(shouldDismiss("escape", () => false), false);
    assert.equal(shouldDismiss("backdrop", () => false), false);
    assert.equal(shouldDismiss("escape"), true);
    assert.equal(shouldDismiss("backdrop", () => true), true);
  });
  it("returnFocusTarget falls back when the trigger is gone", async () => {
    const { returnFocusTarget } = await import("@/lib/focusTrap");
    const gone = { isConnected: false } as unknown as HTMLElement;
    const here = { isConnected: true } as unknown as HTMLElement;
    const fallback = { isConnected: true } as unknown as HTMLElement;
    assert.equal(returnFocusTarget(gone, fallback), fallback);
    assert.equal(returnFocusTarget(here, fallback), here);
    assert.equal(returnFocusTarget(null, null), null);
  });
});

describe("SheetPanel", () => {
  it("is a labelled modal dialog with the house scrollbar", async () => {
    const { SheetPanel } = await import("@/components/ui/Sheet");
    const html = renderToStaticMarkup(
      React.createElement(SheetPanel, { open: true, onClose: () => undefined, title: "Add a payer", footer: React.createElement("button", null, "Save payer"), children: React.createElement("p", null, "Body") }),
    );
    assert.match(html, /role="dialog"/);
    assert.match(html, /aria-modal="true"/);
    const labelled = /aria-labelledby="([^"]+)"/.exec(html)?.[1];
    assert.ok(labelled, "labelled by its title");
    assert.match(html, new RegExp(`<h2[^>]*id="${labelled}"[^>]*>Add a payer</h2>`));
    assert.match(html, /<button[^>]*aria-label="Close"/);
    const body = /<div[^>]*data-sheet-body=""[^>]*>/.exec(html)?.[0] ?? "";
    assert.ok(body.includes("[scrollbar-width:thin]") && body.includes("[scrollbar-gutter:stable]"), body);
    assert.match(html, /data-sheet-footer=""[^>]*>[\s\S]*Save payer/);
  });
  it("the Close button can be switched off (while a save is in flight)", async () => {
    const { SheetPanel } = await import("@/components/ui/Sheet");
    const off = renderToStaticMarkup(React.createElement(SheetPanel, { open: true, onClose: () => undefined, title: "On-site sign-off", closeDisabled: true, children: "x" }));
    assert.match(off, /<button(?=[^>]*aria-label="Close")(?=[^>]*disabled="")[^>]*>/);
    const on = renderToStaticMarkup(React.createElement(SheetPanel, { open: true, onClose: () => undefined, title: "On-site sign-off", children: "x" }));
    assert.doesNotMatch(on, /<button(?=[^>]*aria-label="Close")(?=[^>]*disabled="")[^>]*>/);
  });
  it("the sign-off sheet switches Close off while saving", () => {
    const source = readFileSync(join(process.cwd(), "src", "components", "myWork", "SignoffSheet.tsx"), "utf8");
    assert.equal(source.match(/closeDisabled=\{c\.saving\}/g)?.length, 2, "both the sheet and the bare panel");
  });
  it("has no footer element when none is given", async () => {
    const { SheetPanel } = await import("@/components/ui/Sheet");
    const html = renderToStaticMarkup(React.createElement(SheetPanel, { open: true, onClose: () => undefined, title: "Preview", children: "x" }));
    assert.ok(!html.includes("data-sheet-footer"));
  });
});

describe("the shared dialog", () => {
  it("dialog.tsx uses the house scrollbar", () => {
    assert.ok(readFileSync(join(process.cwd(), "src", "components", "ui", "dialog.tsx"), "utf8").includes("SCROLLBAR_CLASS"));
  });
});
