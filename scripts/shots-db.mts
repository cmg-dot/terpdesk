import { createShotsDatabase } from "./marketing/shotsDb";

/** npm run shots:db — creates terpdesk_shots on this machine and applies the schema. Needs SHOTS_ADMIN_URL and SHOTS_DATABASE_URL (both loopback). */
const admin = process.env.SHOTS_ADMIN_URL?.trim();
const shots = process.env.SHOTS_DATABASE_URL?.trim();
if (!admin || !shots) {
  console.error("Set SHOTS_ADMIN_URL (this machine's maintenance database) and SHOTS_DATABASE_URL (terpdesk_shots) in the shell.");
  process.exit(1);
}
createShotsDatabase(admin, shots).catch((err: unknown) => {
  // Never print a connection string: it holds the database password.
  console.error(`Shots database failed: ${(err instanceof Error ? err.message : String(err)).replace(/postgres(ql)?:\/\/\S+/g, "<url>")}`);
  process.exitCode = 1;
});
