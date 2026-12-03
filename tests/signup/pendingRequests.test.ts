import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { requestRows } from "@/lib/connectionRequests";
import type { MyConnection } from "@/app/actions/agencyConnections";

(globalThis as { React?: typeof React }).React = React;

/** The requests card: only what is still waiting or was declined, never an agency that removed the interpreter. */

const EM_DASH = String.fromCharCode(0x2014);
const link = (id: string, status: MyConnection["status"]): MyConnection => ({ id, agencyId: "agency-1", status });
const name = (): string => "ASL Professionals";
const card = async (rows: ReturnType<typeof requestRows>): Promise<string> => {
  const { PendingRequestsCard } = await import("@/components/agencies/PendingRequestsCard");
  return renderToStaticMarkup(React.createElement(PendingRequestsCard, { rows, agencyName: name }));
};

describe("requestRows", () => {
  it("labels a pending request Waiting for approval and a rejected one Declined", () => {
    assert.deepEqual(requestRows([link("a", "pending"), link("b", "rejected")]), [
      { id: "a", agencyId: "agency-1", label: "Waiting for approval" },
      { id: "b", agencyId: "agency-1", label: "Declined" },
    ]);
  });
  it("shows nothing for an agency that removed the interpreter (the old bug listed it as pending) or one that approved", () => {
    assert.deepEqual(requestRows([link("a", "revoked"), link("b", "approved")]), []);
  });
  it("puts waiting requests before declined ones and keeps the order within each", () => {
    const rows = requestRows([link("1", "rejected"), link("2", "pending"), link("3", "rejected"), link("4", "pending")]);
    assert.deepEqual(rows.map((r) => r.id), ["2", "4", "1", "3"]);
  });
  it("is empty for no connections", () => assert.deepEqual(requestRows([]), []));
});

describe("PendingRequestsCard", () => {
  it("shows the heading, the agency and its label", async () => {
    const html = await card(requestRows([link("a", "pending")]));
    assert.ok(html.includes("Pending requests"));
    assert.ok(html.includes("ASL Professionals"));
    assert.ok(html.includes("Waiting for approval"));
    assert.ok(!html.includes(EM_DASH));
  });
  it("shows Declined requests too", async () => {
    assert.ok((await card(requestRows([link("a", "rejected")]))).includes("Declined"));
  });
  it("is not drawn at all with no rows", async () => {
    assert.equal(await card([]), "");
    assert.equal(await card(requestRows([link("a", "revoked"), link("b", "approved")])), "");
  });
});
