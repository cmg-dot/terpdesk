import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { requiredRoleForPath } from "@/lib/auth/routes";
import type { SharePage } from "@/lib/availabilityShare/page";

(globalThis as { React?: typeof React }).React = React;

/** The page a recipient sees, signed out. */

const read = (...parts: string[]): string => readFileSync(join(process.cwd(), ...parts), "utf8");
type Shown = Exclude<SharePage, { kind: "missing" }>;
const render = async (result: Shown): Promise<string> => {
  const { OpenTimesView } = await import("@/components/share/OpenTimesView");
  return renderToStaticMarkup(React.createElement(OpenTimesView, { result }));
};
const day = (date: string, label: string, open: [number, number][], tzAbbr = "PST") => ({ date, label, tzAbbr, open: open.map(([start, end]) => ({ start, end })) });
const OK: Shown = {
  kind: "ok",
  view: {
    name: "Sam R.",
    zone: "America/Los_Angeles",
    // 8 PM on January 5 in Los Angeles.
    expiresAt: "2027-01-06T04:00:00.000Z",
    days: [day("2027-01-04", "Mon, Jan 4", [[540, 660], [780, 1020]]), day("2027-01-05", "Tue, Jan 5", []), day("2027-03-14", "Sun, Mar 14", [[0, 1440]], "PDT")],
  },
};
const TIME = /\d{1,2}:\d{2} [AP]M/;

describe("a live link", () => {
  it("shows the name, zone, expiry date in that zone, and each day's open times", async () => {
    const html = await render(OK);
    for (const text of ["Sam R.", "Open times", "America/Los_Angeles (PST)", "This link expires Jan 5, 2027.", "Mon, Jan 4", "9:00 AM – 11:00 AM", "1:00 PM – 5:00 PM", "Tue, Jan 5", "No open times", "Sun, Mar 14", "All day", "terpDESK"]) {
      assert.ok(html.includes(text), text);
    }
  });
  it("marks a day whose zone abbreviation differs, and only that day", async () => {
    assert.equal((await render(OK)).split("PDT").length - 1, 1);
  });
  it("offers nothing to click, send or fill in", async () => {
    assert.ok(!/<a[\s>]|<button|<form|<input/.test(await render(OK)));
  });
});

describe("the other answers", () => {
  it("too many views, and unavailable, show a message and no time", async () => {
    const limited = await render({ kind: "limited" });
    assert.ok(limited.includes("This link has been opened too often. Try again later."));
    const down = await render({ kind: "unavailable" });
    assert.ok(down.includes("Open times are temporarily unavailable. Please try again soon."));
    for (const html of [limited, down]) assert.ok(!TIME.test(html));
  });
  it("a missing link says only that it is not available", async () => {
    const NotFound = (await import("@/app/open-times/[token]/not-found")).default;
    const html = renderToStaticMarkup(React.createElement(NotFound));
    assert.ok(html.includes("This link is not available."));
    assert.ok(!/expired|revoked|unknown/i.test(html));
  });
});

describe("how the address is served", () => {
  const source = () => read("src", "app", "open-times", "[token]", "page.tsx");

  it("is read fresh, never indexed, and answers 404 for a missing link", () => {
    for (const part of ['dynamic = "force-dynamic"', "index: false, follow: false", 'referrer: "no-referrer"', "notFound()", "loadSharePage("]) assert.ok(source().includes(part), part);
  });
  it("sends no Referer and asks not to be indexed, in headers", async () => {
    const config = (await import("../../next.config.mjs")).default as { headers: () => Promise<{ source: string; headers: { key: string; value: string }[] }[]> };
    const rules = await config.headers();
    assert.deepEqual(rules.find((r) => r.source === "/open-times/:token*")?.headers, [
      { key: "Referrer-Policy", value: "no-referrer" },
      { key: "X-Robots-Tag", value: "noindex, nofollow" },
    ]);
  });
  it("needs no sign-in", () => {
    assert.equal(requiredRoleForPath("/open-times/abc"), null);
    assert.ok(!read("src", "middleware.ts").includes("open-times"));
  });
});
