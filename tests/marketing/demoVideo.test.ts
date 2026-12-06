import { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { DEMO_COPY } from "@/components/marketing/content";
import { videoEmbedUrl } from "@/lib/marketing/video";

(globalThis as { React?: typeof React }).React = React;

/** The demo video section: nothing from YouTube before a click, a clear "coming soon" until there is a video, and a transcript control. */

const KEY = "NEXT_PUBLIC_DEMO_VIDEO_ID";
afterEach(() => { delete process.env[KEY]; });

const section = async (demoHref: string | null = null): Promise<string> => {
  const { MotionRoot } = await import("@/components/marketing/MotionRoot");
  const { DemoSection } = await import("@/components/marketing/DemoSection");
  return renderToStaticMarkup(React.createElement(MotionRoot, null, React.createElement(DemoSection, { demoHref })));
};
const view = async (props: { videoId: string | null; transcript?: string[]; playing?: boolean }): Promise<string> => {
  const { DemoVideoView } = await import("@/components/marketing/DemoVideo");
  const { MotionRoot } = await import("@/components/marketing/MotionRoot");
  return renderToStaticMarkup(React.createElement(MotionRoot, null, React.createElement(DemoVideoView, { transcript: [], playing: false, onPlay: () => undefined, ...props })));
};

describe("with no video yet", () => {
  it("says Demo Walkthrough Coming Soon: Narrated by Christy, with no play button and no iframe", async () => {
    const html = await section();
    assert.ok(html.includes(DEMO_COPY.soonTitle) && html.includes(DEMO_COPY.soonNote));
    assert.ok(!html.includes("<iframe") && !html.includes(DEMO_COPY.play));
    assert.ok(html.includes('id="demo"'));
  });
  it("offers the live demo button when it is configured", async () => {
    assert.ok(!(await section()).includes("Explore live demo"));
    assert.ok((await section("https://demo.example.test/login")).includes("Explore live demo"));
  });
  it("treats an id that is not a plain YouTube id as no video", async () => {
    for (const bad of ["abc", "javascript:alert(1)", "dQw4w9WgXcQ&x=1", "../../x"]) {
      process.env[KEY] = bad;
      const html = await section();
      assert.ok(html.includes(DEMO_COPY.soonTitle), bad);
      assert.ok(!html.includes("<iframe") && !html.includes(DEMO_COPY.play), bad);
    }
  });
});

describe("with a valid video id", () => {
  it("shows a play button over our own poster, and nothing from YouTube is in the HTML", async () => {
    process.env[KEY] = "dQw4w9WgXcQ";
    const html = await section();
    assert.ok(html.includes(`aria-label="${DEMO_COPY.play}"`));
    assert.match(html, /<button[^>]*aria-label="Play the demo walkthrough"/);
    assert.ok(!html.includes("<iframe"));
    assert.ok(!/youtube/i.test(html), "no YouTube address before a click");
    assert.ok(html.includes("/marketing/demo-poster.webp") || html.includes("demo-poster.webp"));
    assert.ok(!html.includes(DEMO_COPY.soonTitle));
  });
  it("after a click draws exactly one iframe, on the privacy-enhanced host, and nothing else third-party", async () => {
    const html = await view({ videoId: "dQw4w9WgXcQ", playing: true });
    const frames = html.match(/<iframe[^>]*>/g) ?? [];
    assert.equal(frames.length, 1);
    assert.ok(frames[0].includes(`src="${videoEmbedUrl("dQw4w9WgXcQ").replace(/&/g, "&amp;")}"`));
    assert.match(frames[0], /title="[^"]{8,}"/);
    assert.match(frames[0], /referrerPolicy="strict-origin-when-cross-origin"|referrerpolicy="strict-origin-when-cross-origin"/i);
    assert.match(frames[0], /allow="autoplay; encrypted-media; picture-in-picture"/);
    const hosts = new Set(Array.from(html.matchAll(/(?:src|href)="(https?:\/\/[^"/]+)/g), (m) => m[1]));
    assert.deepEqual(Array.from(hosts), ["https://www.youtube-nocookie.com"]);
  });
});

describe("the transcript", () => {
  it("is absent until there is one", async () => {
    assert.ok(!(await view({ videoId: "dQw4w9WgXcQ" })).includes(DEMO_COPY.transcriptShow));
  });
  it("is a collapsed region behind a button that says what it will do", async () => {
    const html = await view({ videoId: "dQw4w9WgXcQ", transcript: ["First paragraph of the narration.", "Second paragraph."] });
    assert.match(html, /<button[^>]*aria-expanded="false"[^>]*aria-controls="demo-transcript"|<button[^>]*aria-controls="demo-transcript"[^>]*aria-expanded="false"/);
    assert.ok(html.includes(DEMO_COPY.transcriptShow));
    assert.match(html, /id="demo-transcript"[^>]*hidden=""|hidden=""[^>]*id="demo-transcript"/);
    assert.ok(html.includes("First paragraph of the narration."), "the text is in the HTML for crawlers and no-JS");
  });
});
