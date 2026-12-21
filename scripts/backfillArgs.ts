/**
 * The two audit backfill scripts' arguments: a dry run by default; writing needs --apply AND the database's name typed back with
 * --confirm-db. Any other argument is refused, so a mistyped flag never falls back to a write. Exits the process on a refusal.
 */
export function backfillMode(argv: readonly string[]): { apply: boolean; databaseName: string } {
  const unknown = argv.filter((a) => !/^(?:--apply|--dry-run|--confirm-db=.+)$/.test(a));
  if (unknown.length > 0) {
    console.error(`Unknown argument(s): ${unknown.join(" ")}. Use --dry-run (the default) or --apply --confirm-db=<database name>.`);
    process.exit(1);
  }
  const apply = argv.includes("--apply");
  if (apply && argv.includes("--dry-run")) {
    console.error("Pass either --apply or --dry-run, not both.");
    process.exit(1);
  }
  const databaseName = new URL((process.env.DATABASE_URL ?? "").trim().replace(/^["']|["']$/g, "")).pathname.replace(/^\//, "");
  console.log(`Database: ${databaseName}`);
  const confirm = argv.find((a) => a.startsWith("--confirm-db="))?.slice("--confirm-db=".length);
  if (apply && confirm !== databaseName) {
    console.error(`Refusing to write: pass --confirm-db=${databaseName} to confirm this is the database you mean.`);
    process.exit(1);
  }
  console.log(apply ? "Mode: APPLY (fills are written, each under its row lock; nothing is emailed)" : "Mode: DRY RUN (one read-only transaction; nothing is written)");
  return { apply, databaseName };
}
