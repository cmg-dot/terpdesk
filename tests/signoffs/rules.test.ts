import { before, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";

/** The pieces of a personal-job sign-off that need no database: the picture check, sizes, the form, and which hours a sign-off locks. */

let png640x180: Buffer;
let png90x300: Buffer;
const dataUrl = (b: Buffer): string => `data:image/png;base64,${b.toString("base64")}`;
const blank = (width: number, height: number) => sharp({ create: { width, height, channels: 4, background: { r: 255, g: 255, b: 255, alpha: 1 } } }).png().toBuffer();
let uploaded = 0;

before(async () => {
  png640x180 = await blank(640, 180);
  png90x300 = await blank(90, 300);
  mock.module("@/lib/s3", { namedExports: { uploadObject: async () => { uploaded += 1; } } });
});

describe("Phase 14's on-site check, pinned before it moves into a shared module", () => {
  it("accepts a real PNG and stores it", async () => {
    const { saveOnsiteSignoff } = await import("@/lib/onsiteSignoff");
    const saved = await saveOnsiteSignoff("r-1", { printedName: "Pat Lee", signatureDataUrl: dataUrl(png640x180) });
    assert.equal(saved.printedName, "Pat Lee");
    assert.match(saved.storageKey, /^onsite-signatures\/r-1\/[0-9a-f-]{36}\.png$/);
    assert.equal(uploaded, 1);
  });
  it("refuses a picture that is not a PNG, with the same words as before", async () => {
    const { saveOnsiteSignoff } = await import("@/lib/onsiteSignoff");
    const fake = `data:image/png;base64,${Buffer.from("not a png at all, just some text that is long enough to pass the length check here").toString("base64")}`;
    await assert.rejects(() => saveOnsiteSignoff("r-1", { printedName: "Pat Lee", signatureDataUrl: fake }), /The on-site contact's signature is not a valid image\./);
  });
});

describe("decodeSignaturePng", () => {
  it("gives the bytes of a real PNG data URL and nothing for anything else", async () => {
    const { decodeSignaturePng } = await import("@/lib/signatureImage");
    assert.ok(decodeSignaturePng(dataUrl(png640x180))?.equals(png640x180));
    const jpeg = await sharp(png640x180).jpeg().toBuffer();
    for (const bad of [`data:image/jpeg;base64,${jpeg.toString("base64")}`, `data:image/png;base64,${jpeg.toString("base64")}`, `data:image/png;base64,${png640x180.subarray(0, 40).toString("base64")}`, `data:image/png;base64,${Buffer.concat([png640x180, Buffer.alloc(300_001)]).toString("base64")}`, 42, null, undefined]) {
      assert.equal(decodeSignaturePng(bad), null, String(bad).slice(0, 30));
    }
  });
});

describe("pngSize and fitWithin", () => {
  it("reads the size from the PNG header", async () => {
    const { pngSize } = await import("@/lib/signatureImage");
    assert.deepEqual(pngSize(png640x180), { width: 640, height: 180 });
    assert.equal(pngSize(Buffer.from("nope")), null);
  });
  it("fits a picture in a box keeping its shape, never past the box", async () => {
    const { fitWithin } = await import("@/lib/signatureImage");
    const wide = fitWithin({ width: 640, height: 180 }, { width: 230, height: 70 });
    assert.equal(wide.width, 230);
    assert.ok(Math.abs(wide.height - 64.6875) < 1e-9);
    const tall = fitWithin({ width: 90, height: 300 }, { width: 230, height: 70 });
    assert.equal(tall.height, 70);
    assert.ok(Math.abs(tall.width - 21) < 1e-9);
    assert.deepEqual(fitWithin({ width: 100, height: 30 }, { width: 230, height: 70 }), { width: 100, height: 30 });
  });
});

describe("parseSignoff", () => {
  const good = () => ({ jobId: "5c1d7f0e-8a2b-4c3d-9e4f-1a2b3c4d5e6f", signerName: "  Pat Lee  ", staffConfirmed: true, signerSignature: dataUrl(png640x180), interpreterName: "  Morgan Vale ", interpreterSignature: dataUrl(png90x300), shownHours: { startsAt: "2026-12-09T17:00:00.000Z", endsAt: "2026-12-09T18:30:00.000Z", breakMinutes: 0, timeZone: "America/Los_Angeles", setting: "" } });
  it("trims the names and gives the pictures as bytes", async () => {
    const { parseSignoff } = await import("@/lib/validation/signoff");
    const r = parseSignoff(good());
    assert.ok(r.ok);
    assert.deepEqual([r.data.signerName, r.data.interpreterName, r.data.staffConfirmed], ["Pat Lee", "Morgan Vale", true]);
    assert.ok(r.data.signerPng.equals(png640x180) && r.data.interpreterPng.equals(png90x300));
    const unnamed = parseSignoff({ ...good(), interpreterName: undefined });
    assert.ok(unnamed.ok && unnamed.data.interpreterName === "");
  });
  it("says what is missing, field by field", async () => {
    const { parseSignoff } = await import("@/lib/validation/signoff");
    const fields = (input: Record<string, unknown>) => {
      const r = parseSignoff({ ...good(), ...input });
      return r.ok ? {} : r.fieldErrors;
    };
    assert.equal(fields({ signerName: " P " }).signerName, "Enter the signer's printed name.");
    assert.equal(fields({ signerName: "x".repeat(101) }).signerName, "Enter the signer's printed name.");
    assert.equal(fields({ staffConfirmed: false }).staffConfirmed, "Tick the box to confirm the signer is staff of the organization.");
    assert.equal(fields({ staffConfirmed: "true" }).staffConfirmed, "Tick the box to confirm the signer is staff of the organization.");
    assert.equal(fields({ signerSignature: "" }).signerSignature, "Ask the signer to sign in the box.");
    assert.equal(fields({ interpreterSignature: "data:image/png;base64,AAAA" }).interpreterSignature, "Sign in the box yourself.");
    assert.equal(fields({ interpreterName: "y".repeat(101) }).interpreterName, "That name is too long.");
    assert.ok(fields({ jobId: "nope" }).jobId);
  });
});

describe("canSign and changedHours", () => {
  it("can sign from the job's start, not before", async () => {
    const { canSign } = await import("@/lib/signoffs/rules");
    const start = Date.parse("2026-12-09T17:00:00Z");
    assert.equal(canSign({ startsAt: "2026-12-09T17:00:00.000Z" }, start - 1), false);
    assert.equal(canSign({ startsAt: "2026-12-09T17:00:00.000Z" }, start), true);
  });
  it("locks the date, times, time zone, break and setting, and nothing else", async () => {
    const { changedHours, HOURS_FIELDS } = await import("@/lib/signoffs/rules");
    assert.deepEqual([...HOURS_FIELDS], ["startsAt", "endsAt", "breakMinutes", "timeZone", "setting"]);
    const signed = { startsAt: "2026-12-09T17:00:00.000Z", endsAt: "2026-12-09T18:30:00.000Z", breakMinutes: 0, timeZone: "America/Los_Angeles", setting: "Medical" };
    assert.equal(changedHours(signed, { ...signed }), false);
    assert.equal(changedHours(signed, { ...signed, startsAt: "2026-12-09T09:00:00-08:00" }), false, "the same instant written another way");
    for (const [k, v] of [["startsAt", "2026-12-09T17:15:00Z"], ["endsAt", "2026-12-09T19:00:00Z"], ["breakMinutes", 15], ["timeZone", "America/Denver"], ["setting", "Legal"]] as const) {
      assert.equal(changedHours(signed, { ...signed, [k]: v }), true, k);
    }
  });
});
