import { before, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";

(globalThis as { React?: typeof React }).React = React;

/** Invoices is three pages under one layout with a link sub-nav; every other invoice screen has a proper way back; scroll areas are styled. */

const root = process.cwd();
const APP = join(root, "src", "app", "(interpreter)", "my-work", "invoices");
const read = (...p: string[]) => readFileSync(join(root, ...p), "utf8");
const walk = (dir: string): string[] => readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? walk(join(dir, n)) : [join(dir, n)]));

before(() => {
  mock.module("next/navigation", { namedExports: { usePathname: () => "/my-work/invoices/payers", useRouter: () => ({ refresh: () => undefined, push: () => undefined }) } });
});

describe("the Invoices sub-nav", () => {
  it("the three tabs are pages under one layout", () => {
    for (const f of ["page.tsx", "payers/page.tsx", "business/page.tsx", "layout.tsx"]) assert.ok(existsSync(join(APP, "(tabs)", f)), f);
    assert.ok(!existsSync(join(APP, "page.tsx")) && !existsSync(join(APP, "payers", "page.tsx")), "the old pages moved");
    assert.ok(readFileSync(join(APP, "(tabs)", "layout.tsx"), "utf8").includes("InvoicesSubNav"));
  });
  it("the sub-nav marks the current page", async () => {
    const { InvoicesSubNav } = await import("@/components/invoices/InvoicesSubNav");
    const html = renderToStaticMarkup(React.createElement(InvoicesSubNav));
    assert.equal(html.match(/aria-current="page"/g)?.length, 1);
    assert.match(html, /<a[^>]*href="\/my-work\/invoices\/payers"[^>]*aria-current="page"[^>]*>Payers &amp; Rates<\/a>|<a[^>]*aria-current="page"[^>]*href="\/my-work\/invoices\/payers"[^>]*>Payers &amp; Rates<\/a>/);
    const hrefs = Array.from(html.matchAll(/href="([^"]+)"/g), (m) => m[1]);
    assert.deepEqual(hrefs, ["/my-work/invoices", "/my-work/invoices/payers", "/my-work/invoices/business"]);
    assert.match(html, /<nav[^>]*aria-label="Invoices sections"/);
  });
});

describe("ways back", () => {
  it('no bare "All invoices" link remains', () => {
    const files = [...walk(APP), ...walk(join(root, "src", "components", "invoices"))];
    assert.deepEqual(files.filter((f) => readFileSync(f, "utf8").includes("All invoices")).map((f) => f.slice(root.length)), []);
    for (const f of [join(APP, "new", "page.tsx"), join(APP, "[id]", "edit", "page.tsx"), join(root, "src", "components", "invoices", "InvoiceDetailView.tsx")]) {
      assert.ok(readFileSync(f, "utf8").includes("BackToInvoices"), f);
    }
  });
  it("the back link is a labelled quiet button", async () => {
    const { BackToInvoices } = await import("@/components/invoices/BackToInvoices");
    const html = renderToStaticMarkup(React.createElement(BackToInvoices));
    assert.match(html, /href="\/my-work\/invoices"/);
    assert.match(html, /aria-label="Back to invoices"/);
  });
  it("My work's Invoices link is outside the tab list", async () => {
    const { MyWorkTabs } = await import("@/components/myWork/MyWorkTabs");
    const html = renderToStaticMarkup(React.createElement(MyWorkTabs, { initialView: "jobs", jobs: React.createElement("div") }));
    const tablist = /<div[^>]*role="tablist"[^>]*>([\s\S]*?)<\/div>/.exec(html)?.[1] ?? "";
    assert.ok(tablist.length > 0 && !tablist.includes('href="/my-work/invoices"'), tablist);
    assert.ok(html.includes('href="/my-work/invoices"'));
  });
});

describe("tabs and scroll areas", () => {
  it("the business page shows only business details", () => {
    const business = readFileSync(join(APP, "(tabs)", "business", "page.tsx"), "utf8");
    assert.ok(business.includes("loadBusinessPage"));
    assert.ok(read("src", "components", "invoices", "BusinessDetailsClient.tsx").includes("BusinessDetailsForm"));
    assert.ok(!read("src", "components", "invoices", "PayersPageClient.tsx").includes("BusinessDetailsForm"));
  });
  it("the invoice table scrolls with the house scrollbar", () => {
    const preview = read("src", "components", "invoices", "InvoicePreview.tsx");
    assert.ok(preview.includes("SCROLLBAR_CLASS") && preview.includes("[&::-webkit-scrollbar]:h-2"));
  });
});
