import { before, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { SignoffMeta } from "@/lib/signoffs/rules";

(globalThis as { React?: typeof React }).React = React;

/** The whole-branch review's fixes: where focus goes when a sheet closes, the paper under the header, the phone's save error, touch size, announcements, the sub-nav's scroll. */

const read = (...p: string[]) => readFileSync(join(process.cwd(), ...p), "utf8");

before(() => {
  mock.module("next/navigation", { namedExports: { usePathname: () => "/my-work/invoices", useRouter: () => ({ refresh: () => undefined, push: () => undefined }) } });
});

describe("focus after a sheet closes", () => {
  it("the caller's choice wins, then the trigger if it is still there, then the fallback", async () => {
    const { focusAfterClose } = await import("@/lib/focusTrap");
    const el = (connected: boolean) => ({ isConnected: connected }) as unknown as HTMLElement;
    const chosen = el(true), previous = el(true), fallback = el(true);
    assert.deepEqual(focusAfterClose(previous, () => chosen, fallback), { target: chosen, preventScroll: false });
    assert.deepEqual(focusAfterClose(previous, () => null, fallback), { target: previous, preventScroll: false });
    assert.deepEqual(focusAfterClose(el(false), undefined, fallback), { target: fallback, preventScroll: true }, "the heading fallback never scrolls the page");
    assert.deepEqual(focusAfterClose(null, undefined, null), { target: null, preventScroll: true });
  });
  it("the Sheet takes a returnFocus option and the modal lock uses focusAfterClose", () => {
    assert.match(read("src", "components", "ui", "Sheet.tsx"), /returnFocus\?: \(\) => HTMLElement \| null/);
    assert.match(read("src", "hooks", "useModalLock.ts"), /focusAfterClose\(/);
    assert.match(read("src", "hooks", "useModalLock.ts"), /preventScroll/);
  });
  it("a sheet whose trigger goes away chooses where focus lands", () => {
    // The checklist's Add a payer and the empty builder's Add a payer both disappear once a payer exists; the job card's Get sign-off once signed.
    assert.match(read("src", "components", "invoices", "InvoicesSetupChecklist.tsx"), /returnFocus=\{/);
    assert.match(read("src", "components", "invoices", "DraftBuilderClient.tsx"), /returnFocus=\{/);
    assert.match(read("src", "components", "myWork", "PersonalJobRow.tsx"), /returnFocus=\{/);
    assert.match(read("src", "components", "myWork", "SignoffSheet.tsx"), /returnFocus/);
  });
});

describe("the builder", () => {
  it("the paper column sits below the sticky header", () => {
    const pane = read("src", "components", "invoices", "DraftPaperPane.tsx");
    assert.match(pane, /sticky top-24/);
    assert.match(pane, /max-h-\[calc\(100vh-7rem\)\]/);
  });
  it("the paper column announces its total", () => {
    assert.match(read("src", "components", "invoices", "DraftPaperPane.tsx"), /aria-live="polite"[^>]*>[\s\S]{0,80}Total due|Total due[\s\S]{0,120}aria-live="polite"/);
  });
  it("below 1280 a save problem shows in the totals bar, next to Save", async () => {
    const { DraftTotalsBar } = await import("@/components/invoices/DraftTotalsBar");
    const html = renderToStaticMarkup(React.createElement(DraftTotalsBar, { count: 2, totalCents: 1000, canSave: true, saving: false, problem: "That payer was archived. Choose another payer.", onPreview: () => undefined, onSave: () => undefined } as never));
    assert.match(html, /data-totals-bar=""[\s\S]*role="alert"[^>]*>That payer was archived/);
    assert.ok(!read("src", "components", "invoices", "DraftBuilder.tsx").includes("xl:hidden\">{problem}"), "no second copy after the job list");
  });
});

describe("the job card and the sub-nav", () => {
  it("the Signed off toggle is a full-size tap target on a phone", async () => {
    const { SignedOffToggle } = await import("@/components/myWork/SignoffStatus");
    const html = renderToStaticMarkup(React.createElement(SignedOffToggle, { expanded: false, controls: "x", onToggle: () => undefined }));
    assert.match(html, /class="[^"]*min-h-11[^"]*sm:min-h-8/);
  });
  it("the sub-nav scrolls sideways only, with its rule on the list", async () => {
    const { InvoicesSubNav } = await import("@/components/invoices/InvoicesSubNav");
    const html = renderToStaticMarkup(React.createElement(InvoicesSubNav));
    const nav = /<nav[^>]*class="([^"]*)"/.exec(html)?.[1] ?? "";
    const ul = /<ul[^>]*class="([^"]*)"/.exec(html)?.[1] ?? "";
    assert.ok(nav.includes("overflow-y-hidden") && !nav.includes("border-b"), nav);
    assert.ok(ul.includes("border-b"), ul);
  });
});

export type { SignoffMeta };
