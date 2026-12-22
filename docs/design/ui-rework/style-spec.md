# AI Center UI rework: style spec

Status: direction **B · Mac utility** of `polish-directions.html` (`#b`), chosen for the whole app; it replaces the card-and-wash look of `variant-a.html`. Logo options: `logo-options.html` and `logo/`.

Direction: a native Mac utility. A grey source list, a unified toolbar with a hairline, white inset groups on a grey window, small system type, and colour as signal: every area has its own hue, calendar events keep their calendar's colour, and one green accent marks selection and the primary decision. Lists carry no pills or tints.

All values are assumptions until the user uses the design; contrast ratios below are computed for the token pairs named, not measured on screen.

## 1. Tokens

### 1.1 Tokens in `src/styles.css`

| Name | Use | Light | Dark |
|---|---|---|---|
| `--color-bg` | grey window behind inset groups | `#f5f5f7` | `#1e1e20` |
| `--color-window` | toolbar, and views that are one sheet (Calendar, Docs: class `on-window`) | `#ffffff` | `#1e1e20` |
| `--color-panel` | inset groups, inputs | `#ffffff` | `#28282b` |
| `--color-raised` | popovers, modals | `#ffffff` | `#2e2e31` |
| `--color-sidebar` | source list | `#e9e9ec` | `#2a2a2d` |
| `--color-sunken` | wells, segmented track, search | `#e9e9ed` | `#1a1a1c` |
| `--color-seg` | selected segment | `#ffffff` | `#4a4a4f` |
| `--color-line` / `-strong` | hairlines / checkbox borders | `#e0e0e4` / `#c9c9cf` | `#38383c` / `#4a4a4f` |
| `--color-ink` / `muted` / `faint` | text; faint is never for sentences | `#1d1d1f` / `#5d5d63` / `#67676e` | `#f2f2f4` / `#a9a9b0` / `#98989f` |
| `--color-accent` | accent as text and icon | `#24633d` | `#6fcb92` |
| `--color-accent-btn` | primary fill, selected sidebar row (white text) | `#265537` | `#367f53` |
| `--color-accent-soft` | wash of a selected list row | `#e1efe6` | `#1b3324` |
| `--color-danger` / `warn` / `ok` | overdue / due soon / done | `#c9322f` / `#a8500a` / `#1f7a41` | `#ff7b72` / `#f0b35a` / `#6fd291` |

Status softs, grid, focus, `gradient-accent` (today's date, Now line) and the area hues are in the file.

The accent stays the brand green (`#265537` light, `#367f53` dark as fill). `ok` is a different, brighter green and always comes with a word or a check icon, so it is never confused with the accent.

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

**Calendar events** take their calendar's own colour, as macOS Calendar or Google gives it (`--cal`), not a palette hue. Soft fill and text are derived per theme: `--a-soft: color-mix(in srgb, var(--cal) 14%, var(--color-panel))`, `--a-ink: color-mix(in srgb, var(--cal) 58%, var(--color-ink))`. The calendar list shows each calendar's checkbox in that colour. A calendar colour can be close to the accent green; events are still told apart by their shape (no left bar, no shadow, see 5.8).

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

System font only (SF Pro through `-apple-system`), macOS sizes. Base 13px, line height 1.45 (UI), 1.6 (prose). Times and durations use tabular numbers.

| Role | Size / weight | Notes |
|---|---|---|
| Window title (toolbar) | 15px / 700 | |
| Title sub | 12px / 400, faint | beside the title: date, week number |
| Group header | 13px / 600, muted | above an inset group |
| Body | 13px / 400 | |
| Control text (buttons, segmented, inputs) | 12.5px / 500 | segmented 12px |
| Meta (source, time, counts) | 11–11.5px / 400–500, muted or faint | |
| Sidebar section label | 11px / 600, muted, plain case | "Organize", "Insights" |
| Calendar slot | title 11.5px / 600, time 10.5px | |
| Code | `ui-monospace, SF Mono` 12px on sunken | |
| Math | KaTeX fonts at 1.12em inline, 1.3em display | see §5.9 |

## 3. Space, radii, elevation

- Spacing: 4px base. Card padding 16×18px; page gutters 28px (16px under 720px); gaps between cards 16px; inside cards 8–12px.
- Radii: controls `md` 8px, inset groups `lg` 10px, modals `xl` 12px, segmented 7px/5px, calendar slots 7px. Only filters, checkboxes and avatars are round.
- Shadows are the soft edge: `xs` (segment, button) and `sm` (inset group) are a 0.5px ring plus at most 1px of shadow; `pop` (popovers, modals) is a large soft shadow plus the ring. Dark uses a light ring.
- Borders: hairlines in `line` split the sidebar, the toolbar and rows. Groups, popovers and modals have no border.

## 4. Focus, motion, accessibility

- Focus: `:focus-visible` outline 2px `accent`, offset 2px; inputs show a 3px `focus` halo with `accent` border. Never remove focus without a replacement.
- Motion: 120ms ease-out for hover and press, 180ms for popovers/modals (fade + 4px rise), 240ms for panels sliding in. Respect `prefers-reduced-motion` (no movement, fade only). The Now line moves without animation.
- Contrast: body and muted text ≥4.5:1 on `bg`, `panel` and `raised`, both themes; `faint` also meets 4.5:1 and is for labels a sighted user can also infer (hours, timestamps). White on `accent-btn` ≥4.5:1. Area ink on area soft ≥4.5:1.
- Targets: controls 28px high in the dense app, 22px only inside segmented controls; hit areas of icon buttons 28×28.
- Colour is never the only carrier: area chips have a name, status chips a word, recorded time a check icon and stripes.

## 5. Components

### 5.1 Buttons (`ui.tsx` `Button`)
- **primary**: `accent-btn` fill, white text. One per area of decision (Accept, Send, New).
- **default**: `panel` fill with the `xs` edge. Inside the toolbar it is borderless grey (muted text, `hover` fill).
- **ghost**: muted text, `hover` fill. **danger**: danger text, `danger-soft` on hover.
- Height 28, padding 0 10, gap 6, icon 13–15px. Icon-only 28×28.

### 5.2 Inputs
`panel` fill, 1px `line`, radius `md`, 30px high, placeholder `faint`. Focus: `accent` border + 3px `focus` halo. Selects and the date field share it. Error: `danger` border and a muted helper line below.

### 5.3 Segmented control (`ui.tsx` `Segmented`)
For view switches (calendar modes, List / Board, Appearance): `sunken` track, 2px inset, 22px segments, the selected one in `seg` with the `xs` edge. No border.

### 5.4 Lists and metadata
An inset group (`ui.tsx` `inset`): `panel`, radius `lg`, `sm` edge, rows split by hairlines. No pills or tints on rows: metadata is plain grey text at the row end; warn and danger colour only the words. The selected row has an `accent-soft` wash.

### 5.5 Toolbar (`ui.tsx` `Header`)
One per view: 52px, `window` fill, hairline below, bold 15px title with its sub beside it, borderless buttons at the right. It drags the window.

### 5.6 Sidebar
216px `sidebar` fill, right hairline, window buttons, logo mark (18px, accent, §1.4) + "AI Center". Plain section labels, no dividers. Row: 30px, radius `md`, green 15px icon, ink label. Selected: `accent-btn` fill, white icon and text. Counts (plain grey, danger when urgent) only on actionable queues.
- Under 900px the 84px icon rail stays, with the same selection. `trafficLightPosition` is pinned to its width.

### 5.7 Popovers, menus, modals
`raised`, radius `lg` (modals `xl`, max 560), `pop` shadow, no border. Menu rows 28px, hover `hover`. Backdrop black 25% (dark 55%), no blur; primary action bottom right.

### 5.8 Home, calendar and feed
Home sections are inset groups. Feed items and calendar bundles are rows or nested boxes inside them; every change of a bundle is visible before the click (hard rule 4). Calendar events keep their calendar's colour (fill 14% into `panel`); time blocks have the area soft fill and a 3px left bar; proposed blocks a dashed accent border; recorded time stripes and a check.

### 5.9 Math (KaTeX)
Inline `$…$` at 1.12em, never wrapping inside a formula. Display `$$…$$` centred, 1.3em, on `math-bg`, scrolling sideways when too wide. The vault line keeps the raw source (rule 2).

## 6. Empty, loading and error states
- Empty card: one muted line with what will appear and how ("Nothing to triage. Results from your AI tools land here."), no illustration.
- Loading: 1.2s shimmer on `sunken` bars where text will be; the agent slot shows the running dot.
- Error: `danger-soft` inline box inside the card, short cause + one action ("Gmail could not be read. Reconnect").
