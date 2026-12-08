import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { LAUNCH_VIDEO } from "@/components/marketing/assets";

/** The launch film: our own file, versioned so it can be cached for good, playable before it has finished downloading, with sound, 43 seconds. */

const file = join(process.cwd(), "public", LAUNCH_VIDEO.src.replace(/^\//, ""));

/** The boxes of an MP4 between two offsets: 4-byte size, 4-byte type (size 1 means an 8-byte size follows; 0 means to the end). */
function boxes(buf: Buffer, from = 0, to = buf.length): { type: string; start: number; size: number }[] {
  const out: { type: string; start: number; size: number }[] = [];
  let at = from;
  while (at + 8 <= to) {
    let size = buf.readUInt32BE(at);
    const type = buf.toString("latin1", at + 4, at + 8);
    if (size === 1) size = Number(buf.readBigUInt64BE(at + 8));
    if (size === 0) size = to - at;
    if (size < 8) break;
    out.push({ type, start: at, size });
    at += size;
  }
  return out;
}

describe("the launch film file", () => {
  const buf = (): Buffer => readFileSync(file);
  it("is a versioned mp4 under public/videos, so a new cut is a new name (the file is cached as immutable)", () => {
    assert.match(LAUNCH_VIDEO.src, /^\/videos\/terpdesk-launch-v\d+\.mp4$/);
    assert.ok(statSync(file).isFile());
  });
  it("is the cut that belongs to its name: a new cut must be a new -vN file, because browsers keep the old one for a year", () => {
    const KNOWN: Record<string, string> = { "terpdesk-launch-v1.mp4": "63efef8554847a2851383ecb5627d6d09e6ed884a91f14ee4e9242e893d362da" };
    const dir = join(process.cwd(), "public", "videos");
    for (const name of readdirSync(dir)) {
      assert.match(name, /-v\d+\.mp4$/, `${name} has no version in its name`);
      assert.equal(createHash("sha256").update(readFileSync(join(dir, name))).digest("hex"), KNOWN[name], `${name} changed under the same name: save it as a new -vN file and add its hash here`);
    }
  });
  it("is between 1 MB and 12 MB", () => {
    const size = statSync(file).size;
    assert.ok(size > 1_000_000 && size <= 12_000_000, `${size} bytes`);
  });
  it("has its index before its data (moov before mdat), so it starts playing before it has fully downloaded", () => {
    const top = boxes(buf());
    assert.equal(top[0]?.type, "ftyp");
    const moov = top.findIndex((b) => b.type === "moov");
    const mdat = top.findIndex((b) => b.type === "mdat");
    assert.ok(moov >= 0 && mdat >= 0 && moov < mdat, top.map((b) => b.type).join(","));
  });
  it("has H.264 video and AAC audio: it is the version with sound", () => {
    const text = buf().toString("latin1");
    assert.ok(text.includes("avc1"), "no H.264 video");
    assert.ok(text.includes("mp4a"), "no AAC audio");
  });
  it("is as long as the page says (whole seconds)", () => {
    const b = buf();
    const moov = boxes(b).find((x) => x.type === "moov");
    assert.ok(moov);
    const mvhd = boxes(b, moov.start + 8, moov.start + moov.size).find((x) => x.type === "mvhd");
    assert.ok(mvhd);
    assert.equal(b[mvhd.start + 8], 0, "mvhd version 0 expected");
    const timescale = b.readUInt32BE(mvhd.start + 20);
    const duration = b.readUInt32BE(mvhd.start + 24);
    assert.equal(Math.floor(duration / timescale), LAUNCH_VIDEO.seconds);
  });
});

describe("how the film is served", () => {
  type Rule = { source: string; headers: { key: string; value: string }[] };
  const rules = async (): Promise<Rule[]> => ((await import("../../next.config.mjs")).default as { headers: () => Promise<Rule[]> }).headers();
  it("is cached for a year as immutable and not sniffed (the file name carries the version)", async () => {
    const rule = (await rules()).find((r) => r.source === "/videos/:path*");
    assert.ok(rule, "no rule for /videos");
    const map = Object.fromEntries(rule.headers.map((h) => [h.key, h.value]));
    assert.equal(map["Cache-Control"], "public, max-age=31536000, immutable");
    assert.equal(map["X-Content-Type-Options"], "nosniff");
  });
  it("leaves the front page and open-times rules as they were", async () => {
    const sources = (await rules()).map((r) => r.source);
    assert.ok(sources.includes("/") && sources.includes("/open-times/:token*"));
  });
  it("is public: the middleware does not match /videos", () => {
    const src = readFileSync(join(process.cwd(), "src", "middleware.ts"), "utf8");
    assert.ok(!src.includes('"/videos'));
  });
});
