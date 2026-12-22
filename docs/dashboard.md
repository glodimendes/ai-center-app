# Project dashboard specs

Provisional (step 3). The app can read and check a spec; no screen shows it yet.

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
