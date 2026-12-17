import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parseIntakeEmail, parseWarnings } from "@/lib/odhhEmailParser";
import { CDI_TEAM_WARNING, TEAM_UNCLEAR_WARNING, teamRequest } from "@/lib/odhhTeam";

/** Josie's batch 1 (2026-12-17): an ASL + CDI request opens two positions; the inferred-format warning names the format it inferred. */

describe("teamRequest: ASL with a Certified Deaf Interpreter", () => {
  it("each way the form asks for a CDI opens two positions, flagged for staff to check", () => {
    for (const note of ["ASL and CDI", "Please send ASL/CDI", "ASL + CDI team", "CDI requested", "Client needs a Deaf interpreter.", "asl & cdi please"]) {
      assert.deepEqual(teamRequest(note), { count: 2, warning: CDI_TEAM_WARNING }, note);
    }
  });
  it("a stated number still wins, and a plain team keeps its own warning", () => {
    assert.deepEqual(teamRequest("3 interpreters: ASL and CDI"), { count: 3, warning: null });
    assert.deepEqual(teamRequest("The interpreter team will switch every 20 minutes"), { count: 2, warning: TEAM_UNCLEAR_WARNING });
  });
  it("no CDI, a negated CDI, or the form's own Deaf / Interpreter lines open nothing", () => {
    for (const note of ["One ASL interpreter", "No CDI needed", "CDI not required", "Hearing Identity: Deaf\nInterpreter Gender: Female", "Client is Deaf. Interpreter should arrive early."]) {
      assert.deepEqual(teamRequest(note), { count: null, warning: null }, note);
    }
  });
});

describe("parseWarnings: the inferred format", () => {
  const form = (lines: string[]) => ["Service Request #202788452", "Appointment Date: 12/18/2026", "Appointment Start Time: 10:00 AM", ...lines].join("\n");
  it("says virtual when a meeting link made it virtual", () => {
    const warnings = parseWarnings(parseIntakeEmail(form(["Location: https://zoom.us/j/123", "Address: Lacey Lacey, Washington 98503"]), "s"));
    assert.ok(warnings.includes("Format inferred as virtual"), warnings.join(" | "));
    assert.ok(!warnings.some((w) => w.includes("in_person")));
  });
  it("says in person when a street address made it in person", () => {
    const warnings = parseWarnings(parseIntakeEmail(form(["Location: Capitol Clinic", "Address: 1115 Washington St SE, Olympia, WA 98504"]), "s"));
    assert.ok(warnings.includes("Format inferred as in_person from address"), warnings.join(" | "));
  });
});
