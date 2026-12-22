# Project dashboards

Provisional (step 3). Open the screen with ⌘K → “Project dashboards”. It is read-only and uses no AI.

Every note directly in `projects/` is a project and gets a default dashboard; files in the folders beside those notes are their parts, not projects. To change a project's default, add `projects/<project>/dashboard.md`, a file of your own. The app only reads it: it never creates, changes or commits it, and no AI writes it for you.

```markdown
---
version: 1
project: Sample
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
| `project` | The note's file name or its `# ` title (case and punctuation may differ): the label, and the only one of the two headings to look under. One line, at most 80 characters |
| `area` | Only tasks of this area: the key of one of your areas (Settings → Areas; kept in `tasks/planner/preferences.md`) |
| `widgets` | Which widgets, in this order: `next-actions`, `deadlines`, `progress`, `time`, `results`, `proposals`, each at most once |

No other settings are accepted. A file that has no settings between `---` lines, breaks a rule, is not valid YAML or is over 16 KiB is not used: the screen says why and shows the default. A link that leads outside the vault is not read.

## What the screen shows

A project's tasks are those under a heading named like the project, at any depth: the note's file name or its `# ` title, or only the one `project` picks. A file can't reach another project's tasks: to show a heading with another name, rename the note's `# ` title. Case, bold and punctuation are ignored. Without `area`, every area counts.

| Widget | Content | In the default |
|---|---|---|
| `next-actions` | Open tasks with no open subtasks and not postponed, by priority, then deadline | yes |
| `deadlines` | Open tasks with a deadline of their own, soonest first, in the deadline's time zone; past ones are marked overdue | yes |
| `progress` | Checked tasks of all tasks, subtasks and tasks already in the archive (`tasks/archive/`) included; canceled ones count in neither | no |
| `results` | The 5 latest posted results (not dismissed) whose `ref` is the project's file name, or starts with it and `:` or `/`, or whose source is the project's name | yes |
| `time` | Time logged in the weekly files on the project's tasks, done and archived ones included, for this week and each of the 4 before it; skipped blocks don't count | yes |
| `proposals` | Proposed tasks still waiting for Accept, suggested for one of the project's headings or sent with the project's name as source; accepting stays on Home | no |

Each task list shows 10 entries. Task text appears as written. Each widget says when its data was read. The screen shows when it read the files and when the task list last changed, and reads again when the vault changes; after editing only a project file, press Refresh.
