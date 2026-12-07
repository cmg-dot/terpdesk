import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright-core";
import type { Browser, BrowserContext, Page } from "playwright-core";
import sharp from "sharp";
import { MAX_SHOT_BYTES, SHOTS } from "@/components/marketing/shotsManifest";
import type { ShotSpec } from "@/components/marketing/shotsManifest";
import { checkCapture, gatherText } from "@/lib/marketing/captureChecks";
import type { Violation } from "@/lib/marketing/captureChecks";
import { SHOTS_ADMIN, SHOTS_EMAIL_DOMAIN, shotsInterpreters, SHOTS_SIGN_IN_KEY } from "../demo/personas";

/**
 * Visits each screen in the manifest as the right person, checks its text, and saves it as a pre-sized WebP with shots.json. A shot that
 * fails a check is not saved (and the run fails at the end); the pictures that pass are. Also writes a contact sheet for a person to look at.
 */

interface Saved { id: string; file: string; width: number; height: number; bytes: number; text: string }
export interface CaptureOptions { baseUrl: string; password: string; outDir: string; contactDir: string }

const CHROME = process.env.CHROME_PATH ?? "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";

async function signIn(browser: Browser, baseUrl: string, role: ShotSpec["role"], password: string): Promise<Awaited<ReturnType<BrowserContext["storageState"]>>> {
  const email = role === "agency" ? SHOTS_ADMIN.email : shotsInterpreters().find((p) => p.key === SHOTS_SIGN_IN_KEY)!.email;
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(`${baseUrl}/login/${role}`, { waitUntil: "networkidle" });
  await page.locator('input[type="email"]').first().fill(email);
  await page.locator('input[type="password"]').first().fill(password);
  await page.locator('button[type="submit"]').first().click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 30_000 });
  const state = await context.storageState();
  await context.close();
  return state;
}

const textOf = (page: Page) => page.evaluate(() => {
  const attrs = ["alt", "title", "aria-label", "placeholder"];
  const attributes = Array.from(document.querySelectorAll("*")).flatMap((el) => attrs.map((a) => el.getAttribute(a)).filter((v): v is string => Boolean(v)));
  const values = Array.from(document.querySelectorAll("input, textarea")).map((i) => (i as HTMLInputElement).value).filter(Boolean);
  return { bodyText: document.body.innerText, title: document.title, attributes: [...attributes, ...values] };
});

/** Only the text that is on screen in the picture: text nodes whose box meets the viewport. */
const visibleTextOf = (page: Page) => page.evaluate(() => {
  const out: string[] = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const t = node.textContent?.trim();
    if (!t) continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    const b = range.getBoundingClientRect();
    if (b.width > 0 && b.height > 0 && b.bottom > 0 && b.top < window.innerHeight && b.right > 0 && b.left < window.innerWidth) out.push(t);
  }
  return out.join("\n");
});

async function webp(png: Buffer, width: number): Promise<{ bytes: Buffer; width: number; height: number }> {
  const resized = sharp(png).resize({ width });
  let quality = 84;
  for (;;) {
    const bytes = await resized.clone().webp({ quality, effort: 6 }).toBuffer();
    if (bytes.length <= MAX_SHOT_BYTES || quality <= 40) {
      const meta = await sharp(bytes).metadata();
      return { bytes, width: meta.width ?? width, height: meta.height ?? 0 };
    }
    quality -= 6;
  }
}

export async function runCapture(opts: CaptureOptions): Promise<void> {
  mkdirSync(opts.outDir, { recursive: true });
  mkdirSync(opts.contactDir, { recursive: true });
  const browser = await chromium.launch({ executablePath: CHROME, headless: true });
  const failures: { id: string; violations: Violation[] }[] = [];
  const saved: Saved[] = [];
  const sheet: string[] = [];
  try {
    const states = {
      agency: await signIn(browser, opts.baseUrl, "agency", opts.password),
      interpreter: await signIn(browser, opts.baseUrl, "interpreter", opts.password),
    };
    for (const spec of SHOTS) {
      const context = await browser.newContext({ viewport: spec.viewport, deviceScaleFactor: 2, storageState: states[spec.role], reducedMotion: "reduce" });
      const page = await context.newPage();
      try {
        await page.goto(`${opts.baseUrl}${spec.route}`, { waitUntil: "networkidle" });
        const landed = new URL(page.url()).pathname;
        if (landed !== spec.route.split("?")[0]) throw new Error(`landed on ${landed}, not ${spec.route}`);
        // The page is server-drawn first; a click before it has hydrated does nothing.
        await page.waitForTimeout(1500);
        for (const click of spec.clicks ?? []) {
          await page.locator(click).first().click();
          await page.waitForTimeout(500);
        }
        // After the clicks: some content (the Day view's appointments) only exists once the view has been chosen.
        await page.locator(spec.waitFor).first().waitFor({ timeout: 20_000 });
        if (spec.scrollTo) {
          await page.locator(spec.scrollTo).first().evaluate((el) => el.scrollIntoView({ block: "start" }));
          await page.evaluate((back) => window.scrollBy(0, -back), spec.scrollOffset ?? 0);
        }
        await page.waitForTimeout(700);
        const text = gatherText(await textOf(page));
        const mainText = await page.evaluate(() => (document.querySelector("main") as HTMLElement | null)?.innerText ?? "");
        const violations = checkCapture(text, SHOTS_EMAIL_DOMAIN, await visibleTextOf(page), mainText);
        const png = await page.screenshot({ type: "png" });
        const out = await webp(png, spec.outWidth);
        sheet.push(`<figure><img src="data:image/webp;base64,${out.bytes.toString("base64")}" width="${spec.device === "macbook" ? 520 : 200}"><figcaption>${spec.id} ${spec.route} (${out.bytes.length} bytes)${violations.length ? `<br><b style="color:#b00">${violations.map((v) => `${v.rule}: ${v.match}`).join(", ")}</b>` : ""}</figcaption></figure>`);
        if (violations.length) {
          failures.push({ id: spec.id, violations });
          console.error(`FAIL ${spec.id}: ${violations.map((v) => `${v.rule} "${v.match}"`).join(", ")}`);
          continue;
        }
        const file = `${spec.id}.webp`;
        writeFileSync(join(opts.outDir, file), out.bytes);
        saved.push({ id: spec.id, file, width: out.width, height: out.height, bytes: out.bytes.length, text: text.replace(/\n{2,}/g, "\n").trim() });
        console.log(`saved ${spec.id} ${out.width}x${out.height} ${out.bytes.length} bytes`);
      } catch (err) {
        failures.push({ id: spec.id, violations: [{ rule: "capture-error", match: (err as Error).message }] });
        console.error(`FAIL ${spec.id}: ${(err as Error).message}`);
      } finally {
        await context.close();
      }
    }
  } finally {
    await browser.close();
  }
  writeFileSync(join(opts.contactDir, "index.html"), `<!doctype html><meta charset="utf-8"><title>Contact sheet</title><body style="font:13px sans-serif;display:flex;flex-wrap:wrap;gap:16px;padding:16px;background:#eee">${sheet.join("")}</body>`);
  const jsonPath = join(opts.outDir, "shots.json");
  let previous: Saved[] = [];
  try {
    previous = (JSON.parse(readFileSync(jsonPath, "utf8")) as { shots: Saved[] }).shots;
  } catch {
    previous = [];
  }
  const merged = [...previous.filter((p) => !saved.some((s) => s.id === p.id)), ...saved].sort((a, b) => SHOTS.findIndex((s) => s.id === a.id) - SHOTS.findIndex((s) => s.id === b.id));
  writeFileSync(jsonPath, `${JSON.stringify({ capturedAt: new Date().toISOString(), shots: merged }, null, 2)}\n`);
  if (failures.length) throw new Error(`${failures.length} shot(s) failed: ${failures.map((f) => f.id).join(", ")}`);
}
