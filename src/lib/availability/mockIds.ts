/** The demo's placeholder interpreter ids and the fictional addresses they stand for. Plain data, no database. */

export const MOCK_EMAIL_BY_ID: Readonly<Record<string, string>> = {
  "terp-1": "dale.fictional@example.com",
  "terp-new": "new.terp@example.com",
  "active-terp": "dale.fictional@example.com",
};

/** The placeholder ids that also stand for this database interpreter, judged from interpreter rows already read. */
export function aliasesFor(interpreterId: string, rows: readonly { id: string; email: string | null }[]): string[] {
  const aliases: string[] = [];
  for (const row of rows) {
    if (row.id !== interpreterId) continue;
    if (row.email === "dale.fictional@example.com") aliases.push("terp-1");
    if (row.email === "new.terp@example.com") aliases.push("terp-new");
  }
  return aliases;
}
