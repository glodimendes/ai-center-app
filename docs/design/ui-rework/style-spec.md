# AI Center UI rework: style spec

Status: draft for review (2026-12-21). Covers both variants; where they differ, the value is given as **A / B**. Mockups: `variant-a.html`, `variant-b.html` (open in a browser; `#cal`, `#dark`, `#light` in the URL jump to a screen or theme, e.g. `variant-b.html#cal-dark`).

Direction: the calm look of AI coding tools (neutral surfaces, thin borders, generous spacing, small type hierarchy, soft cards, sidebar plus content), with more colour: every area has its own hue, and one vivid accent with soft gradients marks what is active, current or made by AI.

All values are assumptions until the user picks a variant and uses it; contrast ratios below are computed for the token pairs named, not measured on screen.

## 1. Tokens

### 1.1 Mapping onto `src/styles.css`

Keep every existing `@theme` name (all Tailwind classes keep working); change their values and add the new ones. Dark values go in the existing `@media (prefers-color-scheme: dark)` block.

| Existing name | New meaning | Light A / B | Dark A / B |
|---|---|---|---|
| `--color-bg` | window background | `#fafafa` / `#f7f6fc` | `#0e0f13` / `#100f18` |
| `--color-panel` | cards, inputs, popovers base | `#ffffff` / `#ffffff` | `#15171c` / `#181622` |
| `--color-sunken` | wells, segmented control, code, tracks | `#f3f3f5` / `#f0eef9` | `#121318` / `#14121d` |
| `--color-line` | hairline borders | `#e6e6ea` / `#e5e2f2` | `#24262d` / `#2a2639` |
| `--color-ink` | primary text | `#17181c` / `#19172a` | `#ececf1` / `#eeecf6` |
| `--color-muted` | secondary text (AA on panel and bg) | `#5f636d` / `#5d5a72` | `#a0a4af` / `#a6a2bb` |
| `--color-faint` | tertiary text: hour labels, timestamps, counts (≥3:1, never for sentences) | `#878b96` / `#86839a` | `#747985` / `#7a7690` |
| `--color-accent` | accent as text/icon/outline | `#4f46e5` / `#4f46e5` | `#908bff` / `#9d95ff` |
| `--color-accent-soft` | accent wash: selection, ghost blocks, icon tiles | `#eeedfd` / `#ecebfe` | `#221f4a` / `#272250` |
| `--color-danger` | errors, overdue | `#d23434` | `#f87171` |
| `--color-warn` | due soon, trip notices | `#a8500a` | `#f0b35a` |
| `--color-warn-soft` | warn chip background | `#fff4e5` | `#2e2312` |
| `--color-ok` | done, logged, success | `#157a3c` | `#4ade80` |
| `--radius-md / lg / xl / 2xl` | controls / items / cards / large cards | `8 / 12 / 14 / 18px` (A), `9 / 14 / 18 / 20px` (B) | same |

The brand green `#265537` is replaced by the indigo accent (see question 2 in `README.md`).

New tokens (add to `@theme` so Tailwind generates `bg-raised`, `border-line-strong`, … classes):

| New name | Use | Light A / B | Dark A / B |
|---|---|---|---|
| `--color-raised` | items inside cards (feed items), popovers | `#ffffff` / `#fdfcff` | `#1a1c22` / `#1d1a28` |
| `--color-sidebar` | sidebar fill (B: a gradient, so apply via `background`, not `background-color`) | `#f4f4f6` / gradient `#efecfd → #f6effa → #f3f5fb` | `#0b0c0f` / gradient `#1a1630 → #151223 → #100f18` |
| `--color-hover` | hover fill on ghost controls and rows | `rgba(20,20,30,.045)` / `rgba(79,70,229,.06)` | `rgba(255,255,255,.055)` / `rgba(168,150,255,.08)` |
| `--color-line-strong` | checkbox borders, dividers that must show | `#d3d4da` / `#cfcae6` | `#363942` / `#3d3852` |
| `--color-grid` | calendar hour lines and column borders | `#efeff2` / `#edebf6` | `#1a1c21` / `#1e1b2a` |
| `--color-accent-btn` | fill of primary buttons, today badge, Now label (white text on it ≥4.5:1) | `#4f46e5` / gradient `#5048e8 → #7c4de8` | `#5b54ec` / gradient `#5a52ee → #8148e6` |
| `--color-focus` | focus halo | `rgba(79,70,229,.22)` | `rgba(144,139,255,.32)` |
| `--gradient-accent` | brand mark, today number, Now line, AI marks | `#5b54f0 → #8b5cf6` / `#5b54f0 → #a855f7 → #ec4899` (135°) | `#6a63ff → #a274ff` / `#6a63ff → #b06cff → #f472b6` |
| `--gradient-wash` | B only: two soft radial washes behind the Home header | violet 14% + pink 9% | violet 22% + pink 12% |
| `--color-danger-soft`, `--color-ok-soft` | chip backgrounds | `#fdeceb`, `#e6f5eb` | `#3a1818`, `#12301e` |
| `--color-today-col` | today's calendar column | accent at 2.5% / 5.5% | accent at 3.5% / 6% |
| `--color-weekend` | weekend calendar columns | ink at 1.2% / violet at 2.5% | white at 1.2% / violet at 2% |
| `--color-panel-side` | side panels (task pane) | `#fdfdfd` / `#fbfaff` | `#111216` / `#13111c` |
| `--color-math-bg` | display-math block | `--color-sunken` / gradient `#f3f1fe → #fbf1f8` | sunken / `#1f1b35 → #2a1a2b` |

Dark mode: since `src/styles.css` already uses `@custom-variant dark (@media (prefers-color-scheme: dark))`, the app keeps following macOS. The mockups also accept `data-theme="light|dark"` for review; the app does not need a manual switch (question 4).

### 1.2 Area palette (both variants)

Ten hues. Each has three values: `--area-<hue>` (dot, bar, border), `--area-<hue>-soft` (fill), `--area-<hue>-ink` (text on the soft fill, ≥4.5:1 in both themes).

| Hue | Light solid / soft / ink | Dark solid / soft / ink |
|---|---|---|
| blue | `#3b6fe0` / `#e8effd` / `#1f4cb3` | `#6f9bff` / `#1a2542` / `#b0c8ff` |
| violet | `#7c5ce6` / `#f0ebfd` / `#5536c0` | `#a58cff` / `#251e42` / `#cfc2ff` |
| pink | `#d4468c` / `#fce9f3` / `#a12665` | `#f07ab5` / `#3a1a2d` / `#f8b8d7` |
| coral | `#e0524a` / `#fdebe9` / `#ad2e27` | `#ff7b72` / `#3d1c1b` / `#ffb5af` |
| orange | `#dd7a22` / `#fdf0e3` / `#9a4c0a` | `#ff9f4a` / `#392513` / `#ffc994` |
| amber | `#c49606` / `#fbf4d8` / `#7c5e05` | `#e8c14a` / `#342b10` / `#f3dc92` |
| green | `#2f9e5b` / `#e3f4ea` / `#1c6d3e` | `#5cc98a` / `#15301f` / `#a3e4bd` |
| teal | `#13978d` / `#dff4f1` / `#0c6a63` | `#3cc7b9` / `#0f2f2c` / `#93e5dc` |
| cyan | `#1a90c4` / `#e0f1fa` / `#0e6690` | `#4cb8e6` / `#0f2a38` / `#a0daf3` |
| slate | `#6b7489` / `#eceef2` / `#454d61` | `#9aa3b8` / `#22262f` / `#ccd2de` |

Assignment: areas get a hue in Settings → Areas (stored in preferences next to the area; default = the order above, slate for "no area"). Calendars get one of the same ten hues (default from the calendar's own colour, snapped to the nearest hue). Feed sources use the area of what they post about, else slate. Never use red/coral and green as the only signal of status: status always comes with a word or icon.

Builder note: expose the palette as CSS variables plus a helper that sets `--a`, `--a-soft`, `--a-ink` on an element (`style={areaVars(hue)}`), so components write `bg-[var(--a-soft)] text-[var(--a-ink)]` once. Today `TimeGrid` uses `a.color + '22'`; replace that with the soft token, which is tuned per theme.

### 1.3 Status colours

| Status | Token | Shown as |
|---|---|---|
| Done / logged / success | `ok` + `ok-soft` | chip "Done", check icon, green dot |
| Running | `accent` | dot with a focus halo |
| Waiting / later | `line-strong`, `faint` text | grey dot |
| Due soon | `warn` + `warn-soft` | flag chip "due Fri" |
| Overdue / failed | `danger` + `danger-soft` | chip "overdue", text in danger |
| Proposed by AI | `accent-soft` fill, dashed `accent` border | ghost block, "proposed" |

## 2. Type

System font (SF Pro via `-apple-system`); no web font to ship. Base 13.5px, line height 1.45 (UI), 1.6 (prose). Numbers in times and durations use `font-variant-numeric: tabular-nums`.

| Role | Size / weight | Notes |
|---|---|---|
| Page title (Header) | 20px / 650, tracking −0.01em | B, Home greeting only: 24px with `--gradient-accent` text |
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
- Shadows (light): `xs` 0 1px 1px /4% (controls), `sm` 0 1px 2px /4% (cards; B adds 0 4px 14px /4%), `pop` 0 8px 28px /12% (popovers, menus, modals), `accent` 0 1px 2px accent/25% (B: 0 2px 8px /35%) under primary buttons. Dark: no card shadows (borders carry the edge); popovers get 0 12px 36px black/50%.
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

### 5.3 Segmented control (calendar modes, theme)
`sunken` track with 1px `line`, 2px inset; the active segment is a `panel` pill with `shadow-xs` and ink text. Replaces the current accent-filled active segment, which competed with primary buttons.

### 5.4 Chips
20px pill, 11px/500. Area chip: `--a-soft` fill, `--a-ink` text, 7px `--a` dot, area name. Outline chip (estimate, heading path): no fill, `line` border, muted. Status chips: §1.3. B makes area chips in task rows 600 weight.

### 5.5 Cards
`panel`, 1px `line`, radius `xl`, `shadow-sm`. Header row: 26px icon tile (A: `accent-soft` with accent icon; B: `gradient-accent` with white icon; area cards use the area hue), title, source/time on the right in faint. B adds a `tint` card style (accent-soft fading into panel over the top 120px) for AI-made cards: the brief and the assistant.

### 5.6 Sidebar
216px, `sidebar` fill, right hairline. Traffic lights row, brand mark (22px, gradient, sparkle) + "AI Center", then nav groups with 11px faint labels. Item: 30px, radius `md`, icon 15px + label, count right in faint.
- A: active item = `panel` pill with hairline ring and `shadow-xs`, ink text, accent icon; other icons muted.
- B: active item = `accent-btn` gradient pill, white text and icon; other icons in their own hue (Calendar blue, Tasks green, Inbox orange, Alerts coral, Docs teal, Review pink, Home violet).
- Under 900px the existing 84px icon rail stays; the active rule applies to the icon.

### 5.7 Popovers, menus, modals
`raised` fill, 1px `line`, radius `lg`, `shadow-pop`, padding 12×14. Menus: 28px rows, hover `hover`. Modals: same surface, radius `xl`, max width 560, 24px padding, backdrop black/30% (dark: /55%) with 2px blur; primary action bottom right.

### 5.8 Feed (Home)
Each item: `raised`, 1px `line`, radius `lg`, padding 12×14. Header line: area source tag (dot + area name in area ink), kind and origin in muted ("Result · from Claude Code", "Proposed task · from Codex", "Reply draft · Daily assistant", "Logged time · from AionUI"), time right in faint. Title 13.5/600. Actions row at the bottom: primary for the decision (Accept / Send), default for the alternative, ghost for Dismiss.
- AI results: A marks them with a 2px gradient bar on the left edge; B gives every item a 3px left border in its area hue and a 45% area-soft tint, and AI results a gradient left border.
- Reply drafts show the draft text as a quote (2px left rule, muted).
- Calendar bundle (assistant): a nested box: `sunken` (B: accent gradient) header "Proposed calendar changes · n", one row per change (op label MOVE/NEW/DELETE in 10.5px caps, area dot, text), footer Reject (ghost) + Apply (primary). Every change is visible before the click (hard rule 4).

### 5.9 Math (KaTeX)
- Inline `$…$` in feed, brief, results, task titles and notes: KaTeX output at 1.12em, inherits text colour, no background. Must not wrap inside a formula (`white-space: nowrap` on `.katex`); a long inline formula may overflow-scroll within the line box.
- Display `$$…$$`: centred block, 1.3em, padding 12px, radius `md`, `math-bg` fill (A: sunken; B: soft accent→pink gradient), horizontal scroll when too wide.
- Task titles in lists render inline math but stay one line with ellipsis outside the formula. The vault line keeps the raw `$…$` (rule 2).
- The mockups approximate KaTeX with serif spans; the builder uses real KaTeX (see README).

### 5.10 Calendar
- **Day header**: weekday 11.5px muted, date 16px/600. Today: weekday in accent 600, date in a 30px circle with `gradient-accent` and white text. Today column gets `today-col`; weekends get `weekend` (2.5% / 1.2%).
- **Grid**: 48px per hour, hour lines `grid`, hour labels 10.5px faint right-aligned in a 52px gutter; zone label (UTC+1) at the top of the gutter.
- **Calendar event** (from a calendar): fill = calendar hue mixed 13% (B: 16%) into `panel`, 1px border hue at 28% (B: 35%), text in hue ink. Radius 7, padding 4×7.
- **Time block** (planner): area soft fill (B: gradient from 26% hue to soft), 3px (B: 4px) left bar in area hue, `shadow-xs`. Title 600, time below, heading path when tall.
- **Recorded time**: diagonal 6/2px stripes of area soft and area hue at 22%, 1px border, check icon in `ok` before the title, "logged" in the time line.
- **Proposed block** (plan not yet accepted): dashed 1.5px `accent` border, `accent-soft` fill, sparkle icon, "proposed · Accept to add".
- **Current block**: 2px ring in its area hue. **Selected**: 2px `accent` ring + `shadow-pop`.
- **Now line**: 2px `gradient-accent` across today's column, 10px accent dot at the left with a 3px `bg` ring, time label pill (`accent-btn`, white, 10px/600) in the gutter. Replaces today's red line.
- **All-day row**: pills in hue soft/ink; due flags as a dashed `warn` outline pill with a flag.
- **Left sidebar** (200px): New (primary, full width), mini month (today = accent-btn square, the shown week = `sunken` (B: `accent-soft`) band), Calendars list (checkbox in the calendar's hue, lock icon for protected calendars), This week by area (name, used/budget, 4px bar in area hue).
- **Task pane** (272px, `panel-side`): title row, quick-add input with the token syntax as placeholder, groups (Overdue / This week / Unscheduled) with 11px caps labels, rows with an area-coloured checkbox, title (inline math allowed), meta line (area chip, estimate, due flag, tokens).
- **Block popover**: §5.7 surface; area chip, kind, title, time and remaining, Start timer (primary), Log (default), more.

### 5.11 Now / Next (Home)
One card, two columns split by a hairline: section label ("NOW · UNTIL 10:30"), area dot + title (600), a 4px progress bar in the area hue (B: hue gradient); Next shows time, title, duration and calendar. Start timer on the right (default button).

### 5.12 Agent panel (Home)
Card with the bot tile, "Daily assistant", Run now. Slots as rows: status dot (§1.3), time (tabular), what, status chip or relative time. Run details and tool-call lists expand below in a `sunken` box with mono 12px lines. Wrap-up proposals and calendar bundles nest as in §5.8.

## 6. Empty, loading and error states
- Empty card: one muted line with what will appear and how ("Nothing to triage. Results from your AI tools land here."), no illustration.
- Loading: 1.2s shimmer on `sunken` bars where text will be; the agent slot shows the running dot.
- Error: `danger-soft` inline box inside the card, short cause + one action ("Gmail could not be read. Reconnect").
