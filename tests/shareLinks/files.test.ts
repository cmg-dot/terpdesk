import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/** The security rule that allows a reusable link, and the project's file rules for everything this slice added. */

const read = (...parts: string[]): string => readFileSync(join(process.cwd(), ...parts), "utf8").replace(/\r\n/g, "\n");

describe("security.md", () => {
  it("records the share-link exception, word for word as approved, under token handling", () => {
    const spec = read("docs", "superpowers", "specs", "2026-12-01-slice-h-availability-share-links-design.md");
    const quoted = spec.split("\n").find((line) => line.includes("> **Documented exception: open-times share links"));
    assert.ok(quoted, "the spec quotes the text");
    const bullet = `- ${quoted.replace(/^\s*>\s*/, "")}`;
    const security = read("security.md");
    const tokens = security.slice(security.indexOf("## 3. Token"), security.indexOf("## 4. "));
    assert.ok(tokens.includes(bullet), "security.md section 3 holds the bullet");
  });
});

describe("the files of the share links", () => {
  const FILES = [
    "src/lib/availabilitySummary.ts", "src/db/migrations/manual/0020_availability_share_links.sql", "src/db/availabilityShareSchema.ts", "src/lib/validation/availabilityShare.ts",
    "src/lib/availabilityShare/store.ts", "src/lib/availabilityShare/publicView.ts", "src/lib/availabilityShare/page.ts", "src/app/actions/availabilityShare.ts",
    "src/app/open-times/[token]/page.tsx", "src/app/open-times/[token]/not-found.tsx", "src/components/share/OpenTimesView.tsx", "src/hooks/useShareLinks.ts",
    "src/components/calendar/interpreter/ShareLinksCard.tsx", "src/components/calendar/interpreter/ShareLinksBody.tsx", "src/components/calendar/interpreter/ShareLinkRow.tsx",
    "src/components/calendar/interpreter/cardStyles.ts",
  ];

  it("exist, are under 300 lines, and hold no any and no em-dash", () => {
    for (const file of FILES) {
      const source = read(...file.split("/"));
      assert.ok(source.split("\n").length < 300, `${file} is under 300 lines`);
      assert.ok(!/:\s*any\b|<any>|\bas any\b|any\[\]/.test(source), `${file} has no any`);
      assert.ok(!source.includes(String.fromCharCode(0x2014)), `${file} has no em-dash`);
    }
  });
  it("nothing on the shared page's side reads a label", () => {
    for (const file of ["src/lib/availabilityShare/page.ts", "src/lib/availabilityShare/publicView.ts", "src/components/share/OpenTimesView.tsx"]) {
      assert.ok(!/links\.label|\.label\b(?!\})/.test(read(...file.split("/")).replace(/day\.label/g, "")), file);
    }
  });
});
