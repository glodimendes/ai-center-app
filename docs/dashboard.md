# Project dashboard specs

Provisional (step 3). Open the screen with ⌘K → “Project dashboards”. It is read-only and uses no AI.

A spec is an optional file of your own, `projects/dashboards/<project>.yaml`. The app only reads it: it never creates, changes or commits it, and no AI writes it for you.

```yaml
version: 1
project: Thesis
area: work
widgets:
  - next-actions
  - deadlines
  - progress
```

| Setting | Value |
|---|---|
| `version` | `1` |
| `project` | The label: one line, at most 80 characters |
| `area` | The key of one of your areas (Settings → Areas; kept in `tasks/planner/preferences.md`) |
| `widgets` | One or more of `next-actions`, `deadlines`, `progress`, `time`, `results`, `proposals`, each once |

All four settings are required and no others are accepted. A file that breaks a rule, is not valid YAML or is over 16 KiB is refused as a whole. The project id (the file name) starts with a letter or digit, has at most 64 characters and no path separators. A link that leads outside the vault is not read.

## What the screen shows

A project's tasks are the open tasks in its `area` that sit under a heading named like `project` (case and bold ignored), at any depth.

| Widget | Content |
|---|---|
| `next-actions` | Tasks with no open subtasks and not postponed, by priority, then deadline |
| `deadlines` | Tasks with a deadline of their own, soonest first, in the deadline's time zone; past ones are marked overdue |

Each list shows 10 tasks. Task text appears as written. The other widgets are accepted but not shown yet. A spec that fails a check is listed with the reason. The screen shows when it read the files and when the task list last changed, and reads again when the vault changes; after editing only a spec, press Refresh.
