# UI rework: mockups

Mockup first: no app code changes until the design is settled. Round 2 (2026-12-21): the user chose variant A with a green accent; variant B is dropped.

| File | What |
|---|---|
| `style-spec.md` | tokens for both themes, mapped onto `src/styles.css`; area and calendar colours; logo; theme switch; type, spacing, focus, motion; component rules |
| `variant-a.html` | Home and Calendar in the chosen design |
| `logo-options.html` | three logo marks (center, origin, root) at 16, 32 and 128px, in the sidebar and as app tiles, light and dark |
| `logo/` | the marks as SVG (`logo-a.svg`, …), the app tiles (`logo-a-tile-light.svg`, `logo-a-tile-dark.svg`, …) and the chosen root mark's 16 px variant `logo-c-small.svg` |

Open a file in a browser. In `variant-a.html` the bar at the top switches Home / Calendar and System / Light / Dark (System follows macOS). URL shortcuts: `#cal`, `#dark`, `#light`, combinable (`variant-a.html#cal-dark`). Self-contained: no network requests, system fonts only, made-up data.

## The design in short

- Calm and neutral: grey surfaces, white cards, hairline borders; colour only where it carries meaning.
- Accent: the brand green (`#265537` light, `#367f53` dark buttons) with a green-to-teal gradient for today's date, the Now line and AI marks; primary buttons, the active nav icon and focus use the accent.
- Areas: nine hues without green or teal, assigned automatically and editable per area in Settings → Areas. Calendar events keep their calendar's own colour.
- Theme: follows macOS, with a System / Light / Dark switch in Settings → General.
- Logo: option (a) is a placeholder in the mockup until the user picks.

## What the builder needs

- **Tokens**: replace the values in `src/styles.css` `@theme` and its dark block, and add the new names (`raised`, `sidebar`, `hover`, `line-strong`, `grid`, `accent-btn`, `focus`, `gradient-accent`, status softs, `today-col`, `weekend`, `panel-side`, `math-bg`, the 9 area hues × 3). `gradient-accent` is a gradient: use it through `background`, not Tailwind `bg-<color>` classes.
- **Theme switch**: move the dark variant from the media query to `data-theme` on `<html>` (spec §1.5), add the Appearance setting and set `nativeTheme.themeSource`.
- **Area colours**: a hue per area in preferences (auto-assigned, Settings → Areas picker) and an `areaVars(hue)` helper that sets `--a`, `--a-soft`, `--a-ink`; a `calendarVars(color)` helper for events from the calendar's own colour. Replace `color + '22'` style alphas in `TimeGrid` and the all-day row.
- **Logo**: once picked, the sidebar mark goes into the sidebar component and the tile replaces the drawing in `scripts/make-icon.swift` (or the SVG is rasterised into `build/icon.icns`).
- **KaTeX**: add `katex` (npm, MIT) and import `katex/dist/katex.min.css`; its fonts ship with the package and get bundled by Vite (no CDN). Render `$…$` and `$$…$$` in the Markdown renderer used for the feed, brief and results (`src/lib/markdown.tsx` / `mdparse.ts`) and in task titles/notes, with `throwOnError: false` and `trust: false`; never change the vault line. Test: a title with `$` amounts of money (`$5 and $10`) must not turn into math (require no space after the opening `$` and before the closing one, as Pandoc does).
- **Fonts**: none to add; the system font stack stays.
- **Icons**: lucide stays, stroke 1.7 (already in `styles.css`).
- **No component library**: all of this fits the existing `ui.tsx` primitives (Button kinds, Header, Modal, Popover) plus a `Chip` and a `SegmentedControl`.
- **Out of scope here**: math in the Docs editor; other screens (Tasks, Inbox, Alerts, Docs, Review, Settings) follow the same spec.

## Open question for the user

Which logo: (a) center, (b) origin or (c) root?

Assumptions not yet checked with use: nine area hues are enough; the Now line in the accent instead of red is easy enough to find; calendar colours close to the accent green are still easy to tell apart from accent marks.
