import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AgreementSignForm } from "@/components/confidentiality/AgreementSignForm";
import { ConfidentialityDueNotice } from "@/components/confidentiality/ConfidentialityDueCard";
import { requiredRoleForPath } from "@/lib/auth/routes";
import { scrolledToEnd } from "@/lib/confidentiality/readState";

(globalThis as { React?: typeof React }).React = React;

/** The interpreter's side: a plain page to read and sign (no modal), and the Home card while it is due. */

const version = { id: "v1", title: "Confidentiality agreement", body: "I will keep all client information confidential.", textSha256: "a".repeat(64) };

describe("AgreementSignForm", () => {
  const html = renderToStaticMarkup(React.createElement(AgreementSignForm, { version, periodLabel: "January to June 2027", onSigned: () => undefined }));
  it("the agreement is a focusable region named by its title, with a Mark as read button for screen readers", () => {
    assert.match(html, /<div[^>]*role="region"[^>]*aria-label="Confidentiality agreement"[^>]*tabindex="0"|<div[^>]*tabindex="0"[^>]*role="region"[^>]*aria-label="Confidentiality agreement"/i);
    assert.match(html, /<button[^>]*type="button"[^>]*>Mark as read<\/button>/);
  });
  it("a visible Full name label, I agree (locked until read) and Sign agreement", () => {
    assert.match(html, /<label[^>]*for="agreement-name"[^>]*>Full name<\/label>/);
    assert.match(html, /<input[^>]*id="agreement-name"/);
    assert.match(html, /<input[^>]*type="checkbox"[^>]*disabled=""[^>]*>[\s\S]*I agree/);
    assert.match(html, /<button[^>]*type="submit"[^>]*>Sign agreement<\/button>/);
  });
  it("names the period it covers", () => {
    assert.ok(html.includes("January to June 2027"));
  });
});

describe("scrolledToEnd", () => {
  it("within 8px of the end, or nothing to scroll", () => {
    assert.equal(scrolledToEnd({ scrollTop: 492, clientHeight: 500, scrollHeight: 1000 }), true);
    assert.equal(scrolledToEnd({ scrollTop: 400, clientHeight: 500, scrollHeight: 1000 }), false);
    assert.equal(scrolledToEnd({ scrollTop: 0, clientHeight: 500, scrollHeight: 480 }), true);
  });
});

describe("ConfidentialityDueNotice", () => {
  const render = (status: "signed" | "due" | "overdue" | null) => renderToStaticMarkup(React.createElement(ConfidentialityDueNotice, { status, periodLabel: "January to June 2027" }));
  it("due or overdue: says so and links to the page", () => {
    for (const status of ["due", "overdue"] as const) {
      const html = render(status);
      assert.match(html, /<a[^>]*href="\/confidentiality"[^>]*>Review and sign<\/a>/);
      assert.ok(html.includes(status === "due" ? "Confidentiality agreement due" : "Confidentiality agreement overdue"));
    }
  });
  it("signed or nothing published: nothing", () => {
    assert.equal(render("signed"), "");
    assert.equal(render(null), "");
  });
});

describe("the route", () => {
  it("is for interpreters only", () => {
    assert.equal(requiredRoleForPath("/confidentiality"), "interpreter");
  });
});
