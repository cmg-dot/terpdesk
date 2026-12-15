# Demo sign-in: Blueprint sandbox theme (short design)

**Why:** a visitor on terpdesk-demo.vercel.app should see at once that the sign-in pages open an interactive sandbox, not the real product.

**Scope:** every page that uses `LoginShell` (portal chooser, agency and interpreter sign-in, password reset, sign-out, interpreter sign-up), on the demo
deployment only (`IS_DEMO_MODE`, inlined at build). The workspace and production `myterpdesk.com` sign-in pages do not change.

**Approaches considered:** A) Blueprint sandbox (chosen by the owner): grid lines, a SANDBOX DEMO pill, a dashed DEMO arch and sample chips
around the owl; it says "model of the real thing" and keeps the brand greens. B) Warm amber playground: friendliest, but a new colour family and
a contrast check. C) Dark preview: polished, but the biggest change against the light card, and the speech bubble would need a dark variant.

**Design (as built):**
- Wide panel: blueprint grid, `SANDBOX DEMO` pill, headline "Try terpDESK / with sample data." over the portal's own pitch.
- Around the owl (the shared mascot drawing is not touched): a dashed arch labelled DEMO that ends at the panel's bottom edge, and three
  decorative chips ("3 offers waiting", "Invoice #1042", "Timesheet approved") to the owl's right, under its speech bubble.
- Phones: a compact `SANDBOX DEMO` pill above the logo and "Try terpDESK with sample data." as the tagline.
- The sign-in card, its forms and the demo login box are unchanged. The shared speech-bubble strings are unchanged (owner's call). New copy has
  no em dash.
- Production markup stays byte for byte the same, React's generated ids included: every demo piece sits after production's existing siblings or
  in the same slot as the element it replaces, and CSS (`order-first`, `-z-10`) sets where it shows.

**Verified:** unit tests for both builds (`tests/auth/`), and headless Chrome at 1280, 1024 and 390 px: no horizontal overflow, every decoration
inside the panel, production screenshots pixel-identical to before.
