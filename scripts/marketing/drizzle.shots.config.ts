import { defineConfig } from "drizzle-kit";
import { schemaFilesOnDisk } from "./schemaFiles";

/**
 * drizzle-kit settings for the local screenshot database only (used by shotsDb.ts, with SHOTS_DATABASE_URL, a loopback address, no TLS).
 * The schema is every file under src/db that defines tables; the app's own drizzle.config.ts is for production and is not touched.
 */
export default defineConfig({
  schema: schemaFilesOnDisk().map((f) => `./src/db/${f}.ts`),
  dialect: "postgresql",
  dbCredentials: { url: process.env.SHOTS_DATABASE_URL ?? "", ssl: false },
});
