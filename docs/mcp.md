# Outside AI tools (MCP) and the feed

Claude Code, Codex, AionUI or any other MCP client can read your plan and report back to AI Center. Connect them from **Settings → Connect AI tools**, which shows the command or config for each tool and can write a small `ai-center` skill into a Claude Code profile.

## Tools

| Tool | What it does |
|---|---|
| `get_context` | Vault location, its entry point, the work protocol, current priorities, project notes, task headings |
| `vault_map` | Markdown paths, headings and routing headers (`Hub:` and `Open when:`), optionally within a folder |
| `read_section` | One section by vault-relative path and exact heading |
| `search_vault` | Keyword matches ranked by section, with paths, heading lines and snippets |
| `get_today` | A day's calendar events (visible calendars only), planned blocks, overdue and due tasks |
| `list_tasks` | Open tasks with ids |
| `propose_task` | A task that waits in the feed until you accept it |
| `post_result` | The outcome of finished work: saved as `tasks/agent-output/<source>/<date>-<title>.md` and shown in the feed. With a `ref` (an id of what it is about), a source posts it only once, even after you cleared it |
| `write_brief` | A day's brief, written to `tasks/briefs/<date>.md` (replacing that day's; git keeps the earlier one) and shown on Home |
| `log_work` | Time spent: a log entry and a block on that day. It never completes a task |

The shared work pattern ships as `workflows/agent-work-protocol.md` in the vault; the server repeats it in its instructions.

## Vault retrieval

Start with `vault_map` (optional `folder`, `offset`, `limit`). It returns up to 20 files per page and up to 20 headings per file, with heading levels and 1-based line numbers. Pass `nextOffset` to get the next page. Long fields and heading lists are flagged as truncated.

Pass a file's `path` and the exact `heading` text to `read_section`. For repeated headings or a shortened heading from the map, also pass its `line`. The response includes the heading and its subsections, ending before the next heading of equal or higher level. It returns up to 8,000 characters and flags truncation.

Use `search_vault` with a keyword `query` of up to 200 characters. Case-insensitive matching requires all keywords in the same heading or its direct body, or across both. SQLite FTS5 ranks matches by BM25 with extra weight on headings. The tool returns 10 results by default (at most 20), each with a snippet of up to 300 characters. The app rebuilds a temporary index in app data on each search and removes it afterward.

Retrieval recognizes Markdown headings prefixed with `#` and skips hidden entries, symbolic links and file contents larger than 1 MiB. It requires the app open and uses no model calls. Outside MCP clients can use all three tools. Neither mail-triage role has access.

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

## Agent runs (preview)

The app can start a Claude Code session of its own for a role. Home shows a "Mail triage (test mailbox)" panel with Run and Cancel, the run's status and every tool call it made, allowed or refused. It works only in the dev app, on a made-up mailbox in the dev data folder (`mail-fixtures/*.json`, copied from `tests/sample/mail` on the first dev start). The packaged app answers "No mailbox connected".

- **Role, token, allowlist** (`shared/roles.ts`, `electron/main/agents/sessions.ts`): a run gets a random token and its role's tool list. The MCP server started for the run reads `AI_CENTER_SESSION` and sends it with every call; the app refuses an unknown, expired or closed token and any tool outside the role, and logs each call on the run. Calls without a token behave as before, and outside tools never see the mail tools (`mail_list`, `mail_get`). A run never queues writes for later.
- **Mail broker** (`electron/main/mail/broker.ts`): read-only by construction. A run sees the newest 10 unread mails (id, sender, subject, date, a 200-character snippet), fixed at its first `mail_list`; `mail_get` works only for ids in that batch, returns plain text cut to 4000 characters, and a run may make 20 mail calls.
- **Runner** (`electron/main/agents/runner.ts`): `claude` with `--tools ""`, `--allowedTools` exactly the role's `mcp__ai-center__*` tools, `--strict-mcp-config` with a temporary config (mode 600) that starts the app's own server, `--permission-mode dontAsk`, `--permission-prompts none`, no settings files, no slash commands, no session saved, in an empty temp folder; the prompt goes in on stdin. The runner refuses to start without a permission mode, or with `bypassPermissions` or `auto`. The model and effort are the app's cheapest (`CONTEXT_MODELS`). A run stops after 5 minutes.
- **Init check:** mail is released only after the CLI's start event lists exactly the role's tools and no other MCP server. Otherwise the process is stopped and the run fails with the reason. The plugin list is recorded.
- **Results and tasks:** a session's `post_result` and `propose_task` have links removed (`[link removed]`), the source set to `ai-center/<role>`, and results marked `email`. Proposed tasks still wait for Accept.
- **Not done yet:** a real mailbox (Gmail), the run's own Claude login folder (it uses the CLI's existing login), schedules, pause, duplicate-run protection, de-duplicating a task proposed again by a later run, and roles defined in the vault.

## Daily assistant in the app

Settings → AI has three editable local-time slots: 07:00 (brief and mail triage), 14:00 (mail triage), and 19:00 (wrap-up and mail triage). Each has an enable switch, and the whole schedule can be paused. This schedule replaces the earlier mail-only schedule on Home. Home shows the latest status for each slot and offers the separate sign-in used by the runner.

The app must be open. Slots that passed while it was closed or more than five minutes before the app could check are skipped. One run can start at a time. A missing agent sign-in skips the slot. If mail is unavailable before startup, the morning brief and evening wrap-up can still run.

The morning brief uses the normal brief file. The evening run drafts a summary from recorded work and the day's plan. Save wrap-up on Home posts the displayed summary to the feed.

## Gmail for the mail-triage agent

The mail-triage agent can read Gmail through Google's own Gmail MCP server (`https://gmailmcp.googleapis.com/mcp/v1`). It is read-only by construction:

- **The agent never sees that server.** Before a run starts, the app (not the agent) connects with the user's own OAuth client, calls `search_threads` (default `is:unread in:inbox`, at most 10) and `get_message`, and hands the result to the mail broker as a snapshot. The broker's batch, call limit, role allowlist and URL stripping are the same as for the test mailbox.
- **Three tools only.** The Gmail client refuses every tool but `search_threads`, `get_message` and `get_thread` before a request is made; the server's 23 write tools (send, reply, drafts, labels, trash, filters) are unreachable from the app.
- **Minimal data.** Per mail: sender, subject, date and the plain-text body cut to 2,000 characters. No attachments, no other headers.
- **Sign-in** (Settings → Mail): your own Personal-mode OAuth client (Desktop app, "Use this client for an AI-powered agent"), only the `gmail.readonly` scope, tokens in `gmail-tokens.bin` in the app data folder (encrypted with the system keychain). The calendar's Google client and tokens are separate and never reused.
- **Gate:** a mail run on Gmail does not start until Gmail is connected and you have ticked "I have turned off model training for this Claude account".
- **Disconnect Gmail** deletes the token file and asks Google to revoke it. To be sure, also remove access by hand: Google Account → Security → Third-party apps & services (Your connections) → select the client → Delete all connections.
