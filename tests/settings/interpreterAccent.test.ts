import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { INTERPRETER_ACCENT_IDS, INTERPRETER_ACCENT_OPTIONS, THEME_IDS, themeForRole, toInterpreterAccent } from "@/lib/theme";

/** Interpreter accents (Settings > Appearance on /interpreter-settings): parsed, defaulted, and kept apart from the agency themes. */

describe("toInterpreterAccent", () => {
  it("keeps the four accents", () => {
    assert.deepEqual([...INTERPRETER_ACCENT_IDS], ["default", "slate", "sage", "plum"]);
    for (const id of INTERPRETER_ACCENT_IDS) assert.equal(toInterpreterAccent(id), id);
  });

  it("anything else reads as the default (Forest Teal)", () => {
    for (const bad of [undefined, null, "", "dark", "ocean", "asl_professionals", "PLUM", " plum", "plum.dark", 7, {}]) assert.equal(toInterpreterAccent(bad), "default", String(bad));
  });

  it("each accent has a label and a swatch, Forest Teal first", () => {
    assert.deepEqual(INTERPRETER_ACCENT_OPTIONS.map((o) => o.id), [...INTERPRETER_ACCENT_IDS]);
    assert.deepEqual(INTERPRETER_ACCENT_OPTIONS.map((o) => o.label), ["Forest Teal", "Ocean Slate", "Warm Sage", "Plum"]);
    assert.deepEqual(INTERPRETER_ACCENT_OPTIONS.map((o) => o.swatch), ["#0B3B32", "#1F3A5F", "#3D5A45", "#5B3256"]);
  });
});

describe("themeForRole keeps agency themes and interpreter accents apart", () => {
  it("the agency themes are unchanged", () => assert.deepEqual([...THEME_IDS], ["asl_professionals", "default", "ocean", "dark"]));

  it("an interpreter gets their saved accent", () => {
    for (const id of INTERPRETER_ACCENT_IDS) assert.equal(themeForRole("interpreter", id), id);
    assert.equal(themeForRole("interpreter", undefined), "default");
  });

  it("an interpreter never gets an agency theme", () => {
    for (const id of ["asl_professionals", "ocean", "dark"]) assert.equal(themeForRole("interpreter", id), "default", id);
  });

  it("an agency login keeps its theme and never gets an interpreter accent", () => {
    for (const id of THEME_IDS) assert.equal(themeForRole("agency", id), id);
    for (const id of ["slate", "sage", "plum"]) assert.equal(themeForRole("agency", id), "default", id);
    assert.equal(themeForRole("agency", undefined), "default");
  });

  it("any other role, or none, is the default", () => {
    assert.equal(themeForRole("client", "plum"), "default");
    assert.equal(themeForRole(undefined, "dark"), "default");
  });
});
