import { before, beforeEach, describe, it, mock } from "node:test";
import assert from "node:assert/strict";

/** The appearance saves, per role: the right login only, that role's accents and the three modes only, always the session's own row. */

type Result = { success: boolean; appearance?: unknown; error?: string };
type Save = (input: unknown) => Promise<Result>;
let setInterpreterAppearance: Save;
let setAgencyAppearance: Save;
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
  ({ setInterpreterAppearance } = (await import("@/app/actions/setInterpreterAppearance")) as unknown as { setInterpreterAppearance: Save });
  ({ setAgencyAppearance } = (await import("@/app/actions/setAgencyAppearance")) as unknown as { setAgencyAppearance: Save });
});

beforeEach(() => {
  writes = [];
});

const saves = async (save: Save, who: string, accent: string, mode: string) => {
  writes = [];
  role = who;
  assert.deepEqual(await save({ accent, mode }), { success: true, appearance: { accent, mode } });
  assert.equal(writes.length, 1);
  assert.deepEqual(writes[0].values, { userId: `user-${who}`, theme: `${accent}.${mode}` });
  assert.equal(writes[0].set.theme, `${accent}.${mode}`);
  assert.ok(writes[0].set.updatedAt instanceof Date);
};

describe("setInterpreterAppearance", () => {
  it("saves accent.mode on the signed-in interpreter's own row", async () => {
    for (const accent of ["teal", "ocean", "sage", "plum"]) for (const mode of ["light", "dark", "system"]) await saves(setInterpreterAppearance, "interpreter", accent, mode);
  });

  it("refuses ASL Professionals, any other unknown accent or mode, missing or extra input, and writes nothing", async () => {
    role = "interpreter";
    const bad = [{ accent: "asl", mode: "dark" }, { accent: "default", mode: "dark" }, { accent: "slate", mode: "light" }, { accent: "teal", mode: "dim" }, { accent: "ocean" }, { accent: "teal", mode: "light", userId: "x" }, "teal.dark", null];
    for (const input of bad) assert.equal((await setInterpreterAppearance(input)).success, false, JSON.stringify(input));
    assert.equal(writes.length, 0);
  });

  it("refuses an agency login (and any other role)", async () => {
    for (const r of ["agency", "client"]) {
      role = r;
      const result = await setInterpreterAppearance({ accent: "plum", mode: "dark" });
      assert.equal(result.success, false, r);
      assert.match(result.error ?? "", /interpreter/i);
    }
    assert.equal(writes.length, 0);
  });
});

describe("setAgencyAppearance", () => {
  it("saves accent.mode on the signed-in agency login's own row, ASL Professionals included", async () => {
    for (const accent of ["asl", "default", "ocean", "sage"]) for (const mode of ["light", "dark", "system"]) await saves(setAgencyAppearance, "agency", accent, mode);
  });

  it("refuses an interpreter accent, a legacy theme id, an unknown mode, or extra input, and writes nothing", async () => {
    role = "agency";
    const bad = [{ accent: "teal", mode: "light" }, { accent: "plum", mode: "dark" }, { accent: "asl_professionals", mode: "light" }, { accent: "dark", mode: "dark" }, { accent: "asl", mode: "night" }, { accent: "asl", mode: "dark", userId: "x" }, "asl.dark", undefined];
    for (const input of bad) assert.equal((await setAgencyAppearance(input)).success, false, JSON.stringify(input));
    assert.equal(writes.length, 0);
  });

  it("refuses an interpreter login (and any other role)", async () => {
    for (const r of ["interpreter", "client"]) {
      role = r;
      const result = await setAgencyAppearance({ accent: "asl", mode: "dark" });
      assert.equal(result.success, false, r);
      assert.match(result.error ?? "", /agency/i);
    }
    assert.equal(writes.length, 0);
  });
});
