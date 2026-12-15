import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  AGENCY_ACCENTS,
  AGENCY_ACCENT_OPTIONS,
  INTERPRETER_ACCENTS,
  INTERPRETER_ACCENT_OPTIONS,
  MODES,
  MODE_OPTIONS,
  formatAppearance,
  htmlThemeAttributes,
  parseAgencyAppearance,
  parseInterpreterAppearance,
} from "@/lib/appearance";
import { themeForRole } from "@/lib/theme";

/** Appearance (accent + mode) for both roles, stored as "accent.mode" in user_preferences.theme, and how it reaches <html>. */

describe("parseInterpreterAppearance", () => {
  it("reads every accent with every mode", () => {
    assert.deepEqual([...INTERPRETER_ACCENTS], ["teal", "ocean", "sage", "plum"]);
    assert.deepEqual([...MODES], ["light", "dark", "system"]);
    for (const accent of INTERPRETER_ACCENTS) for (const mode of MODES) assert.deepEqual(parseInterpreterAppearance(`${accent}.${mode}`), { accent, mode });
  });

  it("an accent saved before modes existed keeps its accent, in light mode", () => {
    assert.deepEqual(parseInterpreterAppearance("default"), { accent: "teal", mode: "light" });
    assert.deepEqual(parseInterpreterAppearance("slate"), { accent: "ocean", mode: "light" });
    assert.deepEqual(parseInterpreterAppearance("sage"), { accent: "sage", mode: "light" });
    assert.deepEqual(parseInterpreterAppearance("plum"), { accent: "plum", mode: "light" });
  });

  it("ASL Professionals is an agency's own branding: an interpreter never gets it, in any form", () => {
    for (const v of ["asl.light", "asl.dark", "asl.system", "asl", "asl_professionals", "default.dark"]) assert.deepEqual(parseInterpreterAppearance(v), { accent: "teal", mode: "light" }, v);
  });

  it("anything else is Forest Teal in light mode", () => {
    for (const bad of [undefined, null, "", "dark", "ocean", "teal", "teal.", ".dark", "teal.dim", "slate.dark", "OCEAN.SYSTEM", " ocean.system", "ocean.system.x", 7, {}]) {
      assert.deepEqual(parseInterpreterAppearance(bad), { accent: "teal", mode: "light" }, String(bad));
    }
  });
});

describe("parseAgencyAppearance", () => {
  it("reads every agency accent with every mode, ASL Professionals included", () => {
    assert.deepEqual([...AGENCY_ACCENTS], ["asl", "default", "ocean", "sage"]);
    for (const accent of AGENCY_ACCENTS) for (const mode of MODES) assert.deepEqual(parseAgencyAppearance(`${accent}.${mode}`), { accent, mode });
  });

  it("maps the four themes saved before modes existed, with no migration", () => {
    assert.deepEqual(parseAgencyAppearance("dark"), { accent: "default", mode: "dark" });
    assert.deepEqual(parseAgencyAppearance("ocean"), { accent: "ocean", mode: "light" });
    assert.deepEqual(parseAgencyAppearance("asl_professionals"), { accent: "asl", mode: "light" });
    assert.deepEqual(parseAgencyAppearance("default"), { accent: "default", mode: "light" });
  });

  it("an interpreter-only accent, or anything else, is the agency default in light mode", () => {
    for (const bad of [undefined, "", "teal.dark", "plum.dark", "plum", "slate", "asl.", "asl.dim", "ASL.dark", "default.dark.x", 3]) {
      assert.deepEqual(parseAgencyAppearance(bad), { accent: "default", mode: "light" }, String(bad));
    }
  });
});

describe("options and stored form", () => {
  it("formats back to the stored form, which fits the varchar(32) column, for both roles", () => {
    for (const accent of [...INTERPRETER_ACCENTS, ...AGENCY_ACCENTS]) for (const mode of MODES) {
      const value = formatAppearance({ accent, mode });
      assert.equal(value, `${accent}.${mode}`);
      assert.ok(value.length <= 32);
    }
  });

  it("the pickers' options", () => {
    assert.deepEqual(INTERPRETER_ACCENT_OPTIONS.map((o) => [o.id, o.label, o.swatch]), [
      ["teal", "Forest Teal", "#0B3B32"],
      ["ocean", "Ocean Slate", "#1F3A5F"],
      ["sage", "Warm Sage", "#3D5A45"],
      ["plum", "Plum", "#5B3256"],
    ]);
    assert.deepEqual(AGENCY_ACCENT_OPTIONS.map((o) => [o.id, o.label, o.swatch]), [
      ["asl", "ASL Professionals", "#4A2E4B"],
      ["default", "Forest Teal", "#0B3B32"],
      ["ocean", "Ocean Slate", "#1F3A5F"],
      ["sage", "Warm Sage", "#3D5A45"],
    ]);
    assert.deepEqual(MODE_OPTIONS.map((o) => [o.id, o.label]), [["light", "Light"], ["dark", "Dark"], ["system", "System"]]);
  });
});

describe("themeForRole", () => {
  it("an interpreter gets their appearance in stored form, never an agency accent", () => {
    assert.equal(themeForRole("interpreter", "ocean.system"), "ocean.system");
    assert.equal(themeForRole("interpreter", "plum"), "plum.light");
    assert.equal(themeForRole("interpreter", "asl.dark"), "teal.light");
    assert.equal(themeForRole("interpreter", undefined), "teal.light");
  });

  it("an agency login gets its appearance in stored form, legacy values upgraded, never an interpreter accent", () => {
    assert.equal(themeForRole("agency", "asl.system"), "asl.system");
    assert.equal(themeForRole("agency", "dark"), "default.dark");
    assert.equal(themeForRole("agency", "ocean"), "ocean.light");
    assert.equal(themeForRole("agency", "asl_professionals"), "asl.light");
    assert.equal(themeForRole("agency", "plum.dark"), "default.light");
    assert.equal(themeForRole("agency", undefined), "default.light");
  });

  it("any other role, or none, is the default", () => {
    assert.equal(themeForRole("client", "plum.dark"), "default");
    assert.equal(themeForRole(undefined, "dark"), "default");
  });
});

describe("htmlThemeAttributes", () => {
  it("interpreters: the neutral data-theme plus their accent and mode", () => {
    assert.deepEqual(htmlThemeAttributes("interpreter", "ocean.system"), { "data-theme": "default", "data-accent": "ocean", "data-mode": "system" });
    assert.deepEqual(htmlThemeAttributes("interpreter", "garbage"), { "data-theme": "default", "data-accent": "teal", "data-mode": "light" });
  });

  it("agency staff: ASL Professionals keeps its own data-theme (palette and logo swap); every other accent is the neutral data-theme", () => {
    assert.deepEqual(htmlThemeAttributes("agency", "asl.dark"), { "data-theme": "asl_professionals", "data-accent": "asl", "data-mode": "dark" });
    assert.deepEqual(htmlThemeAttributes("agency", "ocean.light"), { "data-theme": "default", "data-accent": "ocean", "data-mode": "light" });
    assert.deepEqual(htmlThemeAttributes("agency", "dark"), { "data-theme": "default", "data-accent": "default", "data-mode": "dark" });
  });

  it("signed out: data-theme only", () => assert.deepEqual(htmlThemeAttributes(undefined, "default"), { "data-theme": "default" }));

  it("never renders data-scheme itself, so React cannot remove what the head script set", () => {
    for (const mode of MODES) {
      assert.ok(!("data-scheme" in htmlThemeAttributes("interpreter", `plum.${mode}`)));
      assert.ok(!("data-scheme" in htmlThemeAttributes("agency", `asl.${mode}`)));
    }
  });
});
