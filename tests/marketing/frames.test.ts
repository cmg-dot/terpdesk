import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";

(globalThis as { React?: typeof React }).React = React;

/** The MacBook and iPhone frames around a real screenshot, and the component that puts a screenshot in one. */

const frame = async (kind: "macbook" | "iphone"): Promise<string> => {
  const { DeviceFrame } = await import("@/components/marketing/device/DeviceFrame");
  return renderToStaticMarkup(React.createElement(DeviceFrame, { kind, children: React.createElement("span", null, "inside") }));
};
const shotFrame = async (id: "desk-requests" | "mob-home", props: { priority?: boolean } = {}): Promise<string> => {
  const { ShotFrame } = await import("@/components/marketing/device/ShotFrame");
  return renderToStaticMarkup(React.createElement(ShotFrame, { id, ...props }));
};
const read = (...p: string[]): string => readFileSync(join(process.cwd(), ...p), "utf8").replace(/\r\n/g, "\n");

describe("the MacBook frame", () => {
  it("has a lid with a camera, a screen at 1440 to 900, a hinge and a base with a thumb notch", async () => {
    const html = await frame("macbook");
    for (const part of ["lid", "camera", "screen", "hinge", "base", "notch"]) assert.ok(html.includes(`data-mac-part="${part}"`), part);
    assert.ok(html.includes('data-device="macbook"'));
    assert.match(html, /aspect-\[1440\/900\]/);
    assert.ok(html.includes("inside"));
  });
});

describe("the iPhone frame", () => {
  it("has a titanium rail, a bezel, a status bar, a Dynamic Island and a home indicator", async () => {
    const html = await frame("iphone");
    for (const part of ["rail", "bezel", "status-bar", "island", "home-indicator", "screen"]) assert.ok(html.includes(`data-phone-part="${part}"`), part);
    assert.ok(html.includes('data-device="iphone"'));
    assert.ok(html.includes("inside"));
  });
  it("shows a screen shaped like a phone (the shot is 390 by 844, with a status bar above it)", async () => {
    assert.match(await frame("iphone"), /aspect-\[390\/(8[4-9]\d|9\d\d)\]/);
  });
});

describe("both frames", () => {
  it("are sized by their container, so one definition scales from a phone to a desktop", async () => {
    for (const kind of ["macbook", "iphone"] as const) assert.ok((await frame(kind)).includes("[container-type:inline-size]"), kind);
  });
  it("use only the page's device tokens, with no raw colour", async () => {
    for (const kind of ["macbook", "iphone"] as const) {
      const html = await frame(kind);
      assert.ok(html.includes("var(--device-"), kind);
      assert.ok(!/#[0-9a-fA-F]{3,8}\b/.test(html), `${kind} has a hex colour`);
    }
    const css = read("src", "app", "landing.css");
    for (const token of ["--device-bezel", "--device-metal", "--device-metal-edge", "--device-titanium", "--device-glow"]) assert.ok(css.includes(`${token}:`), token);
  });
  it("do not hide the picture inside from screen readers (it carries its own alt text), but hide their own chrome: the status bar's 9:41 is not content", async () => {
    for (const kind of ["macbook", "iphone"] as const) {
      const html = await frame(kind);
      const screen = html.match(/<[^>]*data-(?:mac|phone)-part="screen"[^>]*>/)?.[0] ?? "";
      assert.ok(screen && !screen.includes("aria-hidden"), kind + ": the screen is not hidden");
    }
    const bar = (await frame("iphone")).match(/<[^>]*data-phone-part="status-bar"[^>]*>/)?.[0] ?? "";
    assert.match(bar, /aria-hidden="true"/);
  });
});

describe("ShotFrame", () => {
  it("draws a MacBook around a desktop shot and an iPhone around a mobile shot", async () => {
    assert.ok((await shotFrame("desk-requests")).includes('data-device="macbook"'));
    assert.ok((await shotFrame("mob-home")).includes('data-device="iphone"'));
  });
  it("renders the real image with alt text, its real width and height, and lazy loading", async () => {
    const html = await shotFrame("desk-requests");
    const img = html.match(/<img [^>]*>/)?.[0] ?? "";
    assert.match(img, /src="\/marketing\/shots\/desk-requests\.webp"/);
    assert.match(img, /alt="[^"]{40,}"/);
    assert.match(img, /width="1100"/);
    assert.match(img, /height="688"/);
    assert.match(img, /loading="lazy"/);
    assert.ok(!/fetchpriority/i.test(img));
  });
  it("with priority drops lazy loading and asks for the image first", async () => {
    const img = (await shotFrame("mob-home", { priority: true })).match(/<img [^>]*>/)?.[0] ?? "";
    assert.ok(!/loading="lazy"/.test(img));
    assert.match(img, /fetchpriority="high"/i);
  });
  it("serves the saved file as it is, with no image-optimizer address", async () => {
    assert.ok(!(await shotFrame("desk-requests")).includes("/_next/image"));
  });
});

describe("the frames are server markup", () => {
  it("have no use client, framer-motion or hook in device/", () => {
    const dir = join("src", "components", "marketing", "device");
    for (const f of readdirSync(join(process.cwd(), dir))) {
      if (f.endsWith(".tsx")) assert.ok(!/"use client"|framer-motion|\buse[A-Z]\w*\(/.test(read(dir, f)), f);
    }
  });
});
