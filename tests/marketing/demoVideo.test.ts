import { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { LAUNCH_VIDEO } from "@/components/marketing/assets";
import { DEMO_COPY, DEMO_TRANSCRIPT } from "@/components/marketing/content";

(globalThis as { React?: typeof React }).React = React;

/** The demo video section: our own film, nothing of it fetched before a click, a caption, a transcript, and no third party at all. */

const KEY = "NEXT_PUBLIC_DEMO_VIDEO_ID";
afterEach(() => { delete process.env[KEY]; });

const section = async (demoHref: string | null = null): Promise<string> => {
  const { MotionRoot } = await import("@/components/marketing/MotionRoot");
  const { DemoSection } = await import("@/components/marketing/DemoSection");
  return renderToStaticMarkup(React.createElement(MotionRoot, null, React.createElement(DemoSection, { demoHref })));
};
const view = async (props: { transcript?: string[]; playing?: boolean }): Promise<string> => {
  const { DemoVideoView } = await import("@/components/marketing/DemoVideo");
  const { MotionRoot } = await import("@/components/marketing/MotionRoot");
  return renderToStaticMarkup(React.createElement(MotionRoot, null, React.createElement(DemoVideoView, { transcript: [], playing: false, onPlay: () => undefined, ...props })));
};
const text = (html: string): string => html.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#x27;/g, "'").replace(/\s+/g, " ");

describe("before the click", () => {
  it("shows our own poster and a play button, the caption, and nothing of the film", async () => {
    const html = await section();
    assert.match(html, /<button[^>]*aria-label="Play the demo walkthrough"/);
    assert.ok(html.includes("demo-poster.webp"));
    assert.ok(html.includes('id="demo"'));
    assert.ok(text(html).includes(DEMO_COPY.caption) && text(html).includes(DEMO_COPY.soundNote));
    assert.ok(!html.includes("<video") && !html.includes("<iframe"), "no player before a click");
    assert.ok(!html.replace(/<noscript>[\s\S]*?<\/noscript>/g, "").includes("/videos/"), "the file is named only inside noscript");
  });
  it("no longer says the film is coming soon, and names no third party", async () => {
    const html = await section();
    assert.ok(!/coming soon/i.test(html));
    assert.ok(!/youtube/i.test(html));
  });
  it("gives a visitor with scripts off a plain link to the file, inside noscript", async () => {
    const html = await section();
    const ns = html.match(/<noscript>([\s\S]*?)<\/noscript>/)?.[1] ?? "";
    assert.ok(ns.includes(`href="${LAUNCH_VIDEO.src}"`), ns);
    assert.ok(/Open the film/.test(ns));
  });
  it("offers the live demo button only when it is configured", async () => {
    assert.ok(!(await section()).includes("Explore live demo"));
    assert.ok((await section("https://demo.example.test/login")).includes("Explore live demo"));
  });
  it("ignores NEXT_PUBLIC_DEMO_VIDEO_ID: the variable no longer means anything", async () => {
    const before = await section();
    process.env[KEY] = "dQw4w9WgXcQ";
    assert.equal(await section(), before);
  });
});

describe("after the click", () => {
  it("draws exactly one native video of our own file, with sound, controls and the poster, and nothing else", async () => {
    const html = await view({ playing: true });
    const videos = html.match(/<video[^>]*>/g) ?? [];
    assert.equal(videos.length, 1);
    const tag = videos[0];
    assert.ok(tag.includes(`src="${LAUNCH_VIDEO.src}"`), tag);
    assert.match(tag, /\scontrols(=""|\s|>)/);
    assert.match(tag, /\sautoPlay(=""|\s|>)|\sautoplay(=""|\s|>)/i);
    assert.match(tag, /\splaysinline(=""|\s|>)/i);
    assert.match(tag, /preload="auto"/);
    assert.match(tag, /poster="\/marketing\/demo-poster\.webp"/);
    assert.ok(!/\smuted/i.test(tag) && !/\sloop/i.test(tag), "the film has sound and plays once");
    assert.match(tag, /(?:aria-label|title)="[^"]{8,}"/);
    assert.ok(!html.includes("<iframe"));
    assert.ok(!/(?:src|href)="https?:/.test(html), "nothing from another host");
  });
  it("no longer draws the play button, which the video replaces", async () => {
    assert.ok(!(await view({ playing: true })).includes(DEMO_COPY.play));
  });
});

describe("the transcript", () => {
  it("is a native details element, closed, whose summary says what it will do: it works with scripts off (no hidden attribute, no script-driven button)", async () => {
    const html = await view({ transcript: ["First paragraph of the narration.", "Second paragraph."] });
    assert.match(html, /<details(?![^>]*\sopen)[^>]*>\s*<summary[^>]*>[\s\S]*?Read the transcript[\s\S]*?<\/summary>/);
    assert.ok(html.includes("First paragraph of the narration.") && html.includes("Second paragraph."), "the text is inside the details, in the HTML");
    assert.ok(!/id="demo-transcript"[^>]*hidden|hidden=""/.test(html), "nothing hidden by attribute");
    assert.ok(!html.includes('aria-controls="demo-transcript"'));
  });
  it("is at least 44px high to press, and keeps the page's focus ring", async () => {
    const html = await view({ transcript: ["A paragraph."] });
    assert.match(html, /<summary[^>]*min-h-11/);
    assert.match(html, /<summary[^>]*focus-visible:ring-2/);
  });
  it("draws nothing when there is no transcript", async () => {
    assert.ok(!(await view({ transcript: [] })).includes("<details"));
  });
  it("is the film's own, in the section's HTML", async () => {
    const t = text(await section());
    for (const p of DEMO_TRANSCRIPT) assert.ok(t.includes(p), p.slice(0, 40));
  });
});

describe("the YouTube path is gone", () => {
  it("has no video.ts, and nothing under src names YouTube or the old variable", () => {
    assert.ok(!existsSync(join(process.cwd(), "src", "lib", "marketing", "video.ts")));
    const files = (dir: string): string[] => readdirSync(join(process.cwd(), dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : [join(dir, e.name)]));
    const hits = files("src").filter((f) => /\.(ts|tsx|css)$/.test(f) && /youtube|DEMO_VIDEO_ID/i.test(readFileSync(f, "utf8")));
    assert.deepEqual(hits, []);
  });
});
