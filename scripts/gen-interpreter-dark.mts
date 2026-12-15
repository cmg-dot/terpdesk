import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { generateInterpreterDarkCss } from "@/lib/darkScheme/generate";

/**
 * npx tsx scripts/gen-interpreter-dark.mts
 * Rewrites src/app/interpreter-dark.generated.css from the colour classes in src/ (see src/lib/darkScheme). Run it after adding a
 * colour class; tests/darkScheme/darkRemap.test.ts fails until the file matches the source.
 */
const { css, skipped } = generateInterpreterDarkCss(process.cwd());
writeFileSync(join(process.cwd(), "src", "app", "interpreter-dark.generated.css"), css);
console.log(`Wrote interpreter-dark.generated.css (${css.length} bytes).`);
if (skipped.length > 0) console.log(`Classes with a variant this file cannot express (left as they are): ${skipped.join(" ")}`);
