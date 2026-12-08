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
const view = async (props: { transcript?: string[]; playing?: boolean; ready?: boolean; failed?: boolean }): Promise<string> => {
  const { DemoVideoView } = await import("@/components/marketing/DemoVideo");
  const { MotionRoot } = await import("@/components/marketing/MotionRoot");
  return renderToStaticMarkup(React.createElement(MotionRoot, null, React.createElement(DemoVideoView, { transcript: [], playing: false, ready: false, onPlay: () => undefined, ...props })));
};
const text = (html: string): string => html.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#x27;/g, "'").replace(/\s+/g, " ");

describe("before the click", () => {
  it("shows the poster and a play button over a video that is already in the page (so the first tap is a play gesture on a real video), with the caption", async () => {
    const html = await section();
    assert.match(html, /<button[^>]*aria-label="Play the demo walkthrough"/);
    assert.ok(html.includes("demo-poster.webp"));
    assert.ok(html.includes('id="demo"'));
    assert.ok(text(html).includes(DEMO_COPY.caption) && text(html).includes(DEMO_COPY.soundNote));
    assert.ok(!html.includes("<iframe"));
    const videos = html.match(/<video[^>]*>/g) ?? [];
    assert.equal(videos.length, 1);
  });
  it("downloads none of the film before the tap: preload none, no autoplay, no controls yet, sound on, plays inline", async () => {
    const tag = (await section()).match(/<video[^>]*>/)?.[0] ?? "";
    assert.ok(tag.includes(`src="${LAUNCH_VIDEO.src}"`), tag);
    assert.match(tag, /preload="none"/);
    assert.match(tag, /\splaysinline(=""|\s|>)/i);
    assert.ok(!/\sposter=/i.test(tag), "the poster is a layer over the video, so it can stay until the first frame plays (no black flash)");
    assert.ok(!/\sautoplay/i.test(tag) && !/\scontrols/i.test(tag) && !/\smuted/i.test(tag) && !/\sloop/i.test(tag), tag);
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

describe("the poster layer and the play button (nothing may move or flash between the tap and the first frame)", () => {
  const overlay = (html: string): string => html.match(/<div[^>]*data-demo-overlay[^>]*>[\s\S]*?<\/div>(?=<noscript>|<\/div>)/)?.[0] ?? html.match(/<div[^>]*data-demo-overlay[^>]*>/)?.[0] ?? "";
  it("is a layer locked over the whole frame and centered by flex, with no transform of its own (framer-motion's hover and press scale replaces any translate, which made the circle jump)", async () => {
    const html = await view({});
    const layer = html.match(/<div[^>]*data-demo-overlay[^>]*>/)?.[0] ?? "";
    assert.match(layer, /class="[^"]*\babsolute\b[^"]*\binset-0\b[^"]*\bflex\b[^"]*\bitems-center\b[^"]*\bjustify-center\b/);
    const button = html.match(/<button[^>]*>/)?.[0] ?? "";
    assert.ok(!/translate|left-1\/2|top-1\/2|\babsolute\b/.test(button), `the button is placed by the layer, not by a transform: ${button}`);
    assert.match(button, /\bh-20\b/);
    assert.match(button, /\bw-20\b/);
  });
  it("shows the poster in that layer, above the video", async () => {
    const html = await view({});
    const layer = html.slice(html.indexOf("data-demo-overlay"));
    assert.ok(layer.includes("demo-poster.webp"));
    assert.ok(html.indexOf("<video") < html.indexOf("data-demo-overlay"), "the layer comes after the video, so it paints over it");
  });
  it("when idle: the play button is there, enabled, and the video has no controls", async () => {
    const html = await view({});
    assert.match(html, /<button[^>]*aria-label="Play the demo walkthrough"/);
    assert.ok(!/<button[^>]*\sdisabled(=""|\s|>)/.test(html));
    assert.ok(!/<video[^>]*\scontrols/.test(html));
  });
  it("after the tap, until the first frame plays: the same circle stays, busy and disabled with a spinner inside it, the poster still covers the video, and the video has its controls", async () => {
    const html = await view({ playing: true });
    const videos = html.match(/<video[^>]*>/g) ?? [];
    assert.equal(videos.length, 1);
    const tag = videos[0];
    assert.ok(tag.includes(`src="${LAUNCH_VIDEO.src}"`), tag);
    assert.match(tag, /\scontrols(=""|\s|>)/);
    assert.match(tag, /\splaysinline(=""|\s|>)/i);
    assert.match(tag, /preload="none"/);
    assert.ok(!/\smuted/i.test(tag) && !/\sloop/i.test(tag), "the film has sound and plays once");
    assert.match(tag, /(?:aria-label|title)="[^"]{8,}"/);
    const button = html.match(/<button[^>]*>/)?.[0] ?? "";
    assert.match(button, /\sdisabled(=""|\s|>)/);
    assert.match(button, /aria-busy="true"/);
    assert.ok(button.includes(`aria-label="${DEMO_COPY.starting}"`), button);
    assert.match(button, /\bh-20\b/);
    assert.match(html, /data-spinner[^>]*motion-reduce:animate-none|motion-reduce:animate-none[^>]*data-spinner/);
    assert.ok(!html.includes('aria-label="Play the demo walkthrough"'));
    assert.ok(html.slice(html.indexOf("data-demo-overlay")).includes("demo-poster.webp"));
    assert.ok(!/data-ready="true"/.test(html));
    assert.ok(!html.includes("<iframe"));
    assert.ok(!/(?:src|href)="https?:/.test(html), "nothing from another host");
  });
  it("once the first frame is playing: the layer fades away, is out of the way of the pointer, and is hidden from screen readers and the keyboard", async () => {
    const layer = (await view({ playing: true, ready: true })).match(/<div[^>]*data-demo-overlay[^>]*>/)?.[0] ?? "";
    assert.match(layer, /data-ready="true"/);
    assert.match(layer, /aria-hidden="true"/);
    assert.match(layer, /inert/);
    assert.match(layer, /opacity-0/);
    assert.match(layer, /pointer-events-none/);
    assert.match(layer, /transition-\[opacity,visibility\]/);
    assert.match(layer, /motion-reduce:transition-none/);
    assert.ok(!/data-ready/.test((await view({})).match(/<div[^>]*data-demo-overlay[^>]*>/)?.[0] ?? ""));
  });
  it("reveals the video on onPlaying, and also when the browser refuses play() or the film fails, so the layer can never cover a dead video", async () => {
    const src = readFileSync(join(process.cwd(), "src", "components", "marketing", "DemoVideo.tsx"), "utf8");
    assert.match(src, /onPlaying=\{/);
    assert.match(src, /playFilm\(videoRef\.current, \(\) => setReady\(true\)\)/);
    assert.match(src, /setFailed\(true\);\s*setReady\(true\)/);
  });
});

describe("review fixes", () => {
  it("plays the film from the tap itself: playFilm calls play() on the video that is already there, and a refused play() is swallowed", async () => {
    const { playFilm } = await import("@/components/marketing/DemoVideo");
    const calls: string[] = [];
    const refused = { play: () => { calls.push("play"); return Promise.reject(new Error("NotAllowedError")); } };
    let told = 0;
    playFilm(refused as unknown as HTMLVideoElement, () => { told += 1; });
    await new Promise((r) => setTimeout(r, 0));
    assert.deepEqual(calls, ["play"]);
    assert.equal(told, 1, "a refused play() tells the caller, so it can show the native controls");
    let toldOk = 0;
    playFilm({ play: () => Promise.resolve() } as unknown as HTMLVideoElement, () => { toldOk += 1; });
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(toldOk, 0);
    assert.doesNotThrow(() => playFilm(null));
    assert.doesNotThrow(() => playFilm({ play: () => undefined } as unknown as HTMLVideoElement), "an old browser's play() returns nothing");
    const src = readFileSync(join(process.cwd(), "src", "components", "marketing", "DemoVideo.tsx"), "utf8");
    const first = src.indexOf("playFilm(videoRef.current");
    assert.ok(first > 0 && first < src.indexOf("setPlaying(true)"), "play() must be called first, inside the tap, before any state change");
    assert.match(src, /useEffect\([^]*focus\(\)[^]*\[playing\]/, "focus moves to the video after it has its controls (a video without controls cannot take focus)");
  });
  it("when the film cannot load, says so and offers the file and the transcript; otherwise says nothing", async () => {
    const bad = await view({ playing: true, failed: true });
    assert.ok(text(bad).includes(DEMO_COPY.failed));
    assert.ok(bad.includes(`href="${LAUNCH_VIDEO.src}"`));
    assert.ok(!text(await view({ playing: true })).includes(DEMO_COPY.failed));
    const src = readFileSync(join(process.cwd(), "src", "components", "marketing", "DemoVideo.tsx"), "utf8");
    assert.match(src, /onError=/);
  });
  it("shows the keyboard focus ring on the video even though the frame clips its overflow (an inset outline)", async () => {
    const tag = (await view({ playing: true })).match(/<video[^>]*>/)?.[0] ?? "";
    assert.match(tag, /focus-visible:outline-4/);
    assert.match(tag, /focus-visible:-outline-offset-4/);
  });
  it("describes the video by the caption", async () => {
    const html = await view({ playing: true });
    assert.match(html, /<video[^>]*aria-describedby="demo-caption"/);
    assert.match(html, /<p[^>]*id="demo-caption"[^>]*>/);
  });
  it("keeps every sentence it shows or announces in content.ts, for sign-off", async () => {
    const html = await view({ playing: true });
    assert.ok(html.includes(`aria-label="${DEMO_COPY.videoLabel}"`));
    assert.ok(text(await section()).includes(DEMO_COPY.openFilm));
    const src = readFileSync(join(process.cwd(), "src", "components", "marketing", "DemoVideo.tsx"), "utf8");
    assert.ok(!src.includes("Open the film") && !src.includes("terpDESK launch video") && !src.includes("Starting the film"));
    assert.equal(DEMO_COPY.starting, "Starting the film");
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
