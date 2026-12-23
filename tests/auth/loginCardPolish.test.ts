import { before, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";

(globalThis as { React?: typeof React }).React = React;

/**
 * The sign-in card (2026-12-23 polish): an Interpreter | Agency switch at the top instead of the footer links, no label above the
 * heading, fields with icons, "Forgot password?" beside the Password label, and the footer note under a hairline. Design only: the
 * form's fields, names and the owl's handlers are unchanged (tests/auth and the e2e check cover those).
 */

type Shell = typeof import("@/components/auth/LoginShell");
let shell: Shell;
const read = (...parts: string[]) => readFileSync(join(process.cwd(), "src", ...parts), "utf8");

before(async () => {
  delete process.env.NEXT_PUBLIC_DEMO_MODE;
  mock.module("next/navigation", { namedExports: { useRouter: () => ({ push: () => undefined, prefetch: () => undefined }) } });
  shell = await import("@/components/auth/LoginShell");
});

const render = (portal?: "interpreter" | "agency") =>
  renderToStaticMarkup(React.createElement(shell.LoginShell, { title: "T", subtitle: "S", portal, children: React.createElement("p", null, "THE CARD") }));

describe("the Interpreter | Agency switch", () => {
  it("leads the card on a portal's sign-in, linking both portals and marking the current one", () => {
    for (const portal of ["interpreter", "agency"] as const) {
      const html = render(portal);
      const nav = html.match(/<nav aria-label="Sign-in portal"[\s\S]*?<\/nav>/)?.[0] ?? assert.fail(`no switch on ${portal}`);
      assert.ok(nav.includes('href="/login/interpreter"') && nav.includes('href="/login/agency"'));
      assert.equal((nav.match(/aria-current="page"/g) ?? []).length, 1);
      assert.match(nav, new RegExp(`href="/login/${portal}"[^>]*aria-current="page"|aria-current="page"[^>]*href="/login/${portal}"`));
      assert.ok(html.indexOf("<nav") < html.indexOf("<h1"), "the switch comes before the heading");
    }
  });

  it("is left out where no portal is given (the /login chooser, reset and sign-up)", () => {
    assert.ok(!render().includes('aria-label="Sign-in portal"'));
  });
});

describe("the card", () => {
  it("has no label above the heading", () => {
    assert.ok(!/<p[^>]*uppercase[^>]*>[^<]*<\/p>\s*<h1/.test(render("interpreter")));
    for (const page of [["app", "login", "interpreter", "page.tsx"], ["app", "login", "agency", "page.tsx"], ["app", "reset-password", "page.tsx"], ["app", "signup", "interpreter", "page.tsx"], ["app", "signup", "interpreter", "confirm", "page.tsx"]]) {
      assert.ok(!read(...page).includes("eyebrow="), page.join("/"));
    }
  });

  it("the portal pages pass their portal and drop the old footer links (the switch and Forgot password? replace them)", () => {
    for (const portal of ["interpreter", "agency"]) {
      const page = read("app", "login", portal, "page.tsx");
      assert.ok(page.includes(`portal="${portal}"`) && page.includes("<LoginFooterNote>"), portal);
      for (const gone of ["Email me a password reset link", "Use the agency sign-in", "Use the interpreter sign-in"]) assert.ok(!page.includes(gone), `${portal}: ${gone}`);
    }
    assert.ok(read("app", "login", "interpreter", "page.tsx").includes('<LoginLink href="/signup/interpreter">Create an account</LoginLink>'));
  });

  it("the footer note sits under a hairline", () => {
    const html = renderToStaticMarkup(React.createElement(shell.LoginFooterNote, null, "New here?"));
    assert.match(html, /border-t border-\[#E6ECE8\][^>]*>New here\?/);
  });
});

describe("the email and password step", () => {
  const step = read("components", "auth", "LoginCredentialsStep.tsx");
  it("puts Forgot password? beside the Password label, after the field in tab order", () => {
    assert.ok(step.includes('href="/reset-password"') && step.includes("Forgot password?"));
    assert.ok(step.indexOf('id="password"') < step.indexOf('href="/reset-password"'), "the field comes first, so Tab goes email, password, then the link");
  });
  it("gives the fields Mail and Lock icons and the shared field style", () => {
    assert.match(step, /icon=\{Mail\}/);
    assert.match(step, /icon=\{Lock\}/);
    assert.ok(step.includes('from "@/components/auth/authField"') && read("components", "auth", "authField.tsx").includes("login-field"));
  });
  it("keeps the owl's focus and peek handlers", () => {
    for (const part of ['follow("email")', "follow(passwordMood)", "onVisibilityChange", 'follow(visible ? "passwordPeek" : "password")']) assert.ok(step.includes(part), part);
  });
});

describe("the sign-in button's words", () => {
  it("show an arrow when idle, a spinner while signing in, and a check once welcomed", async () => {
    const { SubmitLabel } = await import("@/components/auth/SubmitLabel");
    const html = (welcomed: boolean, busy: boolean) => renderToStaticMarkup(React.createElement(SubmitLabel, { welcomed, busy, idle: "Sign in" }));
    assert.match(html(false, false), /Sign in[\s\S]*lucide-arrow-right/);
    assert.match(html(false, true), /lucide-loader[\s\S]*Signing in\.\.\./);
    assert.match(html(true, false), /lucide-check[\s\S]*Welcome!/);
  });
});

describe("Chrome autofill", () => {
  it("is painted the field's own colour, focused or not", () => {
    const css = read("app", "globals.css");
    assert.match(css, /\.login-field:-webkit-autofill[^{]*\{[^}]*0 0 0 1000px #F7F9F7 inset/);
    assert.match(css, /\.login-field:-webkit-autofill:focus[^{]*\{[^}]*1000px #F7F9F7 inset,[^}]*rgb\(16 185 129/);
  });
});
