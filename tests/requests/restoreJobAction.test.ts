import { before, beforeEach, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { install, reset, state, agency, interpreter } from "../availability/harness";

(globalThis as { React?: typeof React }).React = React;

/** The staff "Restore job" action and its card: agency staff only, the audit and alerts on every restore, and what staff are told. */

const REQ = "7d1b5fac-174e-4017-81d9-da31d16f69ac";
const calls: string[] = [];
let outcome: Record<string, unknown> = { status: "restored", reinstated: [{}], opened: [{}], jobStatus: "Partially staffed" };
let restoreJob: (requestId: string) => Promise<{ success: boolean; message?: string; error?: string }>;
let RestoreJobCard: (props: { requestId: string; onRestored: () => void }) => React.ReactElement;

before(async () => {
  await install();
  mock.module("@/lib/restoreJob", {
    namedExports: {
      restoreJobCore: async (id: string) => (calls.push(`core:${id}`), outcome),
      afterRestore: async (id: string) => void calls.push(`after:${id}`),
    },
  });
  ({ restoreJob } = await import("@/app/actions/restoreJob"));
  ({ RestoreJobCard } = await import("@/components/requests/RestoreJobCard"));
});
beforeEach(() => {
  reset();
  calls.length = 0;
});

describe("restoreJob (action)", () => {
  it("agency staff only, and nothing runs for anyone else or for a bad id", async () => {
    for (const session of [null, interpreter("11111111-1111-4111-8111-111111111111")]) {
      state.session = session;
      assert.equal((await restoreJob(REQ)).success, false);
    }
    state.session = agency();
    assert.equal((await restoreJob("x")).success, false);
    assert.deepEqual(calls, []);
  });

  it("a restore runs the aftermath (audit, activity, alerts) and says what came back", async () => {
    state.session = agency();
    outcome = { status: "restored", reinstated: [{}], opened: [{}], jobStatus: "Partially staffed" };
    const result = await restoreJob(REQ);
    assert.deepEqual(calls, [`core:${REQ}`, `after:${REQ}`]);
    assert.equal(result.success, true);
    assert.equal(result.message, "Job restored. 1 booking is back, and 1 position is open again because that interpreter is no longer free.");
  });

  it("each refusal reads plainly and runs no aftermath", async () => {
    state.session = agency();
    for (const [status, text] of [["not_cancelled", "isn't cancelled"], ["voided", "voided or returned"], ["ended", "already ended"], ["not_found", "no longer exists"]]) {
      calls.length = 0;
      outcome = { status };
      const result = await restoreJob(REQ);
      assert.equal(result.success, false);
      assert.ok(result.error?.includes(text), `${status}: ${result.error}`);
      assert.ok(!calls.some((c) => c.startsWith("after")));
    }
  });
});

describe("RestoreJobCard", () => {
  it("one clear action, with what happens spelled out", () => {
    const html = renderToStaticMarkup(React.createElement(RestoreJobCard, { requestId: REQ, onRestored: () => undefined }));
    const text = html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ");
    assert.match(html, /<button[^>]*type="button"[^>]*>(?:(?!<\/button>)[\s\S])*Restore job<\/button>/);
    assert.ok(text.includes("still free") && text.includes("open"), text);
    assert.ok(!html.includes("—"));
  });
});
