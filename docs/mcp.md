# Outside AI tools (MCP) and the feed

Claude Code, Codex, AionUI or any other MCP client can read your plan and report back to AI Center. Connect them from **Settings → Connect AI tools**, which shows the command or config for each tool and can write a small `ai-center` skill into a Claude Code profile.

## Tools

| Tool | What it does |
|---|---|
| `get_context` | Vault location, its entry point, the work protocol, current priorities, project notes, task headings |
| `get_today` | A day's calendar events (visible calendars only), planned blocks, overdue and due tasks |
| `list_tasks` | Open tasks with ids |
| `propose_task` | A task that waits in the feed until you accept it |
| `post_result` | The outcome of finished work: saved as `tasks/agent-output/<source>/<date>-<title>.md` and shown in the feed |
| `log_work` | Time spent: a log entry and a block on that day. It never completes a task |

The shared work pattern ships as `workflows/agent-work-protocol.md` in the vault; the server repeats it in its instructions.

## The feed

Home starts with **To triage**: proposed tasks (edit, pick a heading, Accept or dismiss), results grouped by source (open, add a suggested follow-up as a task, Done or dismiss) and tasks that appeared in your todo list from outside. `j` / `k` move, `Enter` takes the main action, `x` clears.

## Safety

- Results and logged time are written at once; a task reaches the todo file only on your click.
- The MCP server never touches the vault. It forwards to the running app over a socket in app data that only your user can open, so the app stays the only writer.
- With the app closed, reads fail and writes are queued in app data (`mcp-inbox.jsonl`) and applied at the next start; lines that fail go to `mcp-inbox.failed.jsonl`.
- Any program running as you could use the socket, as it could edit the vault's files directly. Nothing listens on the network.
- Logged blocks are ordinary planner blocks: the next Calendar Sync you confirm includes them.
