import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { demoHref, landingDecision, previewRequested, telHref } from "@/lib/marketing/entry";

/** What `/` is: the page, or a redirect. The demo deployment keeps its sign-in front door; a signed-in visitor keeps going to their workspace. */

const agency = { role: "agency", idleExpired: false } as const;
const terp = { role: "interpreter", idleExpired: false } as const;

describe("landingDecision", () => {
  it("the demo deployment goes straight to sign-in, whoever asks", () => {
    for (const session of [null, agency, terp]) for (const preview of [true, false]) {
      assert.deepEqual(landingDecision({ demoMode: true, session, preview }), { kind: "redirect", to: "/login" });
    }
  });
  it("a signed-out visitor gets the page, with no workspace link", () => {
    assert.deepEqual(landingDecision({ demoMode: false, session: null, preview: false }), { kind: "page", workspaceHref: null });
    assert.deepEqual(landingDecision({ demoMode: false, session: null, preview: true }), { kind: "page", workspaceHref: null });
  });
  it("a signed-in visitor is sent to their own workspace", () => {
    assert.deepEqual(landingDecision({ demoMode: false, session: agency, preview: false }), { kind: "redirect", to: "/dashboard" });
    assert.deepEqual(landingDecision({ demoMode: false, session: terp, preview: false }), { kind: "redirect", to: "/interpreter-home" });
  });
  it("a signed-in visitor with the preview sees the page and a link to their workspace", () => {
    assert.deepEqual(landingDecision({ demoMode: false, session: agency, preview: true }), { kind: "page", workspaceHref: "/dashboard" });
    assert.deepEqual(landingDecision({ demoMode: false, session: terp, preview: true }), { kind: "page", workspaceHref: "/interpreter-home" });
  });
  it("counts an idle-expired login, or an unknown role, as signed out", () => {
    assert.deepEqual(landingDecision({ demoMode: false, session: { role: "agency", idleExpired: true }, preview: false }), { kind: "page", workspaceHref: null });
    assert.deepEqual(landingDecision({ demoMode: false, session: { role: "other", idleExpired: false }, preview: false }), { kind: "page", workspaceHref: null });
    assert.deepEqual(landingDecision({ demoMode: false, session: { role: undefined, idleExpired: false }, preview: true }), { kind: "page", workspaceHref: null });
  });
});

describe("previewRequested", () => {
  it("is exactly preview=1, once", () => {
    assert.equal(previewRequested({ preview: "1" }), true);
    for (const bad of [{}, { preview: "2" }, { preview: "" }, { preview: ["1", "1"] }, { preview: ["1"] }, { preview: undefined }]) assert.equal(previewRequested(bad as Record<string, string | string[] | undefined>), false, JSON.stringify(bad));
  });
});

describe("demoHref", () => {
  it("is the configured https address, and nothing when it is unset or not https", () => {
    assert.equal(demoHref("https://demo.example.test/login"), "https://demo.example.test/login");
    assert.equal(demoHref("  https://demo.example.test/login  "), "https://demo.example.test/login");
    for (const bad of [undefined, "", "   ", "/login", "javascript:alert(1)", "http://insecure.test", "demo.example.test", "ftp://x.test"]) assert.equal(demoHref(bad as string | undefined), null, String(bad));
  });
});

describe("telHref", () => {
  it("makes a dialable link from the legal phone number", () => {
    assert.equal(telHref("253-394-3781"), "tel:+12533943781");
    assert.equal(telHref("(253) 394-3781"), "tel:+12533943781");
  });
});
