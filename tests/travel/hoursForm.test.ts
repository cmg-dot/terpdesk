import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { InterpreterSubmitForm } from "@/components/features/InterpreterSubmitForm";

(globalThis as { React?: typeof React }).React = React;

const noop = (): void => undefined;
const props = (over: Record<string, unknown>) => ({
  mode: "hours", isFutureAppointment: false, isSubmitting: false, isOdhh: true, travelEligible: true, timeZoneLabel: "PT", odhhPortalUrl: "https://example.test",
  actualStart: "", actualEnd: "", onActualStartChange: noop, onActualEndChange: noop, breakMinutes: "0", onBreakMinutesChange: noop,
  travelStart: "", travelEnd: "", onTravelStartChange: noop, onTravelEndChange: noop, serviceCompleted: "yes", onServiceCompletedChange: noop,
  cancellationReason: "", onCancellationReasonChange: noop, mileageLegs: [], totalMileage: 0, onAddLeg: noop, onRemoveLeg: noop, onUpdateLeg: noop,
  mileageNote: "", onMileageNoteChange: noop, note: "", onNoteChange: noop, hasSignature: false, onSignatureChange: noop, onSubmit: noop, serviceTimeHours: "1 hr",
  ...over,
});
const render = (over: Record<string, unknown>): string => renderToStaticMarkup(React.createElement(InterpreterSubmitForm, props(over) as never));

describe("the hours form's travel fields", () => {
  it("show on an ODHH in-person or hybrid job", () => {
    const html = render({});
    assert.ok(html.includes("Travel start") && html.includes("Travel end"));
  });
  it("are gone on an ODHH virtual job, while the rest of the ODHH form stays", () => {
    const html = render({ travelEligible: false });
    assert.ok(!html.includes("Travel start") && !html.includes("Travel end"));
    assert.ok(html.includes("Was this service completed?"));
    assert.ok(html.includes("Add a travel leg"), "mileage legs are a different thing and stay");
  });
  it("are gone on a private job, which keeps its break field", () => {
    const html = render({ isOdhh: false, travelEligible: false });
    assert.ok(!html.includes("Travel start"));
    assert.ok(html.includes("Unpaid break"));
  });
});

describe("the cancellation form's travel fields", () => {
  it("show only when the job allows travel time", () => {
    assert.ok(render({ mode: "cancellation", isOdhh: false, travelEligible: true }).includes("Travel start"));
    const html = render({ mode: "cancellation", isOdhh: false, travelEligible: false });
    assert.ok(!html.includes("Travel start") && !html.includes("already started travelling"));
    assert.ok(html.includes("Cancellation note"), "the note is still asked");
  });
});
