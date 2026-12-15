# Interpreter appearance, phase 2: Light / Dark / System

Owner-approved 2026-12-16, on branch `feat/interpreter-dark-mode` (merge to main only after the owner reviews the screenshots).

## Intent
Interpreters choose Light, Dark or System (match the device) next to the four accents from phase 1, with no flash on load, no broken
contrast on any interpreter screen, and nothing changed for agency staff.

## Decisions
- **Stored value:** `user_preferences.theme` = `"accent.mode"` (accents `teal`, `ocean`, `sage`, `plum`; modes `light`, `dark`,
  `system`). Phase-1 values keep their accent in light mode (`default` > teal, `slate` > ocean, `sage`, `plum`); anything else is
  `teal.light`. No migration (varchar 32). Parser: `lib/interpreterAppearance.ts`; save: `actions/setInterpreterAppearance.ts`
  (interpreter role, strict accent + mode enums, session's own row).
- **Attributes, not data-theme:** the accent id `ocean` is also the agency "Ocean Blue" theme, so an interpreter's `<html>` keeps
  `data-theme="default"` and carries `data-accent` + `data-mode`. Agency themes (`themes.css`) are back to their pre-phase-1 content.
- **No flash:** `lib/schemeScript.ts` is inlined in `<head>` and sets `data-scheme` from `data-mode` before the first paint (System asks
  `prefers-color-scheme` and follows changes; a MutationObserver follows `data-mode`). React never renders `data-scheme`, so a re-render
  after a save cannot remove it; `<html suppressHydrationWarning>`. Without JavaScript the page is light.
- **Tokens:** `app/interpreter-scheme.css`: light accent blocks, the dark scheme (neutrals + Teal's dark brand), each accent's dark brand.
  In the dark scheme `--forest` is the fill (white text 4.5:1, 3:1 against cards) and `--accent-text` its light tint for text.
- **Sweep:** generated, not hand-edited. `lib/darkScheme` + `scripts/gen-interpreter-dark.mts` read every colour class in `src/`
  and write `app/interpreter-dark.generated.css`, keyed to `:root[data-scheme="dark"]`: pale surfaces to a dark ladder or a soft tint of
  their hue, text lifted until 4.5:1 on the lightest dark surface and on its own hue's chip, light borders to dark hairlines; variant
  classes re-stated so a remapped base cannot hide them. A test fails while the file is out of date.
- **Paper:** `.keep-light` islands are skipped by every rule and get the light tokens back: the invoice paper preview, the signature
  pad, saved signature images, the landing page and the sample agency site.
- **Sidebar:** the interpreter rail uses `--sidebar` (identical to `--forest` in light).
- **Picker:** Mode (Light | Dark | System) above the accent swatches; its saved value is read on the server page, because the idle
  keep-alive returns a session without a database read and the browser's copy can lag.

## Non-goals
Agency Dark Mode changes; notification settings; a no-JavaScript dark mode.
