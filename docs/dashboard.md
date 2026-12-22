# Project dashboards

Provisional (step 3). Open the screen with ⌘K → “Project dashboards”. It is read-only and uses no AI.

Every note directly in `projects/` is a project and gets a default dashboard; files in the folders beside those notes are their parts, not projects. To change a project's default, add `projects/<project>/dashboard.md`, a file of your own. The app only reads it: it never creates, changes or commits it, and no AI writes it for you.

```markdown
---
version: 1
project: Sample
headings:
  - Sample
  - Work › Sample launch
area: work
widgets:
  - next-actions
  - deadlines
---

Free notes. The app ignores everything below the settings.
```

| Setting | Value |
|---|---|
| `version` | `1` (required) |
| `project` | The label shown. One line, at most 80 characters |
| `headings` | 1 to 10 headings of your task list that hold the project's tasks, each a name (`Thesis`) or a full path (`Work › Thesis`). They replace the match by the note's name and title |
| `area` | Only tasks of this area: the key of one of your areas (Settings → Areas; kept in `tasks/planner/preferences.md`) |
| `widgets` | Which widgets, in this order: `next-actions`, `deadlines`, `progress`, `time`, `results`, `proposals`, each at most once |

No other settings are accepted. A file that has no settings between `---` lines, breaks a rule, is not valid YAML or is over 16 KiB is not used: the screen says why and shows the default. A link that leads outside the vault is not read.

## What the screen shows

A project's tasks are those under its headings, at any depth. Without `headings`, these are the headings named like the note's file name or its `# ` title; with `headings`, any headings you name. Case, bold and punctuation are ignored. Without `area`, every area counts; with it, only headings in that area.

Each heading belongs to at most one project:

- Named in one project's `headings`: that project's, also when another note's name or title matches it.
- Named in the `headings` of two or more, or matched by the name or title of two or more: shown on none of them, and each says who else claims it.
- A name in `headings` that is not in your task list gets a line saying so.

A heading under another project's heading is also shown there, as part of it.

| Widget | Content | In the default |
|---|---|---|
| `next-actions` | Open tasks with no open subtasks and not postponed, by priority, then deadline | yes |
| `deadlines` | Open tasks with a deadline of their own, soonest first, in the deadline's time zone; past ones are marked overdue | yes |
| `progress` | Checked tasks of all tasks, subtasks and tasks already in the archive (`tasks/archive/`) included; canceled ones count in neither | no |
| `results` | The 5 latest posted results (not dismissed) whose `ref` points to the project (below) | yes |
| `time` | Time logged in the weekly files on the project's tasks, done and archived ones included, for this week and each of the 4 before it; skipped blocks don't count | yes |
| `proposals` | Proposed tasks still waiting for Accept, suggested for one of the project's headings or sent with the project's name as source; accepting stays on Home | no |

Send a result with `ref: <project>:<work-id>`, where `<project>` is the note's file name. It shows on the one project with the longest file name that the `ref` equals, or starts with followed by `:` or `/`; the source doesn't count.

Each task list shows 10 entries. Task text appears as written. Each widget says when its data was read. The screen shows when it read the files and when the task list last changed, and reads again when the vault changes; after editing only a project file, press Refresh.
