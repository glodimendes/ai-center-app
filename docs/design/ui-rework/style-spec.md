# AI Center UI rework: style spec

Status: chosen design (round 2, 2026-12-21): variant A with a green accent. Mockup: `variant-a.html` (open in a browser; `#cal`, `#dark`, `#light` in the URL jump to a screen or theme, e.g. `variant-a.html#cal-dark`). Logo options: `logo-options.html` and `logo/`.

Direction: the calm look of AI coding tools (neutral surfaces, thin borders, generous spacing, small type hierarchy, soft cards, sidebar plus content), with colour as signal: every area has its own hue, calendar events keep their calendar's colour, and one green accent with a soft green-to-teal gradient marks what is active, current or made by AI.

All values are assumptions until the user uses the design; contrast ratios below are computed for the token pairs named, not measured on screen.

## 1. Tokens

### 1.1 Mapping onto `src/styles.css`

Keep every existing `@theme` name (all Tailwind classes keep working); change their values and add the new ones. Dark values go in the dark block (see 1.5 for the theme switch).

| Existing name | New meaning | Light | Dark |
|---|---|---|---|
| `--color-bg` | window background | `#fafafa` | `#0e0f13` |
| `--color-panel` | cards, inputs, popovers base | `#ffffff` | `#15171c` |
| `--color-sunken` | wells, segmented control, code, tracks | `#f3f3f5` | `#121318` |
| `--color-line` | hairline borders | `#e6e6ea` | `#24262d` |
| `--color-ink` | primary text | `#17181c` | `#ececf1` |
| `--color-muted` | secondary text (AA on panel and bg) | `#5f636d` | `#a0a4af` |
| `--color-faint` | tertiary text: hour labels, timestamps, counts (≥3:1, never for sentences) | `#878b96` | `#747985` |
| `--color-accent` | accent as text, icon, outline | `#24633d` (7.2:1 on white) | `#5fbf86` (8:1 on panel) |
| `--color-accent-soft` | accent wash: selection, ghost blocks, icon tiles | `#e1f0e6` | `#183223` |
| `--color-danger` | errors, overdue | `#d23434` | `#f87171` |
| `--color-warn` | due soon, trip notices | `#a8500a` | `#f0b35a` |
| `--color-warn-soft` | warn chip background | `#fff4e5` | `#2e2312` |
| `--color-ok` | done, logged, success | `#157a3c` | `#4ade80` |
| `--radius-md / lg / xl` | controls / items / cards | `8 / 12 / 14px` | same |

The accent stays the brand green: `#265537` is kept as the light button fill (white text 8.7:1); dark mode uses `#367f53` instead of today's `#3d8b5c`, because white on `#3d8b5c` is only about 4.2:1. `ok` is a different, brighter green and always comes with a word or a check icon, so it is never confused with the accent.

New tokens (add to `@theme` so Tailwind generates `bg-raised`, `border-line-strong`, … classes):

| New name | Use | Light | Dark |
|---|---|---|---|
| `--color-raised` | items inside cards (feed items), popovers | `#ffffff` | `#1a1c22` |
| `--color-sidebar` | sidebar fill | `#f4f4f6` | `#0b0c0f` |
| `--color-hover` | hover fill on ghost controls and rows | `rgba(20,20,30,.045)` | `rgba(255,255,255,.055)` |
| `--color-line-strong` | checkbox borders, dividers that must show | `#d3d4da` | `#363942` |
| `--color-grid` | calendar hour lines and column borders | `#efeff2` | `#1a1c21` |
| `--color-accent-btn` | fill of primary buttons, today in the mini month, Now label (white text ≥4.5:1) | `#265537` | `#367f53` |
| `--color-focus` | focus halo | `rgba(38,85,55,.24)` | `rgba(95,191,134,.32)` |
| `--gradient-accent` | today's date circle, Now line, AI marks (135°, green to teal) | `#2a6e46 → #1d7f76` | `#3a8a5a → #21897e` |
| `--color-danger-soft`, `--color-ok-soft` | chip backgrounds | `#fdeceb`, `#e6f5eb` | `#3a1818`, `#12301e` |
| `--color-today-col` | today's calendar column | accent at 3% | accent at 4% |
| `--color-weekend` | weekend calendar columns | ink at 1.2% | white at 1.2% |
| `--color-panel-side` | side panels (task pane) | `#fdfdfd` | `#111216` |
| `--color-math-bg` | display-math block | `--color-sunken` | `--color-sunken` |

White on the gradient ends is ≥4.8:1 in light and about 4.2:1 in dark; the gradient only carries bold 16px text (today's date) or no text, so 3:1 applies there.

### 1.2 Area palette

Nine hues, with green and teal left out so no area can be mistaken for the accent or the gradient. Each hue has three values: `--area-<hue>` (dot, bar, border), `--area-<hue>-soft` (fill), `--area-<hue>-ink` (text on the soft fill, ≥4.5:1 in both themes).

| Hue | Light solid / soft / ink | Dark solid / soft / ink |
|---|---|---|
| blue | `#3b6fe0` / `#e8effd` / `#1f4cb3` | `#6f9bff` / `#1a2542` / `#b0c8ff` |
| violet | `#7c5ce6` / `#f0ebfd` / `#5536c0` | `#a58cff` / `#251e42` / `#cfc2ff` |
| pink | `#d4468c` / `#fce9f3` / `#a12665` | `#f07ab5` / `#3a1a2d` / `#f8b8d7` |
| coral | `#e0524a` / `#fdebe9` / `#ad2e27` | `#ff7b72` / `#3d1c1b` / `#ffb5af` |
| orange | `#dd7a22` / `#fdf0e3` / `#9a4c0a` | `#ff9f4a` / `#392513` / `#ffc994` |
| amber | `#c49606` / `#fbf4d8` / `#7c5e05` | `#e8c14a` / `#342b10` / `#f3dc92` |
| brown | `#9a6b47` / `#f4ece5` / `#6e4a2e` | `#c99a74` / `#322519` / `#e6cbb3` |
| cyan | `#1a90c4` / `#e0f1fa` / `#0e6690` | `#4cb8e6` / `#0f2a38` / `#a0daf3` |
| slate | `#6b7489` / `#eceef2` / `#454d61` | `#9aa3b8` / `#22262f` / `#ccd2de` |

**Areas** (time blocks, task chips and checkboxes, board columns, feed tags, the week budget bars) get a hue automatically: the next unused hue in the order above, in the order areas appear in the preferences; slate is kept for "no area". With more than eight areas the hues repeat (names are always shown next to the colour). The user can change an area's hue in Settings → Areas (a row of nine swatches next to each area); the choice is stored in preferences next to the area.

**Calendar events** take their calendar's own colour, as macOS Calendar or Google gives it (`--cal`), not a palette hue. Soft fill and text are derived per theme: `--a-soft: color-mix(in srgb, var(--cal) 14%, var(--color-panel))`, `--a-ink: color-mix(in srgb, var(--cal) 58%, var(--color-ink))`. The calendar list shows each calendar's checkbox in that colour. A calendar colour can be close to the accent green; events are still told apart by their shape (no left bar, no shadow, see 5.10).

Feed items use the area of what they post about, else slate. Never use red/coral and green as the only signal of status: status always comes with a word or icon.

Builder note: expose the palette as CSS variables plus a helper that sets `--a`, `--a-soft`, `--a-ink` on an element (`style={areaVars(hue)}` for areas, `style={calendarVars(color)}` for events), so components write `bg-[var(--a-soft)] text-[var(--a-ink)]` once. Today `TimeGrid` uses `a.color + '22'`; replace that with the soft token, which is tuned per theme.

### 1.3 Status colours

| Status | Token | Shown as |
|---|---|---|
| Done / logged / success | `ok` + `ok-soft` | chip "Done", check icon, green dot |
| Running | `accent` | dot with a focus halo |
| Waiting / later | `line-strong`, `faint` text | grey dot |
| Due soon | `warn` + `warn-soft` | flag chip "due Fri" |
| Overdue / failed | `danger` + `danger-soft` | chip "overdue", text in danger |
| Proposed by AI | `accent-soft` fill, dashed `accent` border | ghost block, "proposed" |

### 1.4 Logo

A mark for "center", "origin" or "root" in the accent green; three options in `logo-options.html` (files in `logo/`), the user picks one. All are drawn on a 32-unit grid with 2.5-unit strokes, so they read at 16px in the sidebar.
- Chosen: (c) root (round 6, 2026-12-21): five roots grow down from one point (dot at y 5.5, r 3.25, as in round 3) as filled, tapered cubic-Bézier shapes (about 2.7 units at the base to 0.7 at the tip), with a slight S-bend and a little left/right asymmetry. The two inner side roots fork once downward; each outer root sends up two small rootlets that leave along the root's direction (no corner) and curve back up, the inner one to about the point's level. No branches above the point. `logo-c.svg` is for 32px and up and the app tile; `logo-c-small.svg` (the five roots, thicker: 3 to 1.4 units, with one short upward hook per outer root and no other forks) is for 16–24px, because the forks blur there. The marks are fills, not strokes: colour them with `fill`, and the tiles' gradient uses `userSpaceOnUse` on the 32-unit grid.
- Sidebar: `logo-c-small.svg`, 18px, in `--color-accent`, before "AI Center". The mockup still shows option (a) as a placeholder.
- App icon: the mark on a rounded-square tile (Apple's grid: 824 on a 1024 canvas, about 18% corner radius). Light: white to `#e6f0ea` tile, mark in the green-to-teal gradient. Dark: `#1b2b21` to `#0b130e` tile, mark `#6fcf95` to `#3fbfae`. Replaces `scripts/make-icon.swift`'s current drawing.

### 1.5 Theme

The app follows macOS by default. Settings → General gets an Appearance control (segmented: System / Light / Dark, default System), stored in settings. The builder changes the dark variant from `@media (prefers-color-scheme: dark)` to a class or attribute on `<html>` (`data-theme`), set from the setting and, for System, from `matchMedia('(prefers-color-scheme: dark)')` with a change listener; Electron's `nativeTheme.themeSource` is set to the same value so native menus and dialogs match. The mockup's System / Light / Dark switch shows the behaviour.

## 2. Type

System font (SF Pro via `-apple-system`); no web font to ship. Base 13.5px, line height 1.45 (UI), 1.6 (prose). Numbers in times and durations use `font-variant-numeric: tabular-nums`.

| Role | Size / weight | Notes |
|---|---|---|
| Page title (Header) | 20px / 650, tracking −0.01em | |
| Page sub | 12.5px / 400, muted | date, week number |
| Card title | 13.5px / 600 | |
| Body | 13.5px / 400 | |
| Control text (buttons, segmented, inputs) | 12.5px / 500 | segmented 12px |
| Meta (source, time, counts) | 11–11.5px / 400–500, muted or faint | |
| Section label | 11px / 600, uppercase, letter-spacing .05em, faint | "NOW", "OVERDUE", "CALENDARS" |
| Calendar slot | title 11.5px / 600, time 10.5px | |
| Code | `ui-monospace, SF Mono` 12px on sunken | |
| Math | KaTeX fonts at 1.12em inline, 1.3em display | see §5.9 |

## 3. Space, radii, elevation

- Spacing: 4px base. Card padding 16×18px; page gutters 28px (16px under 720px); gaps between cards 16px; inside cards 8–12px.
- Radii: controls `md`, feed items and bundles `lg`, cards `xl`, chips full (999px), calendar slots 7px.
- Shadows (light): `xs` 0 1px 1px /4% (controls), `sm` 0 1px 2px /4% (cards), `pop` 0 8px 28px /12% (popovers, menus, modals), `accent` 0 1px 2px accent/25% under primary buttons. Dark: no card shadows (borders carry the edge); popovers get 0 12px 36px black/50%.
- Borders: 1px `line` everywhere; never two borders touching (cards inside cards use `raised` fill plus `line`).

## 4. Focus, motion, accessibility

- Focus: `:focus-visible` outline 2px `accent`, offset 2px; inputs show a 3px `focus` halo with `accent` border. Never remove focus without a replacement.
- Motion: 120ms ease-out for hover and press, 180ms for popovers/modals (fade + 4px rise), 240ms for panels sliding in. Respect `prefers-reduced-motion` (no movement, fade only). The Now line moves without animation.
- Contrast: body and muted text ≥4.5:1 on `bg`, `panel` and `raised`, both themes; `faint` is ≥3:1 and only for labels a sighted user can also infer (hours, timestamps). White on `accent-btn` ≥4.5:1. Area ink on area soft ≥4.5:1.
- Targets: controls 28px high in the dense app, 22px only inside segmented controls; hit areas of icon buttons 28×28.
- Colour is never the only carrier: area chips have a name, status chips a word, recorded time a check icon and stripes.

## 5. Components

### 5.1 Buttons (`ui.tsx` `Button`)
- **primary**: `accent-btn` fill, white text, `shadow-accent`; hover brightness +6%. One per area of decision (Accept, Apply both, Send, Start timer, New).
- **default**: `panel` fill, 1px `line`, `shadow-xs`; hover `hover`.
- **ghost**: muted text, no fill; hover `hover` fill and ink text.
- **danger**: danger text; hover `danger-soft` fill. Destructive confirmations use a danger-filled button only inside a modal.
- Height 28, padding 0 10, gap 6, icon 13–15px stroke 1.7. Icon-only 28×28.

### 5.2 Inputs
`panel` fill, 1px `line`, radius `md`, 30px high, placeholder `faint`. Focus: `accent` border + 3px `focus` halo. Selects and the date field share it. Error: `danger` border and a muted helper line below.

### 5.3 Segmented control (calendar modes, Appearance)
`sunken` track with 1px `line`, 2px inset; the active segment is a `panel` pill with `shadow-xs` and ink text. Replaces the current accent-filled active segment, which competed with primary buttons.

### 5.4 Chips
20px pill, 11px/500. Area chip: `--a-soft` fill, `--a-ink` text, 7px `--a` dot, area name. Outline chip (estimate, heading path): no fill, `line` border, muted. Status chips: §1.3.

### 5.5 Cards
`panel`, 1px `line`, radius `xl`, `shadow-sm`. Header row: 26px icon tile (`accent-soft` with accent icon; area cards use the area hue), title, source/time on the right in faint.

### 5.6 Sidebar
216px, `sidebar` fill, right hairline. Traffic lights row, logo mark (18px, accent, §1.4) + "AI Center", then nav groups with 11px faint labels. Item: 30px, radius `md`, icon 15px + label, count right in faint. Active item: `panel` pill with hairline ring and `shadow-xs`, ink text, accent icon; other icons muted.
- Under 900px the existing 84px icon rail stays; the active rule applies to the icon.

### 5.7 Popovers, menus, modals
`raised` fill, 1px `line`, radius `lg`, `shadow-pop`, padding 12×14. Menus: 28px rows, hover `hover`. Modals: same surface, radius `xl`, max width 560, 24px padding, backdrop black/30% (dark: /55%) with 2px blur; primary action bottom right.

### 5.8 Feed (Home)
Each item: `raised`, 1px `line`, radius `lg`, padding 12×14. Header line: area source tag (dot + area name in area ink), kind and origin in muted ("Result · from Claude Code", "Proposed task · from Codex", "Reply draft · Daily assistant", "Logged time · from AionUI"), time right in faint. Title 13.5/600. Actions row at the bottom: primary for the decision (Accept / Send), default for the alternative, ghost for Dismiss.
- AI results are marked with a 2px `gradient-accent` bar on the left edge.
- Reply drafts show the draft text as a quote (2px left rule, muted).
- Calendar bundle (assistant): a nested box: `sunken` header "Proposed calendar changes · n", one row per change (op label MOVE/NEW/DELETE in 10.5px caps, area dot, text), footer Reject (ghost) + Apply (primary). Every change is visible before the click (hard rule 4).

### 5.9 Math (KaTeX)
- Inline `$…$` in feed, brief, results, task titles and notes: KaTeX output at 1.12em, inherits text colour, no background. Must not wrap inside a formula (`white-space: nowrap` on `.katex`); a long inline formula may overflow-scroll within the line box.
- Display `$$…$$`: centred block, 1.3em, padding 12px, radius `md`, `math-bg` fill (sunken), horizontal scroll when too wide.
- Task titles in lists render inline math but stay one line with ellipsis outside the formula. The vault line keeps the raw `$…$` (rule 2).
- The mockups approximate KaTeX with serif spans; the builder uses real KaTeX (see README).

### 5.10 Calendar
- **Day header**: weekday 11.5px muted, date 16px/600. Today: weekday in accent 600, date in a 30px circle with `gradient-accent` and white text. Today column gets `today-col`; weekends get `weekend`.
- **Grid**: 48px per hour, hour lines `grid`, hour labels 10.5px faint right-aligned in a 52px gutter; zone label (UTC+1) at the top of the gutter.
- **Calendar event** (from a calendar): fill = the calendar's own colour mixed 14% into `panel`, 1px border in that colour at 28%, text in the derived ink (§1.2). No left bar and no shadow. Radius 7, padding 4×7.
- **Time block** (planner): area soft fill, 3px left bar in the area hue, `shadow-xs`. Title 600, time below, heading path when tall.
- **Recorded time**: diagonal 6/2px stripes of area soft and area hue at 22%, 1px border, check icon in `ok` before the title, "logged" in the time line.
- **Proposed block** (plan not yet accepted): dashed 1.5px `accent` border, `accent-soft` fill, sparkle icon, "proposed · Accept to add".
- **Current block**: 2px ring in its area hue. **Selected**: 2px `accent` ring + `shadow-pop`.
- **Now line**: 2px `gradient-accent` across today's column, 10px accent dot at the left with a 3px `bg` ring, time label pill (`accent-btn`, white, 10px/600) in the gutter. Replaces today's red line.
- **All-day row**: pills in hue soft/ink; due flags as a dashed `warn` outline pill with a flag.
- **Left sidebar** (200px): New (primary, full width), mini month (today = accent-btn square, the shown week = `sunken` band), Calendars list (checkbox in the calendar's own colour, lock icon for protected calendars), This week by area (name, used/budget, 4px bar in area hue).
- **Task pane** (272px, `panel-side`): title row, quick-add input with the token syntax as placeholder, groups (Overdue / This week / Unscheduled) with 11px caps labels, rows with an area-coloured checkbox, title (inline math allowed), meta line (area chip, estimate, due flag, tokens).
- **Block popover**: §5.7 surface; area chip, kind, title, time and remaining, Start timer (primary), Log (default), more.

### 5.11 Now / Next (Home)
One card, two columns split by a hairline: section label ("NOW · UNTIL 10:30"), area dot + title (600), a 4px progress bar in the area hue; Next shows time, title, duration and calendar. Start timer on the right (default button).

### 5.12 Agent panel (Home)
Card with the bot tile, "Daily assistant", Run now. Slots as rows: status dot (§1.3), time (tabular), what, status chip or relative time. Run details and tool-call lists expand below in a `sunken` box with mono 12px lines. Wrap-up proposals and calendar bundles nest as in §5.8.

## 6. Empty, loading and error states
- Empty card: one muted line with what will appear and how ("Nothing to triage. Results from your AI tools land here."), no illustration.
- Loading: 1.2s shimmer on `sunken` bars where text will be; the agent slot shows the running dot.
- Error: `danger-soft` inline box inside the card, short cause + one action ("Gmail could not be read. Reconnect").
