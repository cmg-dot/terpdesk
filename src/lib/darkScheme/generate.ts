import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { buildInterpreterDarkCss, collectColorClasses, tokensOf } from "@/lib/darkScheme/build";

/** Build-time only (scripts/gen-interpreter-dark.mts and the tests): reads the repo and returns the generated stylesheet. */

const LIGHT_ACCENTS = ["ocean", "sage", "plum"] as const;

const sourceFiles = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? sourceFiles(join(dir, e.name)) : /\.(tsx?|mts)$/.test(e.name) ? [join(dir, e.name)] : []));

const read = (file: string): string => readFileSync(file, "utf8").replace(/\r\n/g, "\n");

export function generateInterpreterDarkCss(repoRoot: string): { css: string; skipped: string[] } {
  const src = join(repoRoot, "src");
  const classes = collectColorClasses(sourceFiles(src).map(read));
  const rootTokens = tokensOf(read(join(src, "app", "globals.css")), ":root");
  const scheme = read(join(src, "app", "interpreter-scheme.css"));
  const lightAccents = new Map<string, Map<string, string>>(LIGHT_ACCENTS.map((a) => [a, tokensOf(scheme, `:root[data-accent="${a}"]`)] as const));
  // ASL Professionals' light palette lives in themes.css (agency staff only), so its paper islands are reset from there.
  lightAccents.set("asl", tokensOf(read(join(src, "app", "themes.css")), ':root[data-theme="asl_professionals"]'));
  return buildInterpreterDarkCss({ classes, rootTokens, lightAccents });
}
