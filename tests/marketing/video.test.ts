import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parseVideoId, videoEmbedUrl } from "@/lib/marketing/video";

/** The demo video id comes from an environment variable and becomes part of an iframe address: only a plain YouTube id may. */

describe("parseVideoId", () => {
  it("accepts an 11 character id and trims it", () => {
    for (const [raw, id] of [["dQw4w9WgXcQ", "dQw4w9WgXcQ"], ["abc_DEF-123", "abc_DEF-123"], ["  dQw4w9WgXcQ  ", "dQw4w9WgXcQ"]] as const) assert.equal(parseVideoId(raw), id, raw);
  });
  it("refuses everything else", () => {
    for (const bad of ["", "   ", undefined, "abc", "dQw4w9WgXc", "dQw4w9WgXcQQ", "dQw4w9WgXc!", "javascript:alert(1)", "dQw4w9WgXcQ&x=1", "../../x", "dQw4w9Wg/cQ", "https://youtu.be/dQw4w9WgXcQ"]) assert.equal(parseVideoId(bad as string | undefined), null, String(bad));
  });
});

describe("videoEmbedUrl", () => {
  it("is the privacy-enhanced embed with captions on and nothing else", () => {
    assert.equal(videoEmbedUrl("dQw4w9WgXcQ"), "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1&rel=0&cc_load_policy=1&playsinline=1");
  });
  it("is always on the youtube-nocookie host", () => {
    for (const id of ["abc_DEF-123", "AAAAAAAAAAA"]) assert.equal(new URL(videoEmbedUrl(id)).host, "www.youtube-nocookie.com");
  });
});
