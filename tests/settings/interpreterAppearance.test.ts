import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  INTERPRETER_ACCENTS,
  INTERPRETER_ACCENT_OPTIONS,
  INTERPRETER_MODES,
  INTERPRETER_MODE_OPTIONS,
  formatInterpreterAppearance,
  htmlThemeAttributes,
  parseInterpreterAppearance,
} from "@/lib/interpreterAppearance";
import { THEME_IDS, themeForRole } from "@/lib/theme";

/** An interpreter's appearance (accent + mode), stored as "accent.mode" in user_preferences.theme, and how it reaches <html>. */

describe("parseInterpreterAppearance", () => {
  it("reads every accent with every mode", () => {
    assert.deepEqual([...INTERPRETER_ACCENTS], ["teal", "ocean", "sage", "plum"]);
    assert.deepEqual([...INTERPRETER_MODES], ["light", "dark", "system"]);
    for (const accent of INTERPRETER_ACCENTS) for (const mode of INTERPRETER_MODES) assert.deepEqual(parseInterpreterAppearance(`${accent}.${mode}`), { accent, mode });
  });

  it("an accent saved before modes existed keeps its accent, in light mode", () => {
    assert.deepEqual(parseInterpreterAppearance("default"), { accent: "teal", mode: "light" });
    assert.deepEqual(parseInterpreterAppearance("slate"), { accent: "ocean", mode: "light" });
    assert.deepEqual(parseInterpreterAppearance("sage"), { accent: "sage", mode: "light" });
    assert.deepEqual(parseInterpreterAppearance("plum"), { accent: "plum", mode: "light" });
  });

  it("anything else is Forest Teal in light mode", () => {
    for (const bad of [undefined, null, "", "dark", "ocean", "asl_professionals", "teal", "teal.", ".dark", "teal.dim", "slate.dark", "OCEAN.SYSTEM", " ocean.system", "ocean.system.x", 7, {}]) {
      assert.deepEqual(parseInterpreterAppearance(bad), { accent: "teal", mode: "light" }, String(bad));
    }
  });

  it("formats back to the stored form, which fits the varchar(32) column", () => {
    for (const accent of INTERPRETER_ACCENTS) for (const mode of INTERPRETER_MODES) {
      const value = formatInterpreterAppearance({ accent, mode });
      assert.equal(value, `${accent}.${mode}`);
      assert.ok(value.length <= 32);
      assert.deepEqual(parseInterpreterAppearance(value), { accent, mode });
    }
  });

  it("the picker's options: four accents with Forest Teal first, and Light, Dark, System", () => {
    assert.deepEqual(INTERPRETER_ACCENT_OPTIONS.map((o) => [o.id, o.label, o.swatch]), [
      ["teal", "Forest Teal", "#0B3B32"],
      ["ocean", "Ocean Slate", "#1F3A5F"],
      ["sage", "Warm Sage", "#3D5A45"],
      ["plum", "Plum", "#5B3256"],
    ]);
    assert.deepEqual(INTERPRETER_MODE_OPTIONS.map((o) => [o.id, o.label]), [["light", "Light"], ["dark", "Dark"], ["system", "System"]]);
  });
});

describe("themeForRole", () => {
  it("an interpreter gets their appearance in stored form (legacy values upgraded), never an agency theme", () => {
    assert.equal(themeForRole("interpreter", "ocean.system"), "ocean.system");
    assert.equal(themeForRole("interpreter", "plum"), "plum.light");
    assert.equal(themeForRole("interpreter", undefined), "teal.light");
    // "default" is Forest Teal saved before modes existed; the other agency ids are not interpreter values at all.
    for (const id of THEME_IDS) assert.equal(themeForRole("interpreter", id), "teal.light", id);
  });

  it("an agency login keeps its theme and never gets an interpreter appearance", () => {
    for (const id of THEME_IDS) assert.equal(themeForRole("agency", id), id);
    for (const value of ["ocean.dark", "plum", "teal.system"]) assert.equal(themeForRole("agency", value), "default", value);
  });

  it("any other role, or none, is the default", () => {
    assert.equal(themeForRole("client", "plum.dark"), "default");
    assert.equal(themeForRole(undefined, "dark"), "default");
  });
});

describe("htmlThemeAttributes", () => {
  it("agency staff: only data-theme, exactly as before", () => {
    assert.deepEqual(htmlThemeAttributes("agency", "dark"), { "data-theme": "dark" });
    assert.deepEqual(htmlThemeAttributes("agency", "asl_professionals"), { "data-theme": "asl_professionals" });
    assert.deepEqual(htmlThemeAttributes(undefined, "default"), { "data-theme": "default" });
  });

  it("interpreters: the neutral data-theme plus their accent and mode (the head script turns the mode into data-scheme)", () => {
    assert.deepEqual(htmlThemeAttributes("interpreter", "ocean.system"), { "data-theme": "default", "data-accent": "ocean", "data-mode": "system" });
    assert.deepEqual(htmlThemeAttributes("interpreter", "teal.dark"), { "data-theme": "default", "data-accent": "teal", "data-mode": "dark" });
    assert.deepEqual(htmlThemeAttributes("interpreter", "garbage"), { "data-theme": "default", "data-accent": "teal", "data-mode": "light" });
  });

  it("never renders data-scheme itself, so React cannot remove what the head script set", () => {
    for (const mode of INTERPRETER_MODES) assert.ok(!("data-scheme" in htmlThemeAttributes("interpreter", `plum.${mode}`)));
  });
});
