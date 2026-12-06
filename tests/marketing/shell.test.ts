import { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { LEGAL_CONTACT } from "@/lib/legal/contact";

(globalThis as { React?: typeof React }).React = React;

/** The page's frame: skip link, landmarks, the header's and footer's links, the demo button. */

const KEY = "NEXT_PUBLIC_DEMO_URL";
afterEach(() => { delete process.env[KEY]; });

const page = async (workspaceHref: string | null = null): Promise<string> => {
  const { LandingPage } = await import("@/components/marketing/LandingPage");
  return renderToStaticMarkup(React.createElement(LandingPage, { workspaceHref }));
};
const hrefs = (html: string): string[] => Array.from(html.matchAll(/href="([^"]*)"/g), (m) => m[1]);

describe("the frame", () => {
  it("has a skip link to the main region, and header, main and footer landmarks", async () => {
    const html = await page();
    assert.ok(html.includes('href="#main"'));
    assert.ok(html.includes('<main id="main"'));
    assert.ok(/<header[\s>]/.test(html) && /<footer[\s>]/.test(html));
    assert.ok(html.includes("terp-landing"));
  });
  it("the header links to sign-in and the sections, and offers contact by email", async () => {
    const links = hrefs(await page());
    for (const h of ["/login", "#features", "#how-it-works", "#demo", "#security", `mailto:${LEGAL_CONTACT.email}`]) assert.ok(links.includes(h), h);
  });
  it("shows Open your workspace only when there is a workspace to open", async () => {
    assert.ok(!(await page()).includes("Open your workspace"));
    const html = await page("/dashboard");
    assert.ok(html.includes("Open your workspace") && hrefs(html).includes("/dashboard"));
  });
  it("the mobile menu is a native disclosure, so it works without JavaScript", async () => assert.ok(/<details[^>]*>\s*<summary/.test(await page())));
});

describe("the footer", () => {
  it("names the owner and carries the legal contact, Terms, Privacy and sign-in", async () => {
    const html = await page();
    assert.ok(html.includes("terpDESK is owned and operated by Christy McDade Interpreting Services"));
    assert.ok(html.includes(LEGAL_CONTACT.address));
    const links = hrefs(html);
    for (const h of [`mailto:${LEGAL_CONTACT.email}`, "tel:+12533943781", "/terms", "/privacy", "/login"]) assert.ok(links.includes(h), h);
  });
  it("does not carry the ASL Professionals name or theme", async () => {
    const html = await page();
    assert.ok(!/ASL Professionals/i.test(html) && !html.includes("asl_professionals"));
  });
});

describe("the demo button", () => {
  it("is drawn only when NEXT_PUBLIC_DEMO_URL is an https address", async () => {
    assert.ok(!(await page()).includes("Explore live demo"));
    process.env[KEY] = "http://insecure.test";
    assert.ok(!(await page()).includes("Explore live demo"));
    process.env[KEY] = "https://demo.example.test/login";
    const html = await page();
    assert.ok(html.includes("Explore live demo") && hrefs(html).includes("https://demo.example.test/login"));
  });
});

describe("the header on the narrowest phone", () => {
  it("uses slim buttons below 640px so the logo, Sign in and Menu fit in 320px", async () => {
    const html = await page();
    const header = html.slice(html.indexOf("<header"), html.indexOf("</header>"));
    const pills = header.match(/<(?:a|summary)[^>]*class="[^"]*min-h-11[^"]*"/g) ?? [];
    assert.ok(pills.length >= 2);
    for (const p of pills) assert.ok(p.includes("px-3 sm:px-5"), p);
  });
});
