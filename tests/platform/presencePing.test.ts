import { before, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import type { JWT } from "next-auth/jwt";

/** The session's "still here" ping notes presence for an active login only (the throttle itself is in presence.test.ts). */

const MIN = 60_000;
const noted: { id: unknown; at: number }[] = [];
describe("the sign-in token and the 'still here' ping", () => {
  let jwt: NonNullable<NonNullable<typeof import("@/lib/auth/options")["authOptions"]["callbacks"]>["jwt"]>;
  before(async () => {
    mock.module("@/lib/auth/presence", {
      namedExports: {
        PRESENCE_WRITE_MS: 5 * MIN,
        notePresence: async (token: { id?: unknown; presenceAt?: number }, now = Date.now()) => {
          noted.push({ id: token.id, at: now });
          token.presenceAt = now;
        },
      },
    });
    jwt = (await import("@/lib/auth/options")).authOptions.callbacks!.jwt!;
  });
  const token = (idleMs: number): JWT => ({ id: "u1", role: "agency", interpreterId: null, lastActivityAt: Date.now() - idleMs, displayName: "X", theme: "default" });

  it("an active login's ping notes presence; an idle-expired one does not", async () => {
    noted.length = 0;
    await jwt({ token: token(2 * MIN), trigger: "update", session: { touch: true }, user: undefined as never, account: null });
    assert.deepEqual(noted.map((n) => n.id), ["u1"]);
    noted.length = 0;
    await jwt({ token: token(45 * MIN), trigger: "update", session: { touch: true }, user: undefined as never, account: null });
    assert.equal(noted.length, 0);
  });
});
