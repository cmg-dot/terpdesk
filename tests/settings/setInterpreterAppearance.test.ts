import { before, beforeEach, describe, it, mock } from "node:test";
import assert from "node:assert/strict";

/** The interpreter appearance save: interpreter logins only, the four accents and three modes only, always the session's own row. */

type Result = { success: boolean; appearance?: unknown; theme?: string; error?: string };
let setInterpreterAppearance: (input: unknown) => Promise<Result>;
let setTheme: (input: { theme: string }) => Promise<Result>;
let role = "interpreter";
let writes: { values: Record<string, unknown>; set: Record<string, unknown> }[] = [];

before(async () => {
  mock.module("@/lib/auth/guards", {
    namedExports: {
      requireRole: async (wanted: string) => {
        if (role !== wanted) throw new Error("Forbidden");
        return { user: { id: `user-${role}`, role } };
      },
    },
  });
  mock.module("@/db", {
    namedExports: {
      db: {
        insert: () => ({
          values: (values: Record<string, unknown>) => ({
            onConflictDoUpdate: async (opts: { set: Record<string, unknown> }) => {
              writes.push({ values, set: opts.set });
            },
          }),
        }),
      },
    },
  });
  ({ setInterpreterAppearance } = (await import("@/app/actions/setInterpreterAppearance")) as unknown as { setInterpreterAppearance: typeof setInterpreterAppearance });
  ({ setTheme } = (await import("@/app/actions/setTheme")) as unknown as { setTheme: typeof setTheme });
});

beforeEach(() => {
  role = "interpreter";
  writes = [];
});

describe("setInterpreterAppearance", () => {
  it("saves accent.mode on the signed-in interpreter's own row", async () => {
    for (const accent of ["teal", "ocean", "sage", "plum"]) {
      for (const mode of ["light", "dark", "system"]) {
        writes = [];
        assert.deepEqual(await setInterpreterAppearance({ accent, mode }), { success: true, appearance: { accent, mode } });
        assert.deepEqual(writes, [{ values: { userId: "user-interpreter", theme: `${accent}.${mode}` }, set: { theme: `${accent}.${mode}`, updatedAt: writes[0].set.updatedAt } }]);
        assert.ok(writes[0].set.updatedAt instanceof Date);
      }
    }
  });

  it("refuses an unknown accent or mode, a missing one, or extra input, and writes nothing", async () => {
    const bad = [
      { accent: "slate", mode: "light" },
      { accent: "default", mode: "dark" },
      { accent: "teal", mode: "dim" },
      { accent: "ocean" },
      { mode: "dark" },
      { accent: "TEAL", mode: "light" },
      { accent: "teal", mode: "light", userId: "someone-else" },
      "teal.dark",
      null,
    ];
    for (const input of bad) assert.equal((await setInterpreterAppearance(input)).success, false, JSON.stringify(input));
    assert.equal(writes.length, 0);
  });

  it("refuses an agency login (and any other role), and writes nothing", async () => {
    for (const r of ["agency", "client"]) {
      role = r;
      const result = await setInterpreterAppearance({ accent: "plum", mode: "dark" });
      assert.equal(result.success, false, r);
      assert.match(result.error ?? "", /interpreter/i);
    }
    assert.equal(writes.length, 0);
  });
});

describe("the agency setTheme is unchanged", () => {
  it("still refuses interpreter values, saves an agency theme, and refuses an interpreter login", async () => {
    role = "agency";
    for (const theme of ["teal.dark", "ocean.system", "slate", "plum"]) assert.equal((await setTheme({ theme })).success, false, theme);
    assert.deepEqual(await setTheme({ theme: "dark" }), { success: true, theme: "dark" });
    role = "interpreter";
    assert.equal((await setTheme({ theme: "ocean" })).success, false);
    assert.equal(writes.length, 1);
  });
});
