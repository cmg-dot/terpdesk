import { before, beforeEach, describe, it, mock } from "node:test";
import assert from "node:assert/strict";

/** The interpreter accent save: interpreter logins only, the four accents only, always the session's own row. */

type Save = (input: { theme: string }) => Promise<{ success: boolean; theme?: string; error?: string }>;
let setInterpreterTheme: Save;
let setTheme: Save;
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
  ({ setInterpreterTheme } = (await import("@/app/actions/setInterpreterTheme")) as unknown as { setInterpreterTheme: Save });
  ({ setTheme } = (await import("@/app/actions/setTheme")) as unknown as { setTheme: Save });
});

beforeEach(() => {
  role = "interpreter";
  writes = [];
});

describe("setInterpreterTheme", () => {
  it("saves an accent on the signed-in interpreter's own row", async () => {
    for (const theme of ["default", "slate", "sage", "plum"]) {
      writes = [];
      assert.deepEqual(await setInterpreterTheme({ theme }), { success: true, theme });
      assert.equal(writes.length, 1);
      assert.deepEqual(writes[0].values, { userId: "user-interpreter", theme });
      assert.equal(writes[0].set.theme, theme);
    }
  });

  it("refuses anything that is not one of the four accents, and writes nothing", async () => {
    for (const theme of ["dark", "ocean", "asl_professionals", "PLUM", "plum.dark", "", "x".repeat(40)]) {
      const result = await setInterpreterTheme({ theme });
      assert.equal(result.success, false, theme);
    }
    assert.equal(writes.length, 0);
  });

  it("refuses an agency login (and any other role), and writes nothing", async () => {
    for (const r of ["agency", "client"]) {
      role = r;
      const result = await setInterpreterTheme({ theme: "plum" });
      assert.equal(result.success, false, r);
      assert.match(result.error ?? "", /interpreter/i);
    }
    assert.equal(writes.length, 0);
  });
});

describe("the agency setTheme is unchanged", () => {
  it("still refuses an interpreter accent", async () => {
    role = "agency";
    for (const theme of ["slate", "sage", "plum"]) assert.equal((await setTheme({ theme })).success, false, theme);
    assert.equal(writes.length, 0);
  });

  it("still saves an agency theme, and still refuses an interpreter login", async () => {
    role = "agency";
    assert.deepEqual(await setTheme({ theme: "ocean" }), { success: true, theme: "ocean" });
    role = "interpreter";
    assert.equal((await setTheme({ theme: "ocean" })).success, false);
    assert.equal(writes.length, 1);
  });
});
