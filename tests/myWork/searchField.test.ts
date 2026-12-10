import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";

(globalThis as { React?: typeof React }).React = React;

/** The shared search box (My work and the New invoice picker): "/" to jump to it, Escape to clear, a clear button while there is text. */

const field = async (value: string) => {
  const { SearchField } = await import("@/components/ui/SearchField");
  return renderToStaticMarkup(React.createElement(SearchField, { value, onChange: () => undefined, placeholder: "Search label or setting", ariaLabel: "Search jobs to invoice", maxLength: 100 }));
};

describe("SearchField", () => {
  it("renders the field", async () => {
    const html = await field("");
    for (const part of ['type="search"', 'placeholder="Search label or setting"', 'aria-label="Search jobs to invoice"', 'maxLength="100"', ">/</kbd>"]) assert.ok(html.includes(part), part);
    assert.ok(!html.includes("Clear search"));
  });
  it("clear button with text", async () => {
    const html = await field("lee");
    assert.ok(html.includes('aria-label="Clear search"') && html.includes('value="lee"'));
    assert.ok(!html.includes(">/</kbd>"));
  });
  it('"/" leaves focus alone while a dialog or drawer is open', async () => {
    const { dialogOpen } = await import("@/hooks/useSlashToFocus");
    const root = (found: boolean) => ({ querySelector: (sel: string) => (found && sel === '[role="dialog"]' ? ({} as Element) : null) });
    assert.equal(dialogOpen(root(true)), true);
    assert.equal(dialogOpen(root(false)), false);
    assert.equal(dialogOpen(undefined), false);
    const source = (await import("node:fs")).readFileSync("src/hooks/useSlashToFocus.ts", "utf8");
    assert.match(source, /dialogOpen\(document\)/, "the shortcut checks for an open dialog");
  });
  it("My work toolbar keeps its search", async () => {
    const source = (await import("node:fs")).readFileSync("src/components/myWork/MyWorkToolbar.tsx", "utf8");
    assert.ok(source.includes("<SearchField") && !source.includes('type="search"'), "the toolbar uses the shared field");
  });
});
