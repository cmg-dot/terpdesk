import { describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { mapRequestRow } from "@/lib/mapRequestRow";
import { previouslyBooked, previouslyBookedText } from "@/lib/previouslyBooked";
import { toListRow } from "@/lib/requestListRow";

/**
 * "Previously booked" on a cancelled job (Josie, 2026-12-20): who was booked when the job was cancelled, on the staff job page and the
 * Requests list card. Cancelled bookings (and older accepted ones left on a cancelled job) count; a job's status never changes.
 */

const ROW = { id: "r-1", title: "Job", createdAt: new Date("2027-01-10T17:00:00Z"), status: "Cancelled", billingStatus: null, canceledAt: new Date("2027-01-08T17:00:00Z"), cancelReason: null, clientRequestedCancellation: false, isStateJob: true, travelStartTime: null, travelEndTime: null, serviceCompleted: null };
const single = { details: { startsAt: "2027-01-10T17:00:00Z", endsAt: "2027-01-10T19:00:00Z" }, slotCount: 1 };
const team = { ...single, slotCount: 2, offerPositions: { "o-asl": 1, "o-cdi": 2 } };
const offer = (id: string, interpreterName: string | null, status: string) => ({ id, interpreterId: `i-${id}`, interpreterName, status, state: status, expiresAt: "2027-01-01T00:00:00Z", updatedAt: "2027-01-01T00:00:00Z" });

describe("previouslyBooked", () => {
  it("one position: the name alone", () => {
    const list = previouslyBooked({ cancelled: true, data: single, offers: [{ status: "cancelled", interpreterName: "William Ross", positionIndex: 1 }] });
    assert.deepEqual(list, [{ name: "William Ross", position: null }]);
    assert.equal(previouslyBookedText(list), "Previously booked: William Ross");
  });

  it("ASL + CDI: each name with its position, in position order", () => {
    const list = previouslyBooked({
      cancelled: true,
      data: team,
      offers: [
        { status: "cancelled", interpreterName: "Jane Doe", positionIndex: 2 },
        { status: "cancelled", interpreterName: "William Ross", positionIndex: 1 },
      ],
    });
    assert.equal(previouslyBookedText(list), "Previously booked: William Ross (Position 1), Jane Doe (Position 2)");
  });

  it("an older accepted booking left on a cancelled job counts", () => {
    const list = previouslyBooked({ cancelled: true, data: single, offers: [{ status: "accepted", interpreterName: "William Ross", positionIndex: 1 }] });
    assert.equal(previouslyBookedText(list), "Previously booked: William Ross");
  });

  it("offers that were never a booking at cancellation are left out", () => {
    const list = previouslyBooked({
      cancelled: true,
      data: single,
      offers: ["withdrawn", "declined", "expired", "returned", "pending"].map((status) => ({ status, interpreterName: "Someone Else", positionIndex: 1 })),
    });
    assert.deepEqual(list, []);
    assert.equal(previouslyBookedText(list), "");
  });

  it("a job that is not cancelled has no previous bookings", () => {
    assert.deepEqual(previouslyBooked({ cancelled: false, data: single, offers: [{ status: "accepted", interpreterName: "William Ross", positionIndex: 1 }] }), []);
  });

  it("the same person on the same position is listed once; a missing name still shows", () => {
    const list = previouslyBooked({
      cancelled: true,
      data: team,
      offers: [
        { status: "cancelled", interpreterName: "William Ross", positionIndex: 1 },
        { status: "accepted", interpreterName: "William Ross", positionIndex: 1 },
        { status: "cancelled", interpreterName: null, positionIndex: 2 },
      ],
    });
    assert.equal(previouslyBookedText(list), "Previously booked: William Ross (Position 1), Unknown interpreter (Position 2)");
  });
});

describe("mapRequestRow and the list row", () => {
  it("carry the previous bookings of a cancelled team job", () => {
    const mapped = mapRequestRow({ ...ROW, data: team }, [offer("o-cdi", "Jane Doe", "cancelled"), offer("o-asl", "William Ross", "cancelled")]);
    assert.equal(previouslyBookedText(mapped.previouslyBooked), "Previously booked: William Ross (Position 1), Jane Doe (Position 2)");
    const row = toListRow(mapped);
    assert.deepEqual(row.previouslyBooked, [{ name: "William Ross", position: 1 }, { name: "Jane Doe", position: 2 }]);
    // The list row's offers stay the open ones only.
    assert.deepEqual(row.offers, []);
  });

  it("a list row without previous bookings carries none", () => {
    const row = toListRow(mapRequestRow({ ...ROW, status: "booked", canceledAt: null, data: single }, [offer("o-1", "William Ross", "accepted")]));
    assert.equal(row.previouslyBooked, undefined);
  });

  it("reading cancelled bookings never changes a job's status or staffing", () => {
    const jobs = [
      { row: { ...ROW, status: "Cancelled" }, data: team, offers: [offer("o-asl", "William Ross", "accepted")] },
      { row: { ...ROW, status: "Partially staffed", canceledAt: null }, data: team, offers: [offer("o-asl", "William Ross", "accepted")] },
      { row: { ...ROW, status: "Offer awaiting response", canceledAt: null }, data: single, offers: [offer("o-1", "Pat Example", "pending")] },
      { row: { ...ROW, status: "Unfilled / draft", canceledAt: null }, data: single, offers: [] },
      { row: { ...ROW, status: "booked", canceledAt: null }, data: single, offers: [offer("o-1", "William Ross", "accepted")] },
    ];
    for (const job of jobs) {
      const without = toListRow(mapRequestRow({ ...job.row, data: job.data }, job.offers));
      const withCancelled = toListRow(mapRequestRow({ ...job.row, data: job.data }, [...job.offers, offer("o-old", "Old Booking", "cancelled")]));
      const { previouslyBooked: _a, ...a } = without;
      const { previouslyBooked: _b, ...b } = withCancelled;
      assert.deepEqual(b, a, `${job.row.status}: status, staffing and offers unchanged`);
    }
  });
});

describe("RequestListCard", () => {
  it("a cancelled card names who was booked; a live card does not", async () => {
    (globalThis as { React?: typeof React }).React = React;
    const { RequestListCard } = await import("@/components/requests/RequestListCard");
    const cancelled = toListRow(mapRequestRow({ ...ROW, data: team }, [offer("o-asl", "William Ross", "cancelled"), offer("o-cdi", "Jane Doe", "cancelled")]));
    const html = renderToStaticMarkup(React.createElement(RequestListCard, { req: cancelled, currentTime: Date.parse("2027-01-01T00:00:00Z") }));
    assert.match(html, /0 of 0 staffed/);
    assert.match(html, /Previously booked: William Ross \(Position 1\), Jane Doe \(Position 2\)/);
    const live = toListRow(mapRequestRow({ ...ROW, status: "booked", canceledAt: null, data: single }, [offer("o-1", "William Ross", "accepted")]));
    const liveHtml = renderToStaticMarkup(React.createElement(RequestListCard, { req: live, currentTime: 0 }));
    assert.doesNotMatch(liveHtml, /Previously booked/);
    assert.match(liveHtml, /1 of 1 staffed \(William Ross\)/);
  });

  it("an older booking left accepted on a cancelled job is named once, as previously booked", async () => {
    const { RequestListCard } = await import("@/components/requests/RequestListCard");
    const legacy = toListRow(mapRequestRow({ ...ROW, data: team }, [offer("o-asl", "William Ross", "accepted"), offer("o-cdi", "Jane Doe", "cancelled")]));
    const html = renderToStaticMarkup(React.createElement(RequestListCard, { req: legacy, currentTime: 0 }));
    assert.match(html, />0 of 0 staffed</);
    assert.match(html, /Previously booked: William Ross \(Position 1\), Jane Doe \(Position 2\)/);
  });
});

describe("PreviouslyBookedLine (the cancelled job page)", () => {
  it("names who was booked, and renders nothing when nobody was", async () => {
    (globalThis as { React?: typeof React }).React = React;
    const { PreviouslyBookedLine } = await import("@/components/requests/PreviouslyBookedLine");
    const html = renderToStaticMarkup(React.createElement(PreviouslyBookedLine, { list: [{ name: "William Ross", position: null }] }));
    assert.match(html, /data-previously-booked/);
    assert.match(html, /Previously booked: William Ross/);
    assert.equal(renderToStaticMarkup(React.createElement(PreviouslyBookedLine, { list: [] })), "");
    assert.equal(renderToStaticMarkup(React.createElement(PreviouslyBookedLine, { list: undefined })), "");
  });
});

describe("the Requests list loader", () => {
  it("asks for the list scope, which reads cancelled bookings too", async () => {
    const scopes: string[] = [];
    mock.module("@/lib/auth/guards", { namedExports: { requireRole: async () => ({ user: { id: "staff" } }) } });
    mock.module("@/lib/requestRows", {
      namedExports: {
        loadRequestRows: async (scope: string) => {
          scopes.push(scope);
          return [];
        },
      },
    });
    const { fetchRequestList } = await import("@/app/actions/getRequestList");
    await fetchRequestList();
    assert.deepEqual(scopes, ["list"]);
  });
});
