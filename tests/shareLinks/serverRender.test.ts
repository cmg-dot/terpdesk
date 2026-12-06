import { before, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";

(globalThis as { React?: typeof React }).React = React;

/**
 * The app-wide provider draws nothing until it has loaded in the browser. A shared open-times page must be drawn on the server too:
 * otherwise a missing link answers 200 instead of 404, because "not found" is only reached after the status has been sent.
 */

let pathname = "/";
let provider: (props: { children: React.ReactNode }) => React.ReactNode;

before(async () => {
  mock.module("next/navigation", { namedExports: { usePathname: () => pathname } });
  mock.module("next-auth/react", { namedExports: { useSession: () => ({ data: null }) } });
  ({ GlobalProvider: provider } = (await import("@/context/GlobalContext")) as unknown as { GlobalProvider: typeof provider });
});

const serverHtml = (path: string): string => {
  pathname = path;
  return renderToStaticMarkup(React.createElement(provider as React.FC<{ children: React.ReactNode }>, null, React.createElement("p", null, "page content")));
};

describe("what the server draws", () => {
  it("includes a shared open-times page", () => {
    assert.equal(serverHtml(`/open-times/${"a".repeat(43)}`), "<p>page content</p>");
  });
  it("includes the public landing and legal pages (they use none of the workspace's data, and crawlers and visitors without JavaScript must see them)", () => {
    for (const path of ["/", "/terms", "/privacy"]) assert.equal(serverHtml(path), "<p>page content</p>", path);
  });
  it("is unchanged everywhere else", () => {
    for (const path of ["/jobs", "/interpreter-calendar", "/login", "/dashboard", "/open-times", "/open-timesheet/x", "/timesheet/x", "/termsx", "/privacy/x"]) assert.equal(serverHtml(path), "", path);
  });
});
