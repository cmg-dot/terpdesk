# Agency Settings redesign, agency Light / Dark / System, and Settings motion

Owner-approved 2026-12-16, on branch `feat/agency-settings-motion` (merge to main only after the owner reviews).

## Intent
Agency `/settings` gets the `/interpreter-settings` layout and the same appearance model (Mode + Accent), agency pages pass the dark
contrast checks, and both Settings pages get light, tactile motion that respects reduced motion.

## Decisions
- **Layout:** Account card (initials, Agency pill, agency name, where notifications go, Change my password) then labelled sections:
  Agency (join code), Appearance, Security (only when `MFA_ENABLED` is on), Confidentiality, Notifications. Server page.
- **Join code (owner's choice):** the hardcoded `NORTH-2026` is gone. Real codes are stored hashed and shown once, so the card shows the
  live status ("Active code ending 2026, expires Jan 14, 2027" / "No active join code") and links to `/interpreters?tab=requests`.
- **Agency appearance:** accents `asl`, `default` (Forest Teal), `ocean` (Ocean Slate), `sage` x `light|dark|system`, saved as
  "accent.mode" (`setAgencyAppearance`, agency role, strict enums). Legacy values with no migration: `dark` > `default.dark`,
  `ocean` > `ocean.light` (Ocean Blue retires into Ocean Slate), `asl_professionals` > `asl.light`, `default` > `default.light`.
  Interpreters never get `asl`; agency staff never get `plum` or `teal`.
- **Attributes:** both roles get `data-accent` + `data-mode`; ASL Professionals keeps `data-theme="asl_professionals"` (its light palette
  and the sidebar logo swap in `themes.css`), everything else is `data-theme="default"`. The old agency Ocean Blue and Dark Mode blocks
  are removed: agency dark now uses the shared `data-scheme="dark"` tokens and the generated sweep (which already covered every page).
- **ASL Professionals dark:** its own dark brand block (plum fill at 4.73:1 for white text, gold badge and active marker kept); its logo
  keeps an ivory backing in dark; the "Powered by terpDESK" label uses `--sidebar-muted` (it was 4.2:1 in light, 3:1 in dark).
- **Motion (framer-motion, already installed):** `MotionConfig reducedMotion="user"`; a shared-layout spring pill on the Mode control and
  a spring ring on the chosen swatch; staggered card entrances (opacity + 8px rise, transform only, no layout shift); height/opacity
  reveals for the two-step verification states; a cross-fading status line in a fixed-height box.

## Non-goals
Saving the Notifications checkboxes (unchanged, not saved anywhere yet); copy outside Settings (the Dashboard has an existing em dash).
