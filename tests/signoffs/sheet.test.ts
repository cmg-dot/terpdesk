import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { PersonalJobView } from "@/lib/personalJobs";

(globalThis as { React?: typeof React }).React = React;

/** The sign-off sheet: the shared Sheet, a footer that stays in view, and Save that says what is still needed. */

const job: PersonalJobView = {
  id: "00000000-0000-4000-8000-000000000101", label: "Dr. Smith, private", setting: "Medical", startsAt: "2026-12-09T17:00:00.000Z", endsAt: "2026-12-09T18:30:00.000Z",
  timeZone: "America/Los_Angeles", breakMinutes: 0, miles: null, roundTrip: false, countedMiles: null, workedMinutes: 90,
};
const none = { signerName: "", staffConfirmed: false, signerSignature: null, interpreterSignature: null };

describe("missingForSignoff", () => {
  it("what is still missing, in order", async () => {
    const { missingForSignoff } = await import("@/lib/signoffs/missing");
    assert.deepEqual(missingForSignoff(none), ["printed name", "staff confirmation", "signer's signature", "interpreter's signature"]);
    assert.deepEqual(missingForSignoff({ ...none, signerName: "Pat Lee", staffConfirmed: true }), ["signer's signature", "interpreter's signature"]);
    assert.deepEqual(missingForSignoff({ signerName: "Pat Lee", staffConfirmed: true, signerSignature: "data:x", interpreterSignature: "data:y" }), []);
    assert.equal(missingForSignoff({ ...none, signerName: " P " })[0], "printed name");
  });
  it("the still-needed sentence", async () => {
    const { stillNeededText } = await import("@/lib/signoffs/missing");
    assert.equal(stillNeededText([]), "");
    assert.equal(stillNeededText(["printed name"]), "Still needed: printed name.");
    assert.equal(stillNeededText(["printed name", "signer's signature"]), "Still needed: printed name and signer's signature.");
    assert.equal(stillNeededText(["printed name", "staff confirmation", "interpreter's signature"]), "Still needed: printed name, staff confirmation and interpreter's signature.");
  });
});

describe("the sheet", () => {
  it("the sheet's footer is pinned and explains Save", async () => {
    const { SignoffSheetBody } = await import("@/components/myWork/SignoffSheet");
    const html = renderToStaticMarkup(React.createElement(SignoffSheetBody, { job, onClose: () => undefined, onSigned: () => undefined }));
    const footer = /data-sheet-footer=""[\s\S]*$/.exec(html)?.[0] ?? "";
    assert.ok(footer.includes("Save sign-off") && footer.includes("Cancel"), footer);
    assert.ok(footer.includes("Still needed: printed name, staff confirmation, signer&#x27;s signature and interpreter&#x27;s signature."), footer);
    assert.match(html, /<button(?=[^>]*aria-describedby="signoff-missing")[^>]*>Save sign-off</);
    assert.match(html, /id="signoff-missing"/);
    assert.match(html, /<h2[^>]*>On-site sign-off<\/h2>/);
  });
  it("the sheet is the shared one", () => {
    const source = readFileSync(join(process.cwd(), "src", "components", "myWork", "SignoffSheet.tsx"), "utf8");
    assert.ok(source.includes('from "@/components/ui/Sheet"') && !source.includes("createPortal"));
  });
});
