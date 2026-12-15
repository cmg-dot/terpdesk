import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { SCHEME_SCRIPT } from "@/lib/schemeScript";

/**
 * The <head> script that turns an interpreter's data-mode into data-scheme before the first paint. It runs here against a stand-in
 * document and window, exactly as the browser would run the inline string.
 */

function run(mode: string | null, prefersDark: boolean) {
  const attrs = new Map<string, string>();
  if (mode !== null) attrs.set("data-mode", mode);
  const changeListeners: (() => void)[] = [];
  let observer: (() => void) | null = null;
  const media = { matches: prefersDark, addEventListener: (_: string, fn: () => void) => changeListeners.push(fn) };
  const root = {
    getAttribute: (k: string) => attrs.get(k) ?? null,
    setAttribute: (k: string, v: string) => attrs.set(k, v),
    removeAttribute: (k: string) => attrs.delete(k),
  };
  const window = { matchMedia: (q: string) => (assert.equal(q, "(prefers-color-scheme: dark)"), media) };
  class MutationObserver {
    constructor(fn: () => void) {
      observer = fn;
    }
    observe(target: unknown, opts: { attributeFilter: string[] }) {
      assert.equal(target, root);
      assert.deepEqual(opts.attributeFilter, ["data-mode"]);
    }
  }
  new Function("document", "window", "MutationObserver", SCHEME_SCRIPT)({ documentElement: root }, window, MutationObserver);
  return {
    scheme: () => attrs.get("data-scheme") ?? null,
    setMode: (m: string) => {
      attrs.set("data-mode", m);
      observer?.();
    },
    deviceTurns: (dark: boolean) => {
      media.matches = dark;
      changeListeners.forEach((fn) => fn());
    },
  };
}

describe("SCHEME_SCRIPT", () => {
  it("light and dark are what they say, whatever the device prefers", () => {
    assert.equal(run("light", true).scheme(), "light");
    assert.equal(run("dark", false).scheme(), "dark");
  });

  it("system follows the device, and follows it again when the device changes", () => {
    const page = run("system", true);
    assert.equal(page.scheme(), "dark");
    page.deviceTurns(false);
    assert.equal(page.scheme(), "light");
    page.deviceTurns(true);
    assert.equal(page.scheme(), "dark");
  });

  it("a device change does nothing while the mode is not system", () => {
    const page = run("light", false);
    page.deviceTurns(true);
    assert.equal(page.scheme(), "light");
  });

  it("follows a change of data-mode (the picker, or the page refreshing after a save)", () => {
    const page = run("light", true);
    page.setMode("dark");
    assert.equal(page.scheme(), "dark");
    page.setMode("system");
    assert.equal(page.scheme(), "dark");
    page.setMode("light");
    assert.equal(page.scheme(), "light");
  });

  it("an agency or signed-out page (no data-mode) gets no data-scheme", () => {
    assert.equal(run(null, true).scheme(), null);
  });

  it("is small and self-contained", () => {
    assert.ok(SCHEME_SCRIPT.length < 900);
    assert.ok(!/import|require|fetch|localStorage|cookie/.test(SCHEME_SCRIPT));
  });
});
