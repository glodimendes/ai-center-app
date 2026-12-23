# MCP tools, the feed and the assistant

Claude Code, Codex, AionUI or any other MCP client can read your plan and report back to AI Center. Connect them from **Settings → Connect AI tools**, which shows the command or config for each tool and can write a small `ai-center` skill into a Claude Code profile. To run those tools as agents inside Up.computer, see [Using Up.computer](#using-upcomputer).

## Using Up.computer

Up.computer can run your agents next to AI Center, which stays the planner. Claims about Up.computer were checked on 2026-12-22 against its desktop alpha (CLI `--help` and the text shipped in the app), not clicked through. Menus may change.

**Connect the tools.** Either way, copy what **Settings → Connect AI tools** shows:

- A Claude Code agent loads the MCP servers of its Claude profile, so set up the profile Up.computer uses as for Claude Code. The same is expected for Codex and `~/.codex/config.toml` (unverified).
- Or add it to Up.computer itself: **Settings → MCP servers → Add server**, named `ai-center`, with the command and arguments from the JSON block. That section shows only where the connected Up.computer server supports it (unverified here).

**Work protocol** for each piece of work (tool details under [Tools](#tools)):

1. `get_context`, passing the project.
2. `post_result` once at the end. Set `ref: <project>:<work-id>`, the project note's file name, `:` and an id of this piece of work, such as `Sample:login-fix`. The result then shows on that project's [dashboard](dashboard.md). The id matters: a source posts each `ref` only once, so a bare project name would block its next result.
3. `log_work` for time spent, with a `task_id` from `list_tasks` so it counts on the dashboard.
4. `propose_task` for follow-ups, with the project's `heading`. It waits for your Accept.

**Mail and calendar** actions stay in AI Center: it sends and writes only through [the executor](#the-executor), after your click. This covers AI Center's tools only. An Up.computer agent with its own mail or calendar tools, or with access to your files, is not bound by it.

**Permission mode.** New threads may default to **Full access** (commands and edits without prompts). Choose the mode for each thread: **Supervised** asks before commands and file changes, **Auto-accept edits** asks before other actions.

**Telemetry.** Up.computer shares anonymous usage data. Switch it off in **Settings → About → Share anonymous usage data**, or start it with `UPCOMPUTER_TELEMETRY_ENABLED=false` or `DO_NOT_TRACK=1` set.

**Project dashboards.** (In the Projects view.) A project may also have its own web page, `projects/<project>/dashboard.html`, which an AI session can write ([how](dashboard.md#your-own-page)). A project's own dashboard settings live in `projects/<project>/dashboard.md` in the vault ([format](dashboard.md)). For `projects/Sample.md`, that is `projects/Sample/dashboard.md`:

```markdown
---
version: 1
project: Sample
headings:
  - Sample launch
widgets:
  - next-actions
  - results
  - proposals
---
```

**Fallback.** If Up.computer doesn't work for you, use T3 Code with the same Claude Code or Codex setup (not tested with AI Center).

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

Text before a file's first heading is searched too. Retrieval recognizes Markdown headings prefixed with `#` and skips hidden entries, symbolic links and file contents larger than 1 MiB. It requires the app open and uses no model calls. Outside MCP clients and the assistant chat can use all three tools; the scheduled runs cannot.

## The feed

In Home’s **Needs your review**, `j` and `k` move between rows, `Enter` opens the focused row, and `x` dismisses a proposal that offers Dismiss.

## Home layout

Home shows Now / Next, Today, Needs your review, Updates and the footer in that order. The assistant's run status sits in the Needs your review header. **Home → ⋯ → Edit the Home layout** opens `workflows/home-layout.md` and adds an example if it is missing. Existing files still work.

| Line | Effect |
|---|---|
| `- now` | Shows the Now / Next strip with the timer in its fixed position |
| `- triage` | Kept for compatibility. Needs your review is always shown. |
| `- brief: <words> \| <title>` | Matches a brief heading. Priorities feed Focus, Temporary Inbox suggestions go to review, and other matched sections go to Updates. |
| `- source: <name> \| <title>` | Places this source's results in Updates. Results linked from pending proposals are available on their review rows. |

Titles are optional. Informational rows follow file order inside Updates. Results from other sources follow the configured rows. Pending decisions always appear in Needs your review.

## Scheduled tasks

The app's own assistant does these (below). They can instead be scheduled in an outside tool. **Settings → Connect AI tools → Scheduled tasks** has a prompt for each: the brief task calls `write_brief` (it follows `prompts/daily-brief.md` in the vault if you keep one); the triage task posts one result per email that needs you, with source `email-triage`, the thread id as `ref` and the follow-up as a suggested task. It needs an email tool in that AI tool; AI Center's Google connection is not shared with outside tools.

## Safety

- Results, briefs and logged time are written at once; a task reaches the todo file only on your click.
- The MCP server never touches the vault. It forwards to the running app over a socket in app data that only your user can open, so the app stays the only writer.
- With the app closed, reads fail and writes are queued in app data (`mcp-inbox.jsonl`) and applied at the next start; lines that fail go to `mcp-inbox.failed.jsonl`.
- Some tools drop the `env` of a server config, so the setup text starts the server through `/usr/bin/env` with the variables as arguments. A start that asks for `mcp-server.js` without them exits at once instead of opening the app; copy the config again if a tool was set up the old way.
- Any program running as you could use the socket, as it could edit the vault's files directly. Nothing listens on the network.
- Logged time shows as a block on the day in the app only: Calendar Sync leaves it out.

## Agent runs

The app starts Claude Code sessions of its own: the daily assistant's scheduled runs, the chat, and a mail triage you start with **Run mail triage only** (Home → Assistant runs). Home shows the run status and each allowed or refused tool call. Besides the tools above, a run's role can include `mail_list`, `mail_get`, `propose_mail_draft`, `calendar_targets` and `propose_calendar_bundle`. The dev app can use a made-up mailbox in the dev data folder (`mail-fixtures/*.json`, copied from `tests/sample/mail` on the first dev start), or Gmail when selected in Settings → Mail. The packaged app uses Gmail.

- **Role, token, allowlist** (`shared/roles.ts`, `electron/main/agents/sessions.ts`): a run gets a random token and its role's tool list. The MCP server started for the run reads `AI_CENTER_SESSION` and sends it with every call; the app refuses an unknown, expired or closed token and any tool outside the role, and logs each call on the run. Calls without a token behave as before, and outside tools never see the mail tools. A run never queues writes for later.
- **Mail broker** (`electron/main/mail/broker.ts`): read-only by construction. A run sees the newest 10 unread mails (id, sender, subject, date, a 200-character snippet), fixed at its first `mail_list`; `mail_get` works only for ids in that batch, returns plain text cut to 4000 characters, and a run may make 20 mail calls.
- **Runner** (`electron/main/agents/runner.ts`): `claude` with `--tools ""`, `--allowedTools` exactly the role's `mcp__ai-center__*` tools, `--strict-mcp-config` with a temporary config (mode 600) that starts the app's own server, `--permission-mode dontAsk`, `--permission-prompts none`, no settings files, no slash commands, no session saved, in an empty temp folder; the prompt goes in on stdin. The runner refuses to start without a permission mode, or with `bypassPermissions` or `auto`. The model and effort are the app's cheapest (`CONTEXT_MODELS`). A run stops after 5 minutes.
- **Init check:** mail is released only after the CLI's start event lists exactly the role's tools and no other MCP server. Otherwise the process is stopped and the run fails with the reason. The plugin list is recorded.
- **Results and tasks:** a session's `post_result` and `propose_task` have links removed (`[link removed]`), the source set to `ai-center/<role>`, and results marked `email`. Proposed tasks still wait for Accept.


## Daily assistant in the app

Settings → AI has three editable local-time slots: 07:00 (brief and mail triage), 14:00 (mail triage), and 19:00 (wrap-up and mail triage). Each has an enable switch, and the whole schedule can be paused. This schedule replaces the earlier mail-only schedule on Home. Home shows the latest status for each slot and offers the separate sign-in used by the runner.

The app must be open. Slots that passed while it was closed or more than five minutes before the app could check are skipped. One run can start at a time. A missing agent sign-in skips the slot. If mail is unavailable or Gmail prefetch fails, the morning brief and evening wrap-up run without mail. The afternoon slot records a skipped run. Home and Last Gmail triage in Settings → Mail show why mail was skipped for Gmail runs.

The morning brief uses the normal brief file. The evening run drafts a summary from recorded work and the day's plan. **Save wrap-up** on Home posts the displayed summary to the feed; it stays on Home until you save or dismiss it, also after the next evening run.

The runner uses its own Claude login in app data (**Sign in to Claude for agents** on Home).

## Notifications

Off until you enable them in **Settings → Notifications**. Three categories: deadlines within 24 hours (at most one a day), replies needing action and project updates (both from mail triage). Quiet hours and a daily limit apply. The text is fixed and short, never mail or task content. Nothing is sent to anyone else.

## Assistant chat

Open chat from Home or press ⌘J on any screen. Chat can read the plan, calendar context, tasks and the same allowed vault content as the retrieval tools. It requests a read-only Gmail snapshot only when the question calls for mail. If Gmail is disconnected or the request fails, chat can answer from the available sources. Conversation history is kept for the current session.

Chat can propose tasks, Gmail reply drafts and Google Calendar bundles. Task proposals show the title and any due date or priority separately. Review proposals in chat or on Home. A task is added only when you accept it, a reply is sent or saved to Gmail only when you click the corresponding action, and a calendar proposal is applied only when you accept all changes or a selected subset. Accepting a subset rejects the remaining changes.

## Gmail for the assistant

The app reads Gmail through Google's own Gmail MCP server (`https://gmailmcp.googleapis.com/mcp/v1`). Reading is read-only by construction:

- **The agent never sees that server.** Before a triage run, or when the chat first asks for mail, the app (not the agent) connects with the user's own OAuth client, calls `search_threads` (default `is:unread in:inbox`, at most 10) and `get_message`, and hands the result to the mail broker as a snapshot. The broker's batch, call limit, role allowlist and URL stripping are the same as for the test mailbox.
- **Three tools only.** The Gmail client refuses every tool but `search_threads`, `get_message` and `get_thread` before a request is made; the server's 23 write tools (send, reply, drafts, labels, trash, filters) are unreachable through the Gmail MCP client.
- **Minimal data.** Per mail: sender, subject, date and the plain-text body cut to 2,000 characters. No attachments, no other headers.
- **Sign-in:** the app requests `gmail.readonly`, `gmail.compose`, `calendar.events` and `calendar.calendarlist.readonly` together on the same client. Triage uses the read permission. The mail executor uses compose for user-approved sends and mailbox drafts. The executor reads Google Calendar with `calendar.events` (views and planning; `calendar_targets` answers from the app's cached calendar list) and writes with it only for the user: events they create, edit or delete by hand, time blocks they make, move, resize, remove or accept, a sync they confirmed in auto planning, and a proposed calendar bundle after their click. `calendar.calendarlist.readonly` lists the calendars. See [The executor](#the-executor).
- **Gate:** mail is not read from Gmail until Gmail is connected and you have ticked "I have turned off model training for this Claude account".
- **Disconnect Google** deletes the token file and asks Google to revoke it. To be sure, also remove access by hand: Google Account → Security → Third-party apps & services (Your connections) → select the client → Delete all connections.


## The executor

A windowless child process that alone holds the Google sign-in (`gmail-tokens.bin`, encrypted with the system Keychain). The main process receives bounded mail snapshots and calendar results over inherited private IPC, never tokens. The same IPC forwards what the user does: manual calendar changes, confirmed sync and approvals from the app's main window. Agent and MCP sessions can only propose outward actions.

Earlier versions signed in to Google Calendar separately. If their token file or client settings are still there, **Settings → Mail** offers to remove them once the shared connection answers; nothing is deleted without that click.

## Live check in the dev app

1. Follow [Google's Personal mode quick setup](https://developers.google.com/workspace/gmail/api/guides/configure-mcp-server#quick_setup_for_personal_use). Select or create a Personal-mode project for the Gmail account you want to triage. Choose **Desktop app**, confirm **Use this client for an AI-powered agent**, and enable Gmail API, Gmail MCP and Google Calendar API in the project. Copy the desktop client ID and secret. The dev app's chat does not read Gmail.
2. In the dev app, open **Settings → Mail**, choose **Gmail**, enter the client ID and secret, and click **Save**. Click **Connect or reconnect Google** (**Reconnect Google** once connected), choose the intended account, and grant all four permissions. Confirm the account address appears. Keep the credentials in the app.
3. Turn off model training for the separate agent account and tick its confirmation in **Settings → Mail**. Sign in with **Sign in to Claude for agents** on Home.
4. Leave an unread inbox message that needs a follow-up. In **Settings → AI**, unpause the daily assistant and enable the afternoon slot at an upcoming local time. Leave the dev app open through the slot. Check the run on Home and **Last Gmail triage** in **Settings → Mail**, then check the feed and review any proposed task before accepting it.

## Replies and calendar proposals

Home → **Needs your review** shows reply drafts proposed during Gmail triage or in the chat. Drafts stay in app data. Edit the recipients, subject or body, then choose **Review send** or **Review Gmail draft**. Check the mailbox and the complete text before clicking **Send email** or **Save to Gmail drafts**. If Gmail rejects a reply, it was not sent or saved and the draft keeps your edited text. If Gmail does not confirm an action, check Gmail for its outcome. The executor checks a SHA-256 hash of the complete reviewed mail action or calendar bundle before writing. Approvals expire after ten minutes and are consumed before execution. They live only in the executor process, so a restart invalidates them. AI Center records attempts in app data. To undo a change, review and approve a new action.

The assistant's runs and chat can use `calendar_targets` to read Google Calendar IDs and `propose_calendar_bundle` to submit one to ten create, move or delete changes for review on Home. Outside tools don't have these tools. Approval and execution are available from the main app window.
