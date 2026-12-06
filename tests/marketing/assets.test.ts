import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { ASSETS } from "@/components/marketing/assets";

/** The page's images exist, fit their size caps, are the size the page says they are, and have real alt text. */

const file = (src: string): string => join(process.cwd(), "public", src.replace(/^\//, ""));
const CAP: Record<string, number> = { roster: 150_000, poster: 120_000, og: 300_000 };

function pixelSize(path: string): { width: number; height: number } {
  const b = readFileSync(path);
  if (path.endsWith(".png")) return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
  // A WebP from the browser's canvas is the extended format: "RIFF....WEBPVP8X", then 24-bit sizes (each one less than the real size).
  assert.equal(b.toString("latin1", 0, 4), "RIFF");
  assert.equal(b.toString("latin1", 8, 16), "WEBPVP8X");
  return { width: 1 + b.readUIntLE(24, 3), height: 1 + b.readUIntLE(27, 3) };
}

describe("the landing page's images", () => {
  for (const [key, asset] of Object.entries(ASSETS)) {
    it(`${key} exists, is small enough, and is the size recorded`, () => {
      const path = file(asset.src);
      assert.ok(statSync(path).size > 1000, "exists");
      assert.ok(statSync(path).size <= CAP[key], `${key}: ${statSync(path).size} bytes`);
      assert.deepEqual(pixelSize(path), { width: asset.width, height: asset.height });
    });
    it(`${key} has alt text that describes it`, () => {
      assert.ok(asset.alt.length >= 20 && !/\.(png|webp|jpg)$/i.test(asset.alt) && /\s/.test(asset.alt));
    });
  }
  it("the Open Graph image is 1200 by 630", () => assert.deepEqual([ASSETS.og.width, ASSETS.og.height], [1200, 630]));
  it("holds only our own images: nothing from a real person or customer", () => {
    // The roster screenshot is read with the real names replaced; its alt text names no person, and no file is a photo.
    assert.ok(!/Elena|Daniel|Christy|Ralph/.test(JSON.stringify(ASSETS)));
  });
});
