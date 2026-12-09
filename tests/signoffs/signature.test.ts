import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";

(globalThis as { React?: typeof React }).React = React;

/** A signature picture says when it is still loading or could not load, and is not downloaded again on every re-render. */

describe("SignoffSignature", () => {
  it("a signature starts as a placeholder", async () => {
    const { SignoffSignature } = await import("@/components/invoices/SignoffSignature");
    const html = renderToStaticMarkup(React.createElement(SignoffSignature, { src: "/api/my-work/signoffs/job/j-1/signer", alt: "Signature of Pat Lee" }));
    assert.match(html, /data-state="loading"/);
    assert.match(html, /<img[^>]*src="\/api\/my-work\/signoffs\/job\/j-1\/signer"/);
    assert.match(html, /alt="Signature of Pat Lee"/);
  });
  it("the error copy", async () => {
    const { SIGNATURE_LOAD_ERROR } = await import("@/lib/signoffs/copy");
    assert.equal(SIGNATURE_LOAD_ERROR, "Couldn't load this signature. Refresh to try again.");
  });
  it("the preview no longer defines a component inside a component", () => {
    const source = readFileSync(join(process.cwd(), "src", "components", "invoices", "InvoicePreview.tsx"), "utf8");
    assert.ok(source.includes("SignoffSignature") && !source.includes("const Signature = ("));
  });
});
