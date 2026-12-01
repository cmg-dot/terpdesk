import { before, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { weeklySave } from "@/lib/availability/formGuard";

(globalThis as { React?: typeof React }).React = React;

/**
 * Until the saved availability has loaded, the form holds placeholders: no hours, and a time zone of "UTC" handed down by the calendar.
 * Nothing may be written from them: a quick click used to store "UTC" and replace the saved hours.
 */

const ME = "3d553a0e-d765-42b3-a89a-9ff24274f534";
const blank = { timeZone: "UTC", rules: [], exceptions: [] };
const saved = {
  timeZone: "America/New_York",
  rules: [{ weekday: 1, startMinute: 480, endMinute: 720 }],
  exceptions: [{ id: "e1", date: "2027-01-04", available: false, startMinute: undefined, endMinute: undefined }],
};

describe("what Save hours may send", () => {
  it("nothing before this interpreter's availability has loaded", () => {
    assert.equal(weeklySave(null, ME, blank), null);
    assert.equal(weeklySave(null, ME, saved), null, "even filled in: it did not come from the database");
  });
  it("nothing when what loaded belongs to someone else", () => {
    assert.equal(weeklySave("another-interpreter", ME, saved), null);
  });
  it("after loading, the saved zone, hours and dates exactly as they are", () => {
    assert.deepEqual(weeklySave(ME, ME, saved), {
      interpreterId: ME,
      timeZone: "America/New_York",
      rules: saved.rules,
      exceptions: [{ date: "2027-01-04", available: false, startMinute: undefined, endMinute: undefined }],
    });
  });
});

describe("the form", () => {
  let html = "";
  before(async () => {
    mock.module(pathToFileURL(resolve("src/context/GlobalContext.tsx")).href, { namedExports: { useGlobalState: () => ({ currentUser: { id: ME } }) } });
    const Form = (await import("@/connected/availability")).default;
    html = renderToStaticMarkup(React.createElement(Form, { interpreterId: ME, currentTimezone: "UTC" }));
  });
  /** The opening tag of the button holding this text, or carrying this attribute. */
  const buttonOf = (mark: string): string => {
    const found = html.split("<button").slice(1).find((part) => part.split("</button>")[0].includes(mark));
    assert.ok(found, mark);
    return found.split(">")[0];
  };

  it("starts with Save hours, Save private busy time and the time zone picker off, and says it is loading", () => {
    for (const mark of [">Save hours", ">Save private busy time", 'id="availability-timezone"']) {
      assert.match(buttonOf(mark), /\sdisabled(=""|\s|$)/, mark);
    }
    assert.ok(html.includes("Loading your saved availability"));
  });

  const source = (): string => readFileSync(join(process.cwd(), "src", "connected", "availability.tsx"), "utf8").replace(/\r\n/g, "\n");
  const bodyOf = (from: string, to: string): string => source().slice(source().indexOf(from), source().indexOf(to));

  it("counts as loaded only after a read that succeeded", () => {
    const load = bodyOf("async function loadData()", "loadData();\n");
    assert.ok(load.indexOf("setLoadedFor(activeInterpreterId)") > load.indexOf("setExceptions("), "after the saved values are in the form");
    assert.ok(load.indexOf("setLoadedFor(activeInterpreterId)") < load.indexOf("catch"), "and not when the read throws");
    assert.ok(load.slice(load.indexOf("catch")).includes("setLoadFailed(true)"));
    assert.ok(source().includes("We couldn't load your availability, so saving is turned off. Reload the page to try again."));
  });
  it("every write checks first, not only the buttons", () => {
    const weekly = bodyOf("const handleSaveAvailability", "// Add weekday rule");
    assert.ok(weekly.indexOf("if (!request) return;") > 0 && weekly.indexOf("if (!request) return;") < weekly.indexOf("td_save_availability("));
    const busy = bodyOf("const handleSaveBusyBlock", "// Confirm delete busy block");
    assert.ok(busy.indexOf("if (!ready) return;") > 0 && busy.indexOf("if (!ready) return;") < busy.indexOf("td_save_busy("));
    const zone = bodyOf('id="availability-timezone"', "Card 1: Usual weekly hours");
    assert.ok(zone.indexOf("if (!ready) return;") > 0 && zone.indexOf("if (!ready) return;") < zone.indexOf("td_update_interpreter_timezone("));
  });
  it("keeps no copy of placeholders in the browser", () => {
    assert.match(bodyOf("// Sync to local storage", 'localStorage.setItem("terpdesk_availability"'), /if \(!ready\) return;/);
  });
});
