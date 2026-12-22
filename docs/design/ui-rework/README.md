# UI rework: mockups

Mockup first: no app code changes until the design is settled. Round 2 (2026-12-21): the user chose variant A with a green accent; variant B is dropped.

| File | What |
|---|---|
| `style-spec.md` | tokens for both themes, mapped onto `src/styles.css`; area and calendar colours; logo; theme switch; type, spacing, focus, motion; component rules |
| `variant-a.html` | Home and Calendar in the chosen design |
| `logo-options.html` | three logo marks (center, origin, root) at 16, 32 and 128px, in the sidebar and as app tiles, light and dark |
| `home-references.md` | U3: ten references for a calm "today" screen and the patterns taken from them |
| `home-v2.html` | U3: a less crowded Home in the same style (bar on top: Collapsed / Expanded, Clean / What moved, theme; `#open`, `#notes`, `#dark`, `#light`) |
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

## Home v2 (U3): what moves where

Proposal, not decided. One primary column (max ~720 px) instead of a full-width stack; nothing is removed, only moved or collapsed. Read top to bottom: what matters now, what waits for a click, the rest of the day, then reference material.

| Today on Home | In v2 |
|---|---|
| Greeting, date, "Something was missed", ⋯, Open calendar | Greeting and date; "n blocks to log", ⋯, Open calendar. "Something was missed" moves into the assistant panel's footer and the ⋯ menu |
| Setup check banner (top) | Quiet footer line with Review / Add it / Hide, plus a warn dot on Settings in the sidebar. A blocking problem (vault missing, calendar access lost) stays a banner on top |
| Cleanup reminder | Footer line with Preview |
| Stats line (planned, first event, training, due this week) | In the heading of "Later today" as grey meta |
| Now / Next card | Compact two-cell strip on top, timer button at the end |
| Brief priorities card | "Focus today": top 3 ranked rows, "Show n more"; rating thumbs in the heading |
| Daily assistant panel (slot list, full wrap-up, last run, tool calls, drafts, bundles) | First row of "Waiting for you": one status line (summary, three slot dots, badge "n to review" = wrap-up + drafts + bundles). Expanded: one row each for the wrap-up (preview line, full text behind Show, Save wrap-up), each reply draft (Review reply → Send / Save as draft / Edit / Discard), each calendar bundle (Review changes → the exact bundle, Apply n changes / Reject all). Run details (slot times and states, last run summary, allowed/refused) behind a second disclosure, tool calls behind a third; Run mail triage now in its footer |
| Feed "To triage": proposals, results, overdue and due today | Same list under "Waiting for you": proposals as one row with Accept (Dismiss on hover); results as one line (source dot, title, preview, time), body with math and Done / Open / Dismiss / rating on expand; due tasks first 2 rows + "Show n more" |
| Brief cards from `home-layout.md` (Email, Temporary inbox, `source:` cards) | "From the brief": one collapsed row each, in layout order, with a count in the row ("4 points · 2 need a reply"); Add buttons for inbox suggestions inside |
| Edit the Home layout (⋯) | Still in ⋯, plus a footer link |

**Home layout file stays valid.** `parseHome` and the line format don't change. Mapping: `now` → the Now/Next strip; `triage` → "Waiting for you" (always shown, the assistant row always first in it); `brief: Priorities` → "Focus today" (a brief section whose heading contains "priorit" gets the ranked style); other `brief:` and `source:` lines → collapsed rows in "From the brief", in file order. The `wide` flag and the two-column pairing in `Brief.tsx` go away: everything is one column. "Later today" is a fixed part after `triage` (or a new optional `schedule` line, if the user wants to place it; open question).

**Builder notes.** Rows use `<details>`/`<summary>` or a button with `aria-expanded`; two disclosure levels at most (run details → tool calls is the one exception, both in the assistant). Secondary row actions show on hover and on keyboard focus (`:focus-within`), always on touch. Remember open/closed per section for the day in renderer state, not in the vault. The badge count on the assistant row and the count on the Home nav item use the same sum (items waiting for a click). Empty states: an empty "Waiting for you" collapses to one grey line "Nothing waits for you"; an empty brief section disappears. New classes only (`nowbar`, `list`, `row`, `badge`, `glabel`, `foot`); no new tokens.

Assumptions not yet checked with use: three priorities are enough before "Show more"; one-line result previews are enough to decide whether to open them; the setup check in the footer is still seen.
