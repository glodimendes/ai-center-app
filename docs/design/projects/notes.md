# Projects view: design notes (P-UI1)

Status: mockup for review, 2026-12-22. File: `projects-view.html` (open it in a browser; the bar at the top switches theme, width, layout variant, dashboard source and workspace stage; it is not part of the design). All data is made up. These choices are assumptions until the maintainer uses the view.

## What it shows

- **Left:** the project list. Variant **A**: the app's 84px icon rail plus a 240px project column (title "Projects", Active / Archived). Variant **B**: no extra column; the projects are a "Projects" section in the app's own 216px sidebar. Each row: area-hue dot, name, open-task count (plain grey). Selected row: the existing `accent-btn` fill.
- **Top bar (52px):** segmented tabs **Dashboard | Workspace** on the left, actions on the right. Dashboard: **Own page | Default** (only when the project has `dashboard.html`), "Read 14:05", Refresh. Workspace: "Open in Up.computer", side-panel toggle (pressed state = panel open).
- **Dashboard, default:** the project title with its area, then two charts (time logged per week as a line with a soft area; progress as a donut Done / Open / Overdue with a legend that has the numbers), then three cards (Next actions, Deadlines, Latest results), then one line: proposals waiting ("Review in Home") and "Data as of … · read-only". Every block has an empty state (pick Reading Circle).
- **Dashboard, own page:** the same title, then a thin fixed label "Your own page: `projects/<project>/dashboard.html`. Nothing here can approve, send or change anything." above a sandboxed frame (`sandbox=""`, no scripts in the mockup). The page keeps its own colours in dark mode: it is the user's.
- **Workspace:** a centred 46rem chat lane, a floating composer at the bottom (16px radius, soft shadow, attach, agent picker, round send), and a 280px right panel with Tasks / Files / Results. **Stage 1** shows a calm placeholder over the empty lane ("Coming in stage 2", "Chat for <project> isn't connected yet", one "Open in Up.computer" button) and a disabled composer; the side panel already works, because it uses data the app has. **Stage 2 look** shows a short made-up conversation with an inline result card.
- **640px:** the project list collapses to a picker button left of the tabs (a menu with the same rows); the charts and cards stack; the side panel becomes a sheet over the chat with a scrim (Escape or the scrim closes it).

## Key choices

1. Up.computer patterns taken (read from its installed app, read-only): 52px top bar, a 240–250px source list with 30px rows and 8px radius, a centred chat lane of 46rem, a floating rounded composer with a soft shadow, a right panel of about 280px that pushes the chat, quiet segmented tabs. Not taken: its name as a brand, logo, icons, fonts, its zinc palette or its white selected row.
2. AI Center's identity stays: its tokens, system font, green accent for selection and primary actions, area hues as dots.
3. Dashboard is read-only, as today: no checkboxes on the dashboard. The side panel's task circles are display-only in the mockup too (see question 4).
4. The own page replaces only the area under the title, so the project name, tabs and the safety label never come from the user's page.
5. The chart uses one hue (accent); the donut uses accent, a neutral grey and danger, always with words and numbers, so colour is never the only signal.

## Tokens

Used from `src/styles.css`: `bg`, `window`, `panel`, `panel-side`, `raised`, `sidebar`, `sunken`, `seg`, `line`, `line-strong`, `ink`, `muted`, `faint`, `accent`, `accent-soft`, `accent-btn`, `danger`, `warn`, `ok`, `hover`, `shadow-xs/sm/pop`, `area-*`.

Proposed (new):

| Token | Light | Dark | Use |
|---|---|---|---|
| `--size-topbar` | 52px | same | top bar (matches `Header`) |
| `--size-projects` | 240px | same | project column (variant A) |
| `--size-chat-lane` | 46rem | same | chat and composer width |
| `--size-side-panel` | 280px | same | workspace right panel |
| `--radius-composer` | 16px | same | composer |
| `--shadow-composer` | `0 0 0 .5px rgb(0 0 0/9%), 0 4px 14px rgb(0 0 0/6%)` | `0 0 0 .5px rgb(255 255 255/10%), 0 4px 14px rgb(0 0 0/40%)` | composer |
| `--chart-fill` | accent at 12% | same formula | area under the line |
| `--chart-grid` | `#ededf0` (= `--color-grid`) | `#303033` | chart gridlines; can reuse `--color-grid` |
| `--page-label` | sunken 70% into window | same formula | own-page label strip |

## Open questions

1. **Layout: A (icon rail + project column) or B (projects inside the app sidebar)?** A matches the sketch; B saves a column and keeps the app's full navigation.
2. In the Workspace, should the side panel be **open by default**? The mockup opens it on wide windows (it is useful in stage 1) and closes it at 640px.
3. Charts: are "time logged per week" (8 weeks) and "Done / Open / Overdue" the right two, or should the donut show progress toward a milestone?
4. May the side panel's task list check tasks off (a user click, like Tasks view), or stay read-only like the dashboard?
5. Is "Open in Up.computer" the right wording and target (the project's threads), and should it be shown when Up.computer isn't installed?
6. Where do archived projects come from (a frontmatter flag, a folder)? The mockup shows an empty "Archived" group only in variant A.
