import { before, beforeEach, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { install, reset, state } from "../availability/harness";

(globalThis as { React?: typeof React }).React = React;

/** The two email-change pages, the agency's request control, and the sign-in notice afterwards. */

before(async () => {
  await install();
  mock.module("next/headers", { namedExports: { cookies: () => ({ set: () => undefined }), headers: () => new Headers() } });
  // A static render has no app router: stand in for the one the request control asks to refresh (the pages' actions use redirect).
  mock.module("next/navigation", { namedExports: { useRouter: () => ({ refresh: () => undefined }), redirect: () => undefined } });
});
beforeEach(reset);

const TOKEN = "d4".repeat(32);
const NEW = "jordan@agency.org";
const read = (...p: string[]) => readFileSync(join(process.cwd(), ...p), "utf8");
const card = async (props: Record<string, unknown>) => {
  const { EmailChangeCard } = await import("@/components/auth/EmailChangeCard");
  return renderToStaticMarkup(React.createElement(EmailChangeCard, { stage: "approve", token: TOKEN, newEmail: NEW, problem: null, sent: false, ...props }));
};

describe("the page card", () => {
  it("for a good link: the new address and a button that posts the token (opening the page spends nothing)", async () => {
    const html = await card({});
    assert.match(html, /<form/);
    assert.match(html, new RegExp(`<input[^>]*type="hidden"[^>]*name="token"[^>]*value="${TOKEN}"|<input[^>]*name="token"[^>]*type="hidden"[^>]*value="${TOKEN}"`));
    assert.ok(html.includes(NEW));
    assert.match(html, /Approve the change/);
    assert.match(await card({ stage: "confirm" }), /Confirm this address/);
  });
  it("the approve page warns that whoever uses the new address could open the account", async () => {
    assert.match(await card({}), /Whoever uses that address will be able to reset your password and open your account, including your private records\. Approve only if that inbox is yours alone\./);
  });
  it("for a bad link: the reason, and no form", async () => {
    for (const [problem, words] of [["invalid", /not valid/], ["expired", /expired/], ["taken", /used by another account/], ["send", /could not send/]] as const) {
      const html = await card({ problem, newEmail: null });
      assert.match(html, words, problem);
      assert.ok(!html.includes("<form"), problem);
      assert.match(html, /role="alert"/);
    }
  });
  it("after approving: says to open the link at the new address", async () => {
    const html = await card({ sent: true, newEmail: null, token: "" });
    assert.match(html, /new address/);
    assert.ok(!html.includes("<form"));
  });
});

describe("the pages", () => {
  it("are kept out of search engines and never send their address (with its token) as a referrer", () => {
    for (const stage of ["approve", "confirm"]) {
      const src = read("src", "app", "email-change", stage, "page.tsx");
      assert.match(src, /robots: \{ index: false, follow: false \}/);
      assert.match(src, /referrer: "no-referrer"/);
      assert.match(src, /force-dynamic/);
    }
  });
  it("are public (the link is the authority) and disallowed for crawlers", async () => {
    const { requiredRoleForPath } = await import("@/lib/auth/routes");
    assert.equal(requiredRoleForPath("/email-change/approve"), null);
    assert.equal(requiredRoleForPath("/email-change/confirm"), null);
    const robots = (await import("@/app/robots")).default();
    const rule = Array.isArray(robots.rules) ? robots.rules[0] : robots.rules;
    assert.ok(([] as string[]).concat(rule.disallow ?? []).includes("/email-change"));
  });
});

describe("the agency's control on the interpreter page", () => {
  const draw = async (pending: { newEmail: string; stage: "approve" | "confirm" } | null) => {
    const { RequestEmailChange } = await import("@/components/interpreters/detail/RequestEmailChange");
    return renderToStaticMarkup(React.createElement(RequestEmailChange, { interpreterId: "1d2c3b4a-5e6f-4a7b-8c9d-0e1f2a3b4c5d", name: "Jordan Ellis", pending }));
  };
  it("offers the request, and says what it is waiting for", async () => {
    assert.match(await draw(null), /Request email change/);
    assert.match(await draw({ newEmail: NEW, stage: "approve" }), /Waiting for Jordan Ellis to approve the change to jordan@agency\.org\./);
    assert.match(await draw({ newEmail: NEW, stage: "confirm" }), /Waiting for jordan@agency\.org to be confirmed\./);
  });
  it("is on the page for registered interpreters only, and the details dialog points to it", () => {
    const page = read("src", "app", "(dashboard)", "interpreters", "[interpreterId]", "page.tsx");
    assert.match(page, /view\.isRegistered && <RequestEmailChange/);
    assert.match(read("src", "components", "interpreters", "detail", "EditInterpreterDetails.tsx"), /Use Request email change to switch it; they approve it by email\./);
  });
  it("reads the pending change through the roster, never by id alone", async () => {
    const { pendingEmailChangeForInterpreter } = await import("@/lib/emailChange");
    state.rows.interpreters = [];
    assert.equal(await pendingEmailChangeForInterpreter("agency-1", "1d2c3b4a-5e6f-4a7b-8c9d-0e1f2a3b4c5d"), null);
    assert.ok(state.ops.includes("select:interpreters"));
    assert.ok(!state.ops.includes("select:verification_tokens"));
  });
});

describe("the sign-in notice", () => {
  it("tells them to use the new address", async () => {
    const { EmailChangedNotice } = await import("@/components/auth/LoginCredentialsStep");
    assert.match(renderToStaticMarkup(React.createElement(EmailChangedNotice)), /Your sign-in email was changed\. Sign in with your new address\./);
    assert.match(read("src", "hooks", "useLoginFlow.ts"), /params\.get\("emailChanged"\) === "true"/);
    assert.match(read("src", "components", "auth", "LoginCredentialsStep.tsx"), /\{emailChanged && <EmailChangedNotice \/>\}/);
  });
});
