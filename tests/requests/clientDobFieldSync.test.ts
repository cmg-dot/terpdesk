import { before, beforeEach, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import { find, installFieldHarness, render, resetHarness, settle, textOf } from "./fieldHarness";

/**
 * "Fill name and DOB" (Josie, 2026-12-18): the date of birth box shows the date the page sets at once. Its own save, echoed back by the
 * page, keeps the "saved" message. The server call is stubbed.
 */

installFieldHarness();
const calls: string[] = [];
mock.module("@/app/actions/setBillingFields", {
  namedExports: {
    setClientDob: async ({ clientDob }: { clientDob: string }) => {
      calls.push(clientDob);
      return { success: true, clientDob };
    },
  },
});

type Field = typeof import("@/components/requests/staffing/ClientDobField").ClientDobField;
let ClientDobField: Field;
before(async () => {
  ({ ClientDobField } = await import("@/components/requests/staffing/ClientDobField"));
});
beforeEach(() => {
  resetHarness();
  calls.length = 0;
});

type Props = Parameters<Field>[0];
const base: Props = { requestId: "35143c14-3c7e-4325-860e-90b857794d21", value: "", onSaved: () => undefined };
const view = (props: Props) => {
  const tree = render(ClientDobField, props);
  return {
    tree,
    input: find(tree, "input")!.props,
    hasRemove: Boolean(find(tree, "button", (p) => textOf(p.children) === "Remove")),
    status: textOf(find(tree, "p", (p) => p.role === "status")),
  };
};

describe("ClientDobField picks up a date the page sets", () => {
  it("shows the new date once the page passes it (a fill), with Remove offered", () => {
    assert.equal(view(base).input.value, "");
    const after = view({ ...base, value: "1984-05-09" });
    assert.equal(after.input.value, "05/09/1984");
    assert.equal(after.hasRemove, true);
  });

  it("replaces an old saved date too, and leaving the box then saves nothing", async () => {
    view({ ...base, value: "1990-01-02" });
    const after = view({ ...base, value: "1984-05-09" });
    assert.equal(after.input.value, "05/09/1984");
    (after.input.onBlur as () => void)();
    await settle();
    assert.deepEqual(calls, []);
  });

  it("its own save, echoed back by the page, keeps the saved message", async () => {
    const saved: string[] = [];
    const props = { ...base, onSaved: (v: string) => saved.push(v) };
    (view(props).input.onChange as (e: { target: { value: string } }) => void)({ target: { value: "05091984" } });
    (view(props).input.onBlur as () => void)();
    await settle();
    assert.deepEqual(saved, ["1984-05-09"]);
    const echoed = view({ ...props, value: "1984-05-09" });
    assert.equal(echoed.input.value, "05/09/1984");
    assert.equal(echoed.status, "Client date of birth saved.");
  });
});
