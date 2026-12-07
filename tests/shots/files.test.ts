import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { FORBIDDEN_ROUTES, MAX_SHOT_BYTES, SHOTS } from "@/components/marketing/shotsManifest";
import { checkCapture } from "@/lib/marketing/captureChecks";
import { SHOTS_EMAIL_DOMAIN } from "../../scripts/demo/personas";

/** The saved screenshots: all 11 exist, are the size shots.json says, are small, and their recorded text still passes the capture checks. */

const DIR = join(process.cwd(), "public", "marketing", "shots");
const json = JSON.parse(readFileSync(join(DIR, "shots.json"), "utf8")) as { capturedAt: string; shots: { id: string; file: string; width: number; height: number; bytes: number; text: string }[] };

describe("the saved screenshots", () => {
  it("are exactly the manifest's ids, in order", () => assert.deepEqual(json.shots.map((s) => s.id), SHOTS.map((s) => s.id)));
  it("each exist, are within the size cap and match shots.json's bytes and pixel size", async () => {
    for (const s of json.shots) {
      const path = join(DIR, s.file);
      assert.equal(statSync(path).size, s.bytes, s.id);
      assert.ok(s.bytes <= MAX_SHOT_BYTES, `${s.id}: ${s.bytes} bytes`);
      const meta = await sharp(path).metadata();
      assert.deepEqual([meta.format, meta.width, meta.height], ["webp", s.width, s.height], s.id);
    }
  });
  it("are as wide as the manifest says and are shaped like their device", () => {
    for (const s of json.shots) {
      const spec = SHOTS.find((x) => x.id === s.id)!;
      assert.equal(s.width, spec.outWidth, s.id);
      const ratio = spec.viewport.height / spec.viewport.width;
      assert.ok(Math.abs(s.height / s.width - ratio) < 0.01, `${s.id}: ${(s.height / s.width).toFixed(3)} vs ${ratio.toFixed(3)}`);
    }
  });
  it("hold, together, at most 1.1 MB", () => assert.ok(json.shots.reduce((n, s) => n + s.bytes, 0) <= 1_100_000));
  it("have recorded text that still passes every capture check", () => {
    for (const s of json.shots) assert.deepEqual(checkCapture(s.text, SHOTS_EMAIL_DOMAIN), [], s.id);
  });
  it("never came from a forbidden route", () => {
    for (const s of SHOTS) for (const f of FORBIDDEN_ROUTES) assert.ok(!(s.route.split("?")[0] === f), s.id);
  });
  it("say when they were captured", () => assert.ok(!Number.isNaN(Date.parse(json.capturedAt))));
});
