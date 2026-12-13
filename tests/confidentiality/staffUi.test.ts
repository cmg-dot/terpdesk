import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ConfidentialityBadge } from "@/components/interpreters/ConfidentialityBadge";
import { AgreementPublishForm } from "@/components/settings/ConfidentialityAgreementCard";

(globalThis as { React?: typeof React }).React = React;

/** Staff side: the roster badge (words, not only colour) and the publish form on Settings. */

describe("ConfidentialityBadge", () => {
  const render = (status: "signed" | "due" | "overdue" | null) => renderToStaticMarkup(React.createElement(ConfidentialityBadge, { status }));
  it("says Signed, Agreement due or Agreement overdue", () => {
    assert.ok(render("signed").includes("Signed"));
    assert.ok(render("due").includes("Agreement due"));
    assert.ok(render("overdue").includes("Agreement overdue"));
    assert.match(render("due"), /data-confidentiality="due"/);
  });
  it("nothing published, or a shadow profile: no badge", () => {
    assert.equal(render(null), "");
  });
});

describe("AgreementPublishForm", () => {
  const html = renderToStaticMarkup(React.createElement(AgreementPublishForm, { initialTitle: "Agreement", initialBody: "The full text of the agreement.", hasCurrent: true, onPublished: () => undefined }));
  it("labelled title and text, an unticked immediate re-signature box, and Publish", () => {
    assert.match(html, /<label[^>]*for="agreement-title"[^>]*>Title<\/label>/);
    assert.match(html, /<label[^>]*for="agreement-body"[^>]*>Agreement text<\/label>/);
    assert.match(html, /<textarea[^>]*id="agreement-body"/);
    assert.match(html, /<input[^>]*type="checkbox"(?![^>]*checked)[^>]*>[\s\S]*Require immediate re-signature/);
    assert.match(html, /<button[^>]*>Publish<\/button>/);
  });
  it("says when a new text takes effect", () => {
    assert.ok(html.includes("starts on the next January 1 or July 1"));
  });
});
