import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";

(globalThis as { React?: typeof React }).React = React;

/**
 * The reset-password and sign-up forms wear the sign-in card's fields and button (2026-12-24): one shared field style (authField.tsx,
 * which also carries the Chrome autofill class), leading icons, and the shared button. Design only: names, ids, validation and
 * handlers are unchanged.
 */

const read = (...parts: string[]) => readFileSync(join(process.cwd(), "src", ...parts), "utf8");
const FORMS: Record<string, string[]> = {
  ResetRequestForm: ["Mail"],
  ResetPasswordForm: ["Lock"],
  SignupForm: ["UserRound", "Mail", "Phone"],
  CompleteSignupForm: ["Mail", "UserRound", "Phone", "Lock"],
};

describe("the shared field style", () => {
  it("is the sign-in field: soft fill, hairline border, emerald focus ring, room for an icon, and the autofill class", async () => {
    const { FIELD, FIELD_LABEL } = await import("@/components/auth/authField");
    for (const part of ["login-field", "h-11", "rounded-xl", "border-[#DCE5DF]", "bg-[#F7F9F7]", "pl-10", "focus:border-[#0B3B32]", "focus:ring-[#10B981]/25"]) assert.ok(FIELD.includes(part), part);
    assert.ok(FIELD_LABEL.includes("font-medium"));
  });

  it("is the one the sign-in step uses too (no second copy)", () => {
    const step = read("components", "auth", "LoginCredentialsStep.tsx");
    assert.ok(step.includes('from "@/components/auth/authField"'));
    assert.ok(!/const INPUT\s*=/.test(step));
  });
});

describe("the reset-password and sign-up forms", () => {
  for (const [form, icons] of Object.entries(FORMS)) {
    it(`${form}: shared fields, its icons, the shared button, and none of the old pill style`, () => {
      const source = read("components", "auth", `${form}.tsx`);
      assert.ok(source.includes('from "@/components/auth/authField"'), "imports the shared field");
      assert.ok(source.includes("className={FIELD}") || source.includes("${FIELD}"), "uses it");
      for (const icon of icons) assert.match(source, new RegExp(`icon(=\\{|: )${icon}\\b`), icon);
      assert.ok(source.includes("SUBMIT"), "the shared button");
      assert.ok(!source.includes("rounded-full bg-neutral-100") && !/const (INPUT|BUTTON)\s*=/.test(source), "no old style left");
    });
  }
});

describe("the pages", () => {
  it("put their footer links under the same hairline as the sign-in card", () => {
    for (const page of [["app", "reset-password", "page.tsx"], ["app", "signup", "interpreter", "page.tsx"], ["app", "signup", "interpreter", "confirm", "page.tsx"]]) {
      assert.ok(read(...page).includes("<LoginFooterNote>"), page.join("/"));
    }
  });
  it("mark a field with an error with a red border", async () => {
    const { FIELD } = await import("@/components/auth/authField");
    assert.ok(FIELD.includes("aria-[invalid=true]:border-red-400"));
  });
});

describe("the button's words", () => {
  it("can say the form's own busy words beside the spinner", async () => {
    const { SubmitLabel } = await import("@/components/auth/SubmitLabel");
    const html = renderToStaticMarkup(React.createElement(SubmitLabel, { busy: true, idle: "Email me a reset link", busyText: "Sending…" }));
    assert.match(html, /lucide-loader[\s\S]*Sending…/);
    assert.match(renderToStaticMarkup(React.createElement(SubmitLabel, { busy: false, idle: "Create account" })), /Create account[\s\S]*lucide-arrow-right/);
  });
});
