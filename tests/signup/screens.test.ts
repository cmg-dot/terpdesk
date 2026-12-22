import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";

(globalThis as { React?: typeof React }).React = React;

const root = process.cwd();
const read = (...parts: string[]): string => readFileSync(join(root, "src", ...parts), "utf8");
const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]));
const pages = [["app", "signup", "interpreter", "page.tsx"], ["app", "signup", "interpreter", "confirm", "page.tsx"]];
const forms = [["components", "auth", "SignupForm.tsx"], ["components", "auth", "CompleteSignupForm.tsx"]];

describe("the old sign-up is gone", () => {
  it("/register sends people to /signup/interpreter, keeping the query", () => {
    const page = read("app", "register", "page.tsx");
    assert.match(page, /redirect\(query \? `\/signup\/interpreter\?\$\{query\}` : "\/signup\/interpreter"\)/);
  });
  it("its public action, form and schema are deleted, and nothing imports them", () => {
    for (const file of [["app", "actions", "registerInterpreter.ts"], ["components", "register-form.tsx"], ["lib", "validation", "registerInterpreter.ts"]]) {
      assert.equal(existsSync(join(root, "src", ...file)), false, file.join("/"));
    }
    const users = walk(join(root, "src")).filter((f) => /\.tsx?$/.test(f) && /registerInterpreter|register-form/.test(readFileSync(f, "utf8")));
    assert.deepEqual(users, []);
  });
  it("sign-in links to the new page", () => {
    const login = read("app", "login", "interpreter", "page.tsx");
    assert.ok(login.includes('href="/signup/interpreter"') && !login.includes('href="/register"'));
  });
  it("a signed-in person is moved off the sign-up page but can still open a confirm link", () => {
    const middleware = read("middleware.ts");
    assert.match(middleware, /ENTRY_PATHS = \[[^\]]*"\/signup\/interpreter"[^\]]*\]/);
    assert.match(middleware, /matcher: \[[\s\S]*"\/signup\/interpreter",/);
    assert.ok(!middleware.includes("/signup/interpreter/confirm") && !middleware.includes('"/signup/interpreter/:path*"'));
  });
});

describe("the screens", () => {
  it("use the sign-in frame and theme tokens, with no hex colour, no em-dash, no any, under 300 lines", () => {
    for (const file of pages) assert.ok(read(...file).includes("<LoginShell"), file.join("/"));
    for (const file of [...pages, ...forms]) {
      const source = read(...file);
      assert.ok(!/#[0-9a-fA-F]{3,6}\b/.test(source), `${file.join("/")} has a hex colour`);
      assert.ok(!source.includes("—") && !/:\s*any\b|\bas any\b/.test(source) && source.split("\n").length <= 300, file.join("/"));
    }
  });
  it("the two sentences this slice edited carry no em-dash", () => {
    assert.ok(read("components", "agencies", "ConnectWithAgencyCard.tsx").includes("does not give you access: the agency decides."));
    // The sign-in card polish (2026-12-23) split the sentence: the link, then the note under it.
    assert.ok(read("app", "login", "interpreter", "page.tsx").includes("Create an account</LoginLink>") && read("app", "login", "interpreter", "page.tsx").includes("It gives you a profile, not agency access."));
  });
  it("the confirm page keeps its token out of search engines and Referer headers", () => {
    assert.match(read(...pages[1]), /robots: \{ index: false, follow: false \}, referrer: "no-referrer"/);
  });
  it("the sign-up page says so when this server cannot send, instead of showing the form", () => {
    assert.match(read(...pages[0]), /canSendAccountEmail\(\)/);
    assert.ok(read(...pages[0]).includes("Sign-up is not available right now."));
  });
  it("asking has name, email, phone and a hidden field, and no password", async () => {
    const { SignupForm } = await import("@/components/auth/SignupForm");
    const html = renderToStaticMarkup(React.createElement(SignupForm));
    for (const name of ["name", "email", "phone", "website"]) assert.ok(html.includes(`name="${name}"`), name);
    assert.ok(!html.includes('type="password"'));
    assert.ok(html.includes("Terms &amp; Conditions"), "the agreement notice");
    assert.match(html, /aria-hidden="true"[\s\S]*name="website"/);
    assert.match(html, /tabindex="-1"/i);
  });
  it("confirming asks for the password twice and a ticked agreement, then goes to sign-in", () => {
    const form = read(...forms[1]);
    for (const part of ["PasswordInput", "PasswordRequirements", "confirmPassword", "acceptTerms", "I agree to the", 'router.push("/login/interpreter?registered=true")']) assert.ok(form.includes(part), part);
    assert.match(form, /acceptTerms: false/, "unticked to begin with");
    assert.ok(!form.includes("signIn("));
  });
});
