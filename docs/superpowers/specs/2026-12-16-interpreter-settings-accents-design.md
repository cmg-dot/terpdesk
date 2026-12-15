# Interpreter Settings redesign + accent presets (light only)

Approved by the owner on 2026-12-16 (phased: Dark and System held for a later pass).

## Intent
`/interpreter-settings` is a flat stack of identical white cards, the Interpreter Pro card is a plain box with a weak outline
link, and interpreters cannot personalise the workspace at all (agency staff already can). Give the page a clear hierarchy, make
the Pro card a real focal point, and let an interpreter pick one of four brand accents that follows them across reloads and devices.

## Goals
- Redesigned page: Account card (initials avatar, name, sign-in email, `Interpreter` pill, profile and password actions), the
  Interpreter Pro card, then labelled sections (label column left on desktop, label above on mobile): Appearance, Booking, Emails.
- Four interpreter accents: Forest Teal (default, the `:root` palette), Ocean Slate `#1F3A5F`, Warm Sage `#3D5A45`, Plum `#5B3256`.
- Saved in `user_preferences.theme` (varchar 32, no migration), carried in the sign-in token, painted by the root layout's
  `<html data-theme>` on the server: no flash on reload.
- Pro card copy comes from `lib/subscription/copy.ts` (`TRIAL_CTA`, `TRIAL_TERMS`, `ctaLabel()`, `settingsCopy()`), with three
  bullets that name only features that really are Pro.

## Non-goals (held)
- Dark and System modes for interpreters: they need a sweep of the interpreter screens' status chips and hex colours, and an
  opt-out for the invoice paper preview and the signature pad first.
- Notification toggles (interpreters have no saved preferences; the page lists what is emailed, read-only).
- Two-step verification for interpreters (MFA is agency-only).

## Anti-goals
- Any change to the agency themes, the agency theme picker, or what an agency login sees.
- An interpreter ever getting an agency theme (ASL Professionals branding, Ocean Blue, Dark), or an agency login getting an
  interpreter accent.
- A claim the data cannot back (no "Verified" pill; no Pro bullet for free features such as sign-offs or the quarterly summary).
- Em dashes in new copy.

## Approaches considered
1. **Reuse `data-theme` with new interpreter ids (`slate`, `sage`, `plum`; Teal is `default`)** - chosen. One attribute, the
   existing server-painted path, no new CSS selectors beyond three token blocks.
2. New `data-accent` / `data-scheme` attributes - needed only once Dark/System arrive; deferred to that pass.
3. Client-side storage (localStorage) - rejected: flashes on reload and does not follow the interpreter across devices.

## Design
- `lib/theme.ts`: `INTERPRETER_ACCENT_IDS = ["default", "slate", "sage", "plum"]`, `toInterpreterAccent()` (unknown reads as
  default), `INTERPRETER_ACCENT_OPTIONS` (label + swatch), `WorkspaceTheme`. `themeForRole(role, saved)` narrows the raw saved
  string by role: agency to `ThemeId`, interpreter to an accent, anyone else to default.
- `themeStore.readSavedTheme` returns the raw saved string; the token looks it up for agency and interpreter logins.
- `actions/setInterpreterTheme.ts`: `requireRole("interpreter")`, `z.enum(INTERPRETER_ACCENT_IDS)`, upsert on the session's user
  id. The agency `setTheme` is unchanged (its allowlist still rejects accents).
- `themes.css`: one block per accent overriding the brand tokens only (canvas, ink, badge stay).
- `useThemeChoice(save)` takes the save action, so the agency picker and the accent picker share paint, save, refresh, roll-back.
- Contrast floor, tested from the CSS: white on forest / forest-hover / forest-bright / pill >= 4.5:1; sidebar-muted on sidebar
  >= 4.5:1; tint-ink on tint and mint-ink on mint >= 4.5:1; forest on canvas >= 3:1 (rings and swatch outlines).

## Left to the builder
Exact spacing, the Pro card's wash and gold edge, the swatch preview, component split (each file under 250 lines).
