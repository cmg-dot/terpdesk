import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

/** Every file under src/db that defines tables (names without the extension), sorted. The shots database is built from exactly these. */
export function schemaFilesOnDisk(root: string = process.cwd()): string[] {
  const dir = join(root, "src", "db");
  return readdirSync(dir)
    .filter((f) => f.endsWith(".ts") && readFileSync(join(dir, f), "utf8").includes("pgTable("))
    .map((f) => f.replace(/\.ts$/, ""))
    .sort();
}
