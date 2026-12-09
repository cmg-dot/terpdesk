import { before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { STAFF_LABEL } from "@/lib/signoffs/copy";
import type { PersonalJobView } from "@/lib/personalJobs";
import type { SignoffMeta } from "@/lib/signoffs/rules";

(globalThis as { React?: typeof React }).React = React;

/** The capture screen, the signed job card, and a signature pad that notices a rotated phone. */

const read = (...p: string[]) => readFileSync(join(process.cwd(), ...p), "utf8");
const job: PersonalJobView = {
  id: "00000000-0000-4000-8000-000000000101", label: "Dr. Smith, private", setting: "Medical", startsAt: "2026-12-09T17:00:00.000Z", endsAt: "2026-12-09T18:30:00.000Z",
  timeZone: "America/Los_Angeles", breakMinutes: 0, miles: null, roundTrip: false, countedMiles: null, workedMinutes: 90,
};
const meta: SignoffMeta = { id: "s-1", jobId: job.id, signerName: "Pat Lee", interpreterName: "", signedAt: "2026-12-09T18:35:00.000Z", hours: { startsAt: job.startsAt, endsAt: job.endsAt, breakMinutes: 0, timeZone: job.timeZone, setting: "Medical" } };

before(() => undefined);

describe("readyToSave", () => {
  it("needs the signer's name, the staff box and both drawings", async () => {
    const { readyToSave } = await import("@/lib/signoffs/rules");
    const all = { signerName: "Pat Lee", staffConfirmed: true, signerSignature: "data:image/png;base64,x", interpreterSignature: "data:image/png;base64,y" };
    assert.equal(readyToSave(all), true);
    for (const missing of [{ signerName: " P " }, { staffConfirmed: false }, { signerSignature: null }, { interpreterSignature: null }]) assert.equal(readyToSave({ ...all, ...missing }), false, JSON.stringify(missing));
  });
});

describe("the capture screen", () => {
  const draw = async () => {
    const { SignoffSheetBody } = await import("@/components/myWork/SignoffSheet");
    return renderToStaticMarkup(React.createElement(SignoffSheetBody, { job, onClose: () => undefined, onSigned: () => undefined }));
  };
  it("shows the signer the date, times, hours and setting, and never the private label", async () => {
    const html = await draw();
    assert.ok(html.includes("Medical") && html.includes("1.5"));
    assert.ok(!html.includes("Dr. Smith"));
  });
  it("is a modal dialog with the signer's name, the staff box, both pads, and Save off until all are done", async () => {
    const html = await draw();
    assert.match(html, /role="dialog"[^>]*aria-modal="true"|aria-modal="true"[^>]*role="dialog"/);
    assert.match(html, /id="signoff-signer-name"/);
    assert.ok(html.includes(STAFF_LABEL));
    assert.match(html, /<input[^>]*type="checkbox"[^>]*id="signoff-staff"|<input[^>]*id="signoff-staff"[^>]*type="checkbox"/);
    assert.match(html, /aria-label="Signer&#x27;s signature"/);
    assert.match(html, /aria-label="Interpreter&#x27;s signature"/);
    assert.match(html, /<button[^>]*disabled=""[^>]*>Save sign-off<\/button>|<button[^>]*>Save sign-off<\/button>/);
    assert.match(html, /<button(?=[^>]*disabled="")[^>]*>Save sign-off</);
  });
  it("is drawn into the page body, so a moving card (a CSS transform) cannot shrink a full-screen sheet into itself", () => {
    // The shared Sheet does the portal now; the sign-off sheet uses it.
    assert.match(read("src", "components", "myWork", "SignoffSheet.tsx"), /<Sheet open/);
    const sheet = read("src", "components", "ui", "Sheet.tsx");
    assert.match(sheet, /createPortal\(/);
    assert.match(sheet, /setHost\(document\.body\)/);
  });
  it("keeps both drawings after a failed save (only Clear empties a pad)", () => {
    const src = read("src", "components", "myWork", "SignoffSheet.tsx") + read("src", "components", "myWork", "useSignoffCapture.ts");
    assert.ok(!/setSignerSignature\(null\)|setInterpreterSignature\(null\)/.test(src));
    assert.match(src, /submitSafely/);
  });
});

describe("the job card", () => {
  const draw = async (props: Record<string, unknown>) => {
    const { PersonalJobRow } = await import("@/components/myWork/PersonalJobRow");
    return renderToStaticMarkup(React.createElement(PersonalJobRow, { job, onEdit: () => undefined, onSaved: () => undefined, onCancelEdit: () => undefined, onDelete: async () => null, onSignoffChange: () => undefined, ...props }));
  };
  it("offers Get sign-off on a started job without one, and nothing on a job that has not started", async () => {
    assert.match(await draw({ signable: true, signoff: null }), />Get sign-off</);
    assert.ok(!(await draw({ signable: false, signoff: null })).includes("Get sign-off"));
  });
  it("shows Signed off once signed; who signed and Remove open from the badge", async () => {
    const html = await draw({ signable: true, signoff: meta });
    assert.match(html, /Signed off/);
    assert.ok(!html.includes("Get sign-off"));
    const { SignoffDetails } = await import("@/components/myWork/SignoffStatus");
    const details = renderToStaticMarkup(React.createElement(SignoffDetails, { id: "d", signoff: meta, jobId: job.id, onRemoved: () => undefined, onError: () => undefined }));
    assert.match(details, /Signed by Pat Lee/);
    assert.match(details, />\s*Remove sign-off\s*</);
  });
  it("warns on delete that the sign-off goes too", () => {
    assert.match(read("src", "components", "myWork", "PersonalJobRow.tsx"), /Delete this job and its sign-off\?/);
  });
});

describe("the signature pad", () => {
  it("notices a change of size (a rotated phone), clears itself and says so", () => {
    const src = read("src", "components", "ui", "SignaturePad.tsx");
    assert.match(src, /new ResizeObserver\(/);
    assert.match(src, /onChangeRef\.current\(null\)/);
    assert.ok(src.includes("The screen changed size, so the signature was cleared. Please sign again."));
    assert.match(src, /\.disconnect\(\)/);
  });
});
