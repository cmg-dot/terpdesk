import "dotenv/config";
import { readUnrosteredOpenSignups } from "@/lib/signup/unrostered";

/**
 * Lists, for a person to review, the interpreter accounts made by the old open sign-up that are on no agency roster
 * (src/lib/signup/unrostered.ts). It only reads. It prints the database's name, then ids and dates, never a name or an address.
 *
 *   npm run report:unrostered
 */
async function main(): Promise<void> {
  const databaseName = new URL((process.env.DATABASE_URL ?? "").trim().replace(/^["']|["']$/g, "")).pathname.replace(/^\//, "");
  console.log(`Database: ${databaseName} (read only)`);
  const accounts = await readUnrosteredOpenSignups();
  console.log(`${accounts.length} account${accounts.length === 1 ? "" : "s"} from the old sign-up on no approved roster.`);
  for (const a of accounts) console.log(`${a.createdAt.slice(0, 10)}  userId=${a.userId}  interpreterId=${a.interpreterId}`);
}

main().then(
  () => process.exit(0),
  (err: unknown) => {
    console.error(`Report failed: ${err instanceof Error ? err.name : "error"}`);
    process.exit(1);
  },
);
