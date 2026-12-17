import { before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { find, installFieldHarness, render, resetHarness, settle, textOf } from "./fieldHarness";

/**
 * "Fill name and DOB" (Josie, 2026-12-18): the page hands the Client, WA # and PA # boxes a new value and they show it at once, instead of
 * the text they started with. A box's own save, echoed back by the page, keeps its "saved" message.
 */

installFieldHarness();
type Field = typeof import("@/components/requests/staffing/QuickSaveField").QuickSaveField;
let QuickSaveField: Field;
before(async () => {
  ({ QuickSaveField } = await import("@/components/requests/staffing/QuickSaveField"));
});
beforeEach(resetHarness);

const base = {
  label: "Client",
  note: "(optional)",
  placeholder: "Client's name",
  maxLength: 120,
  savedText: "Client name saved.",
  clearedText: "Client name removed.",
  dataAttribute: "data-client-name-field",
  failureText: "We could not save the client name.",
  onSaved: () => undefined,
  save: async (value: string) => ({ success: true as const, value }),
};
type Props = Parameters<Field>[0];
const view = (props: Props) => {
  const tree = render(QuickSaveField, props);
  const input = find(tree, "input")!;
  const button = find(tree, "button")!;
  return { input: input.props, saveDisabled: button.props.disabled === true, status: textOf(find(tree, "p", (p) => p.role === "status")) };
};

describe("QuickSaveField picks up a value the page sets", () => {
  it("shows the new value once the page passes it (a fill), with nothing left to save", () => {
    assert.equal(view({ ...base, value: "" }).input.value, "");
    const after = view({ ...base, value: "Riley Example" });
    assert.equal(after.input.value, "Riley Example");
    assert.equal(after.saveDisabled, true);
  });

  it("replaces an old saved value too", () => {
    view({ ...base, value: "Old Name" });
    assert.equal(view({ ...base, value: "Riley Example" }).input.value, "Riley Example");
  });

  it("a suggestion from the state's form gives way to the value the page sets", () => {
    assert.equal(view({ ...base, value: "", suggested: "123456789WA" }).input.value, "123456789WA");
    assert.equal(view({ ...base, value: "987654321WA", suggested: "123456789WA" }).input.value, "987654321WA");
  });

  it("its own save, echoed back by the page, keeps the saved message", async () => {
    const saved: string[] = [];
    const props = { ...base, value: "", onSaved: (v: string) => saved.push(v) };
    const first = view(props);
    (first.input.onChange as (e: { target: { value: string } }) => void)({ target: { value: "Pat Example" } });
    const typed = render(QuickSaveField, props);
    (find(typed, "button")!.props.onClick as () => void)();
    await settle();
    assert.deepEqual(saved, ["Pat Example"]);
    const echoed = view({ ...props, value: "Pat Example" });
    assert.equal(echoed.input.value, "Pat Example");
    assert.equal(echoed.status, "Client name saved.");
  });

  it("the same value passed again changes nothing", () => {
    view({ ...base, value: "Riley Example" });
    const again = view({ ...base, value: "Riley Example" });
    assert.equal(again.input.value, "Riley Example");
    assert.equal(again.saveDisabled, true);
  });
});
