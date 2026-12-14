import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AUDIENCES } from "@/components/marketing/content";
import { audienceFromHash, nextTab } from "@/components/marketing/tabs";

(globalThis as { React?: typeof React }).React = React;

/** The Agencies | Interpreters switcher: its keyboard model, its starting tab, and what the server sends for both panels. */

describe("nextTab", () => {
  it("arrows cycle between the two tabs", () => {
    assert.equal(nextTab("agencies", "ArrowRight"), "interpreters");
    assert.equal(nextTab("interpreters", "ArrowRight"), "agencies");
    assert.equal(nextTab("agencies", "ArrowLeft"), "interpreters");
    assert.equal(nextTab("interpreters", "ArrowLeft"), "agencies");
  });
  it("Home goes to the first tab and End to the last", () => {
    assert.equal(nextTab("interpreters", "Home"), "agencies");
    assert.equal(nextTab("agencies", "End"), "interpreters");
  });
  it("any other key changes nothing", () => {
    for (const key of ["Enter", " ", "Tab", "a", "ArrowUp", "ArrowDown", "Escape"]) assert.equal(nextTab("agencies", key), "agencies", key);
  });
});

describe("audienceFromHash", () => {
  it("reads #agencies and #interpreters, and nothing else", () => {
    assert.equal(audienceFromHash("#agencies"), "agencies");
    assert.equal(audienceFromHash("#interpreters"), "interpreters");
    for (const bad of ["", "#", "#x", "agencies", "#Agencies", "#agencies2", "#features"]) assert.equal(audienceFromHash(bad), null, bad);
  });
});

const draw = async (initial?: "agencies" | "interpreters"): Promise<string> => {
  const { MotionRoot } = await import("@/components/marketing/MotionRoot");
  const { AudienceSections } = await import("@/components/marketing/AudienceSections");
  return renderToStaticMarkup(React.createElement(MotionRoot, null, React.createElement(AudienceSections, { initial })));
};
describe("the tablist", () => {
  it("has two tabs with the right roles, controls and selection", async () => {
    const html = await draw();
    assert.ok(html.includes('role="tablist"'));
    assert.equal((html.match(/role="tab"/g) ?? []).length, 2);
    for (const a of ["agencies", "interpreters"]) {
      assert.ok(html.includes(`aria-controls="panel-${a}"`), a);
      assert.ok(html.includes(`id="tab-${a}"`), a);
      assert.ok(html.includes(`id="panel-${a}"`), a);
    }
    assert.ok(/id="tab-agencies"[^>]*aria-selected="true"/.test(html) || /aria-selected="true"[^>]*id="tab-agencies"/.test(html));
    assert.ok(/id="tab-interpreters"[^>]*aria-selected="false"/.test(html) || /aria-selected="false"[^>]*id="tab-interpreters"/.test(html));
  });
  it("starts on the interpreters tab when asked to", async () => {
    const html = await draw("interpreters");
    assert.ok(/id="tab-interpreters"[^>]*aria-selected="true"/.test(html) || /aria-selected="true"[^>]*id="tab-interpreters"/.test(html));
  });
  it("gives the selected tab the shared-layout pill and the other none", async () => {
    const html = await draw();
    assert.equal((html.match(/data-audience-pill/g) ?? []).length, 1);
  });
});

describe("the panels", () => {
  it("are both in the server HTML, with only the selected one visible", async () => {
    const html = await draw();
    const agencies = html.slice(html.lastIndexOf("<div", html.indexOf('id="panel-agencies"')), html.indexOf('id="panel-agencies"') + 300);
    const interpreters = html.slice(html.lastIndexOf("<div", html.indexOf('id="panel-interpreters"')), html.indexOf('id="panel-interpreters"') + 300);
    assert.ok(!/ hidden=""/.test(agencies.slice(0, agencies.indexOf(">"))), "agencies visible");
    assert.ok(/ hidden=""/.test(interpreters.slice(0, interpreters.indexOf(">"))), "interpreters hidden");
    for (const f of [...AUDIENCES.agencies.features, ...AUDIENCES.interpreters.features]) assert.ok(html.includes(f.title), f.title);
  });
  it("marks only billing preparation Coming soon; personal invoices are live", async () => {
    const html = await draw();
    assert.equal((html.match(/Coming soon/g) ?? []).length, 1);
    const cards = Array.from(html.matchAll(/<article[^]*?<[/]article>/g), (m) => m[0]).filter((c) => c.includes("Coming soon"));
    assert.deepEqual(cards.map((c) => /Billing preparation|Personal invoices/.exec(c)?.[0]), ["Billing preparation"]);
  });
  it("chips the three Interpreter Pro cards, and shows the free vs Pro note in the interpreters panel only", async () => {
    const html = await draw();
    const cards = Array.from(html.matchAll(/<article[^]*?<[/]article>/g), (m) => m[0]).filter((c) => c.includes("data-pro-chip"));
    assert.deepEqual(cards.map((c) => /Your own work records|Calendar feed and open times|Personal invoices/.exec(c)?.[0]), ["Your own work records", "Calendar feed and open times", "Personal invoices"]);
    assert.ok(cards.every((c) => c.includes(">Interpreter Pro<")));
    const interpreters = html.slice(html.indexOf('id="panel-interpreters"'));
    assert.ok(interpreters.includes(AUDIENCES.interpreters.note ?? "missing"));
    assert.equal(html.slice(0, html.indexOf('id="panel-interpreters"')).includes("Agency work is always free"), false);
  });
  it("has one heading for the features and one for how it works, and the steps of both audiences in order", async () => {
    const html = await draw();
    assert.equal((html.match(/<h2[\s>]/g) ?? []).length, 2);
    for (const a of ["agencies", "interpreters"] as const) {
      let from = 0;
      for (const step of AUDIENCES[a].steps) {
        const at = html.indexOf(step.title, from);
        assert.ok(at >= from, `${a}: ${step.title}`);
        from = at;
      }
    }
  });
});
