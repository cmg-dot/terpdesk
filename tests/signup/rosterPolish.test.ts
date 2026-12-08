import { before, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { install } from "../availability/harness";

(globalThis as { React?: typeof React }).React = React;

/** The polish before merge: no button left saying Saving, honest link lifetimes, a request dialog that does not shout its success in red. */

before(async () => {
  await install();
});

const read = (...p: string[]): string => readFileSync(join(process.cwd(), ...p), "utf8");

describe("submitSafely", () => {
  it("hands back the action's own answer", async () => {
    const { submitSafely } = await import("@/lib/submitSafely");
    assert.deepEqual(await submitSafely(async () => ({ success: true as const, n: 1 }), "nope"), { success: true, n: 1 });
  });
  it("turns a thrown error (a dropped connection, a server crash) into a plain failure with our words, never the error's", async () => {
    const { submitSafely } = await import("@/lib/submitSafely");
    const thrown = await submitSafely<{ success: true }>(async () => {
      throw new Error("TypeError: Failed to fetch secret@example.com");
    }, "We could not save the rate. Please try again.");
    assert.deepEqual(thrown, { success: false, error: "We could not save the rate. Please try again." });
  });
});

describe("the three buttons", () => {
  const cases = [
    ["src/components/interpreters/NonStateRateField.tsx", "We could not save the rate. Please try again."],
    ["src/components/interpreters/RosterTab.tsx", "We could not send the invitation. Try again."],
    ["src/components/interpreters/detail/RequestEmailChange.tsx", "We could not send the request. Try again."],
  ] as const;
  for (const [file, words] of cases) {
    it(`${file.split("/").pop()} calls through submitSafely and clears its busy state in a finally`, () => {
      const src = read(file);
      assert.match(src, /submitSafely/);
      assert.ok(src.includes(words), words);
      assert.match(src, /\} finally \{\s*set(Saving|Sending)\((false|null)\);/);
    });
  }
});

describe("the confirm page's wording for a link that cannot be used", () => {
  it("does not promise 24 hours to someone holding a 7 day invitation", async () => {
    const Page = (await import("@/app/signup/interpreter/confirm/page")).default;
    const html = renderToStaticMarkup((await Page({ searchParams: {} })) as React.ReactElement);
    assert.ok(!html.includes("expire after 24 hours"), "the old line");
    assert.match(html, /Invitations last 7 days; a sign-up link you ask for yourself lasts 24 hours\./);
  });
});

describe("the request dialog", () => {
  const src = () => read("src", "components", "interpreters", "detail", "RequestEmailChange.tsx");
  it("starts clean each time it opens, and keeps success apart from errors", () => {
    const open = src().match(/const openDialog = \(\) => \{[\s\S]*?\n  \};/)?.[0] ?? "";
    for (const reset of ['setEmail("")', "setFieldError(null)", "setError(null)", "setNotice(null)", "setOpen(true)"]) assert.ok(open.includes(reset), reset);
    assert.match(src(), /\{notice && [^}]*<p role="status" className="[^"]*text-green-800/);
    assert.match(src(), /\{error && <p role="alert" className="[^"]*text-red-700/);
  });
  it("asks the server for the page again after a request, and follows what the server says is pending", () => {
    assert.match(src(), /router\.refresh\(\)/);
    assert.match(src(), /useEffect\(\(\) => \{?\s*setWaiting\(pending\);?\s*\}?, \[pending\]\)/);
  });
});
