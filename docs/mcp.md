# Outside AI tools (MCP) and the feed

Claude Code, Codex, AionUI or any other MCP client can read your plan and report back to AI Center. Connect them from **Settings → Connect AI tools**, which shows the command or config for each tool and can write a small `ai-center` skill into a Claude Code profile.

## Tools

| Tool | What it does |
|---|---|
| `get_context` | Vault location, its entry point, the work protocol, current priorities, project notes, task headings |
| `get_today` | A day's calendar events (visible calendars only), planned blocks, overdue and due tasks |
| `list_tasks` | Open tasks with ids |
| `propose_task` | A task that waits in the feed until you accept it |
| `post_result` | The outcome of finished work: saved as `tasks/agent-output/<source>/<date>-<title>.md` and shown in the feed. With a `ref` (an id of what it is about), a source posts it only once, even after you cleared it |
| `write_brief` | A day's brief, written to `tasks/briefs/<date>.md` (replacing that day's; git keeps the earlier one) and shown on Home |
| `log_work` | Time spent: a log entry and a block on that day. It never completes a task |

The shared work pattern ships as `workflows/agent-work-protocol.md` in the vault; the server repeats it in its instructions.

## The feed

Home starts with **To triage**: proposed tasks (edit, pick a heading, Accept or dismiss), results grouped by source (open, add a suggested follow-up as a task, Done or dismiss) and tasks that appeared in your todo list from outside. `j` / `k` move, `Enter` takes the main action, `x` clears.

## Home layout

Home's sections can be laid out from `workflows/home-layout.md` (**Home → ⋯ → Edit the Home layout** adds the file; without it the default is used). One list line per section, top to bottom:

| Line | Section |
|---|---|
| `- now` | The Now / next strip with the timer |
| `- triage` | The triage list (added at the top if you leave it out) |
| `- brief: <words> \| <title>` | The section of today's brief whose heading contains the words |
| `- source: <name> \| <title>` | One source's results in a card of their own, taken out of the triage list; hidden while it has none |

The title is optional. Narrow cards that follow each other share a row. `j` / `k` work in the triage list only.

## Scheduled tasks

The daily brief and email triage can be scheduled in an outside tool instead of the app. **Settings → Connect AI tools → Scheduled tasks** has a prompt for each: the brief task calls `write_brief` (it follows `prompts/daily-brief.md` in the vault if you keep one); the triage task posts one result per email that needs you, with source `email-triage`, the thread id as `ref` and the follow-up as a suggested task. It needs an email tool in that AI tool, and AI Center never reads or sends email for it.

## Safety

- Results, briefs and logged time are written at once; a task reaches the todo file only on your click.
- The MCP server never touches the vault. It forwards to the running app over a socket in app data that only your user can open, so the app stays the only writer.
- With the app closed, reads fail and writes are queued in app data (`mcp-inbox.jsonl`) and applied at the next start; lines that fail go to `mcp-inbox.failed.jsonl`.
- Some tools drop the `env` of a server config, so the setup text starts the server through `/usr/bin/env` with the variables as arguments. A start that asks for `mcp-server.js` without them exits at once instead of opening the app; copy the config again if a tool was set up the old way.
- Any program running as you could use the socket, as it could edit the vault's files directly. Nothing listens on the network.
- Logged time shows as a block on the day in the app only: Calendar Sync leaves it out.
