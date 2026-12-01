import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import config from "../tailwind.config";

/**
 * Tailwind only writes the classes it finds in the files it is told to read. A folder left out loses every class used nowhere else,
 * silently: the weekly hours rows showed no day names on wide screens because src/connected was not listed.
 */

const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]));
const scanned = (config.content as string[]).map((glob) => glob.replace(/^\.\//, "").split("**")[0]);

describe("Tailwind's content paths", () => {
  it("cover every file that sets a className", () => {
    const missed = walk(join(process.cwd(), "src"))
      .filter((file) => /\.(tsx|jsx|ts|js|mdx)$/.test(file) && /className=/.test(readFileSync(file, "utf8")))
      .map((file) => relative(process.cwd(), file).replace(/\\/g, "/"))
      .filter((file) => !scanned.some((prefix) => file.startsWith(prefix)));
    assert.deepEqual(missed, []);
  });
});
