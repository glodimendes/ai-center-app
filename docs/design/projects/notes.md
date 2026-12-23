# Projects view: design notes (P-UI1)

Status: round 2 mockup for review, 2026-12-22. File: `projects-view.html`. Open it in a browser. The bar at the top is not part of the design: it switches theme, width (wide / 640 px), project count (a few / about 10), dashboard source (Default / Own page), workspace stage (1 / 2 look) and Up.computer (installed / not installed). The mock window is a fixed 860 px high, so it previews inline. All data is made up. These choices are assumptions until the maintainer uses the view.

Round 1 (commit `d76d6bb`) asked six questions. The answers applied here: layout B, side panel closed by default, four new charts, a read-only side panel, an install hint for Up.computer, and archive state from the hub's `Status:` line.

## Sidebar (layout B)

- Projects are a group in the app's own 216 px sidebar, below Insights. The group label matches the existing ones (`Organize`, `Insights`), and a chevron collapses the whole group.
- **Rows:** a 15 px slot holding the area-hue dot (it lines up with the nav icons), the name, and the open-task count (muted). The selected row uses `accent-btn`, the same as nav rows.
- **Order:** active projects A–Z, then paused ones. A fixed order is easier to scan than "most recent first".
- **Status** is read from the hub's `Status: active | paused | done | archived` line, and the app only reads it:
  - `paused` stays in the list, muted: a hollow dot, faint text and a "Paused" tag instead of the count.
  - `done` and `archived` go into **Archived (n)**, a disclosure row that is collapsed by default. Its rows are muted too.
  - A hub with no `Status:` line counts as active.
- **About 10 projects:** with 10 active projects, one paused and two archived, the sidebar scrolls as one piece, as it does today (`overflow-y-auto`). The bottom block (Update context, Ask your vault, Settings) scrolls with it. Below about 8 projects it all fits at 860 px. I don't propose a "Show more" row or a nested scroll area for now. If lists grow past about 15 projects, collapsing the group is the escape.
- **640 px (icon rail, 84 px):** Projects becomes one grid icon after the Insights group, filled while you are in a project. Clicking it opens a menu next to the rail with the same group: rows, paused, Archived. The top bar also shows a project picker with the current name (in the Workspace the name would otherwise be shown nowhere), and it opens the same menu. Escape or a click outside closes it.

## Dashboard layout

The order runs from "will we make it" to "how we work":

```
┌──────────── Progress and forecast (big, 3fr) ──┬── Next actions (2fr) ──┐
│ kpi · forecast sentence · burn-up chart        ├── Latest results ──────┤
├──────────── Deadline runway (full width, one row per deadline) ─────────┤
├──── Planned vs logged (1fr, small) ───┬──── Days worked (1fr, small) ───┤
└ proposals waiting · Review in Home                Data as of … · read-only ┘
```

- **Big:** the burn-up, because it answers the main question, and the runway, because it is wide by nature. **Small:** planned vs logged and the heatmap, which are habits and context.
- At 640 px everything stacks in one column, in this order: burn-up, next actions, results, runway, planned vs logged, heatmap.
- The old Deadlines card is gone: the runway replaces it.

## The four charts

1. **Progress and forecast (burn-up).**
   - **Lines:** a total (scope) line in `muted`, a done line in `accent` with a soft fill, and a dashed forecast from today's done value to the total at the pace of the last four weeks. A dotted line carries the scope forward.
   - **Markers:** vertical lines for today and for the last open deadline, the latter in `warn` when the forecast lands after it.
   - **Headline:** "34 of 52 h estimated hours done · scope +22 h since 2 Nov".
   - **Sentence:** "At this pace (4.5 h a week, last 4 weeks) you finish on **19 Jan**. That is 4 days after Launch day (15 Jan)." It carries a `!` or `✓` mark, so the colour is never the only signal.
   - **Unit:** a Tasks / Est. hours switch appears only when tasks carry `~2h` estimates. Without estimates it counts tasks.
   - **Caption:** "The forecast assumes the scope stops growing."
   - **Little data:** with fewer than 3 weeks of tasks, it draws the lines it has and says "Not enough history for a forecast yet: it needs three weeks of tasks; this project has 2." The x axis starts one week before the project's first task, so a young project doesn't get weeks of empty axis.
   - **Empty:** a sentence that says how tasks get counted.
2. **Deadline runway.**
   - **Layout:** one row per open deadline. The task name sits on the left, a track runs from today (with a red-tinted "Late" zone on its left), and on the right the date and the remaining estimate ("~2 h left" or "no estimate").
   - **Marks:** overdue deadlines get a red diamond in the late zone and "2 days overdue". Future ones get a green dot with a thin line from today.
   - **Summary line:** "5 open deadlines, 1 overdue · ~12 h 30 min of estimated work left on them".
   - Each row is a button that opens the task in Tasks (the mock shows a toast). It shows at most 6 rows, then "and N more in Tasks".
   - **Empty:** "No deadlines. Give a task a due date (`due:2027-01-15`) …".
3. **Planned vs logged, per week (8 weeks).**
   - **Bars:** paired bars per week, planned in a neutral grey (`--chart-plan`) and logged in `accent`. There is one axis (hours) and a legend.
   - **Current week:** labelled "now" and marked "so far", so the partial week isn't read as a shortfall.
   - **Headline:** "66% of planned time logged, 7 full weeks" (the current week is left out).
   - **Empty:** a sentence that names both sources.
4. **Days worked (heatmap, 16 weeks).**
   - **Grid:** 7 × 16 squares, Monday first, with month labels on top. It uses one hue in 5 steps (`--heat-0…4`) and a Less/More scale.
   - A day counts if it has logged time or a task done. Each square's tooltip gives the date, the time and the tasks.
   - **Headline:** "50 of the last 107 days", plus "Longest gap: 5 days", counted from the first day worked.
   - **Empty:** "No days with logged time or finished tasks yet …".

Reading Circle shows every empty state at once, and Bike Repair (switch "About 10") shows a project with little data.

## Workspace

- The side panel is **closed by default**. The toggle sits in the top bar.
- The panel's task list is **read-only**. Each row keeps a 14 px circle slot, the size a checkbox would take later, but it is display-only (`aria-hidden`) and has no hover or click.
- **Up.computer installed:** the top bar has "Open in Up.computer", and the placeholder has the same button.
- **Up.computer not installed:** the top-bar button is hidden. The placeholder says "Project threads and agents run in Up.computer, a separate app. It isn't installed on this Mac. To use it, download it from:" followed by `up.computer/download` as plain, selectable text. There is no logo and no link.
  - The URL is the one the installed Up.computer app itself points to.
  - Detection idea for building: the bundle id `computer.up.upcomputer` or the `upcomputer://` URL scheme.
- Stage 1 and stage 2 look the same as in round 1.

## Tokens

These are used from `src/styles.css`: `bg`, `window`, `panel`, `panel-side`, `raised`, `sidebar`, `sunken`, `seg`, `line`, `line-strong`, `ink`, `muted`, `faint`, `accent`, `accent-soft`, `accent-btn`, `danger`, `warn`, `warn-soft`, `ok`, `ok-soft`, `hover`, `shadow-xs/sm/pop`, `area-*`.

Proposed (new):

| Token | Light | Dark | Use |
|---|---|---|---|
| `--size-topbar` | 52px | same | top bar (matches `Header`) |
| `--size-chat-lane` | 46rem | same | chat and composer width |
| `--size-side-panel` | 280px | same | workspace right panel |
| `--radius-composer` | 16px | same | composer |
| `--shadow-composer` | `0 0 0 .5px rgb(0 0 0/9%), 0 4px 14px rgb(0 0 0/6%)` | `0 0 0 .5px rgb(255 255 255/10%), 0 4px 14px rgb(0 0 0/40%)` | composer |
| `--chart-fill` | accent at 12% | same formula | area under the done line |
| `--chart-grid` | `#ededf0` (= `--color-grid`) | `#303033` | gridlines and runway week ticks |
| `--chart-plan` | `#c9c9cf` | `#55555b` | planned bars (neutral, so logged keeps the accent) |
| `--heat-0…4` | `sunken`, accent 28/50/75% into `panel`, `accent` | `#323235`, same formula | heatmap steps |
| `--page-label` | sunken 70% into window | same formula | own-page label strip |

Round 1's `--size-projects` (the 240px project column) is dropped together with layout A.

## Handoff notes

- **Data:**
  - Burn-up: the history comes from the weekly files and the done archive, and the scope is the count of tasks under the project's headings at each week end.
  - Planned hours: the planner's blocks per week. Logged hours: the weekly log.
  - Heatmap: log entries and done dates.
  - Everything is computed in deterministic code and shown read-only.
- **Charts:** hand-drawn SVG, no chart library, in line with the "own primitives" rule.
- **Tooltips:** native `<title>` in the mock. Building should use one small shared hover tooltip. Each chart also needs a "Show as table" option for screen readers, which is not drawn yet.
- **Forecast pace:** done in the last k weeks ÷ k, with k = min(4, weeks of history − 1), and at least 3 weeks of history. The forecast compares with the latest open due date.

## Open questions

1. **Which deadline does the forecast compare with?** The mock uses the latest due date among the open tasks. Should a hub be able to name a final deadline instead (for example a `Deadline:` line next to `Status:`)?
2. **Tasks or hours first?** The burn-up opens in Est. hours when estimates exist. Should it open in tasks?
3. **Sidebar order:** A–Z with paused last, or the hub's own order (for example the order in the projects index)?
