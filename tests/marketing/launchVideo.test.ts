import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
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
