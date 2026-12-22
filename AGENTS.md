# AGENTS.md: context for AI assistants working on this repo

Read this first, then `README.md` (what the app is, install, safety), `docs/planner.md` (screens, task syntax, planning rules), `docs/mcp.md` (outside AI tools, the feed, Home layout, scheduled tasks) and `ROADMAP.md` (open decisions, next steps, known limits). Codex reads this file directly; Claude Code reads it via `CLAUDE.md`.

## What this is

AI Center (formerly AI Center Planner) is a macOS Electron app: **feed → day plan → log** over the user's Markdown knowledge base ("the vault", any folder, typically an Obsidian vault under git) and their calendars (macOS Calendar by default, Google directly as an option). AI work happens in outside tools (AionUI, Claude Code, Codex), which reach the app through its MCP server; the app shows the results. Its own AI is a few one-shot features.

The UI is in English. Task text is whatever language the user writes, and it must be kept verbatim.

## State (2026-12-21)

**Handoff (2026-12-21):** the plan is now five steps (ROADMAP "Five steps"). **Step 1 (MVP) is done and installed** from the local branch `mvp`; nothing is merged to `main` or pushed: **merge and push only after step 2**, on the maintainer's OK. Rollback for this install: `backups/pre-install-2026-12-21/` in the app data folder (app data, old app zipped, vault snapshot). Install notes: `docs/mvp-install.md`.
- **Built (M1–M7, M2b, reviewed and live-checked):** vault retrieval tools on the MCP server; the assistant (Haiku) in three slots (07:00 brief + triage, 14:00 triage, 19:00 wrap-up + triage; runs without mail when Gmail fails); real Gmail through Google's Gmail MCP server; reply drafts sent or saved only by the executor after the click; Google Calendar as provider with AI-proposed bundles (≤10) applied only after the click; one Google consent (gmail.readonly, gmail.compose, calendar.events, calendar.calendarlist.readonly); opt-in notifications; rules 4/8 MVP wording applied.
- **Gotchas found live:** triage only takes UNREAD + INBOX mail that is not SENT, so a mail sent to oneself never counts; `calendar_targets` offers only writable, unprotected calendars and the user's zone (without the zone the model read times as UTC).
- **UI rework, installed 2026-12-21 late** (inserted before the rest of step 2 at the maintainer's request; `mvp` head `00b0f50`; rollback `backups/pre-install-2026-12-21-ui2/` in the app data folder). Design in `docs/design/ui-rework/` (style spec, mockups, Home memo). Green accent, light/dark with a System/Light/Dark setting, Root logo (`RootLogo`, icon from `logo-c-tile-light.svg`), area colours (`shared/areaHue.ts`, `src/lib/areaColor.ts`), KaTeX math in Markdown and task titles (`src/lib/math.ts`). Home v3 "Today first" (Now/Next → Today → Needs your review → Updates → footer; fixed order, `home-layout.md` picks the Updates rows; pure logic in `src/lib/homeReview.ts`). Assistant chat: Home bar + ⌘J everywhere (`AssistantChat.tsx`), role `chat` (Haiku, reads plus `propose_task`/`propose_mail_draft`/`propose_calendar_bundle` only, session-only memory). **Open:** chat citation clicks and chat-proposed drafts/bundles not checked live; the packaged chat prefetches Gmail on every question (make it lazy); proposal titles show raw `due:` tokens; docs (`docs/mcp.md`, README) don't describe the chat yet.
- **Step 2 in progress** (Up.computer builder queue; S1–S4 parked in Backlog until now, S1 answer: the controller forwards the user's own calendar actions to the executor over private IPC): S1 executor as a separate process with single-use, expiring, hash-bound approvals; S2 review findings; S3 cleanup and docs (this section gets shortened there); S4 live red-team run on the made-up mailbox. No mail VM (maintainer's choice). Plus fixes from daily use.
- **Step 3 research** (project management: outside tool vs built in) is in the maintainer's vault; decided at step 3.

Older handoffs below are history.

**V1, first agent run (2026-12-17, committed, not installed):** the maintainer chose "T2-lite" (no mail VM for the first pilot; Claude only for mail). The dev app runs a mail-triage agent itself: `electron/main/agents/` (runner: Claude Haiku with `--tools ""`, only the role's AI Center tools, strict MCP config, `dontAsk`, empty temp folder; a fail-closed start check on the init event before any role tool works; URL stripping), `shared/roles.ts` (role allowlists), a per-session role token checked on every call in `mcp/server.ts`/`service.ts`, a read-only mail broker (`electron/main/mail/broker.ts`, batches of at most 10, dev-only made-up mailbox from `tests/sample/mail/` with planted injection mails), and `AgentPanel` on Home. Still uses the CLI's existing login (own `CLAUDE_CONFIG_DIR` comes before the pilot). Not done: real Gmail, a live attempt at a refused call.
- **Since V1 (working tree, reviewed by the PM):** Codex one-shot and Update context switch off the user's own Codex MCP servers, apps, plugins, computer and browser use (`codex-cli.ts`; plugin tools not proven off live, so Settings warns); agents use their own Claude login in app data (`agents/login.ts`, refuse to run without it; `claude auth status` can't be trusted for this, it falls back to the default login); a dev-only red-team role (`AI_CENTER_REDTEAM=1`, unpackaged only); a schedule (`shared/schedule.ts`: pause, one run at a time via a lock file, missed slots skipped) and the first baseline measures (`shared/ratings.ts`, `ratings:` in the weekly file, Review → Baseline). Of the drafted rule 3/4/8 wording only `ratings:` (rule 3) and "Unattended and scheduled runs" (rule 8) are applied; the rest waits for the maintainer.

**Handoff (2026-12-17):** no repo code changed. In the maintainer's vault (project note and `references/ai/2026-12-14-*`, delta documents only: the plan is not rebuilt for each change):
- **T1 done:** the agent runner was tested live on made-up data in `/tmp` and cleaned up; the maintainer's own logins were unchanged. Changes it requires for the runner: Claude with built-in tools off (`--tools ""` plus an MCP allowlist), `--permission-prompt-tool stdio` (without it the host never sees a request), `--setting-sources local` and `--disable-slash-commands` (account-synced plugins and skills load otherwise); Codex with `features.apps=false` on every start (its account connectors bypass the app otherwise) and read-only mode. Codex's web search, image generation and sub-agent tools can't be removed: an accepted gap. Claude's own sub-agents run tools without a permission request, so built-in tools stay off and only `delegate_task` starts children.
- **Hard rules 3, 4, 8:** exact new wording drafted and answered by the maintainer, **not applied**: do not edit those rules until the maintainer asks (planned once the executor exists).
- **T2 (mail isolation) is an open decision:** Lima has no outgoing allowlist, so the VM would need a host proxy plus an in-VM firewall. Proposed instead, "T2-lite": no VM for the first mail pilot, Claude with built-in tools off and only a read-only mail tool, tested with planted injection emails, plus a short Codex test that decides whether Codex may do mail triage. Waiting for the maintainer's choice.
- **Next:** the T2 choice, T2, a re-plan, then slice 1 (dev app and `.dev-vault/` only). No build work before that; C2, C3, E1 stay paused.

**Handoff (2026-12-14):** no repo code changed since 2026-12-11. The restarted direction was planned in the maintainer's vault (project notes, not this repo): the final plan, version 4.2, passed review on 2026-12-13 and exists as a PDF there. It adds an agent runner, role checks on the MCP server, an executor for outward actions and a lean VM for mail; it needs new wording for hard rules 4 and 8, **not yet approved or applied: do not edit those rules until the maintainer approves the exact text and asks for the commit**. The next step is test T1 (agent runner on made-up data), a standalone script in a scratch `/tmp` folder that does not start the app or touch the repo, the real vault or the user's CLI configs. T1 preparation was started and stopped before any scaffold or login: the credential-storage check for the two CLIs with a redirected config folder is still open (a before-snapshot of the CLI config folders' modification times was saved under `/tmp`). No build work on the app until the maintainer approves. Key design choices from that plan:
- **Codex** runs over ACP (`codex-acp` or Codex's app-server).
- **Claude** runs as the unmodified Claude Code CLI started directly (`claude -p --output-format stream-json`, `--mcp-config` plus `--strict-mcp-config`, a mandatory `--permission-mode`, its own `CLAUDE_CONFIG_DIR`), the way AionUI's engine does it. It does not go through `claude-agent-acp`, which is built on the Agent SDK.
- **Roles:** a proactive assistant, a general leader and project leaders, and specialists, all as vault configuration with no project-specific code. Work is handed out only through an AI Center `delegate_task`.
- **Enforcement:** a per-session role token and allowlist on AI Center's MCP server.
- **Executor:** the only holder of the send and calendar credentials. It acts on a click on the exact action, or on a calendar bundle of at most 10 changes.
- **Mail:** Gmail is read-only for testing and the pilot.
- **Messaging:** drafts only.
- **Other models:** API, other CLI and local models come in slice 2, behind provider spend limits.
- **Pushed:** the two commits below (`a865130`, `afe091a`) and these notes were pushed at this handoff.

**Handoff (2026-12-11):** two commits since the last push, both installed: `a865130` (the MCP start fix below) and `afe091a` (vault cleanup step 1: retention limits and **Clean up now** with preview and Undo in Settings → General; Home reminder; code in `electron/main/cleanup.ts`, `shared/cleanup.ts`, `src/components/CleanupDialog.tsx`; never deletes anything with an unreadable or impossible date; the old silent 90-day prune of usage data in `metrics.ts` is unchanged). Rollback for this install: `backups/pre-install-2026-12-11/` in the app data folder. Nothing is pushed. The remaining cleanup (checked tasks, weekly logs) and removal of the unused engines are paused while the maintainer restarts the direction from a clean slate (see ROADMAP "Direction restart"); do not start new build work until the maintainer approves the structure.

**Handoff (2026-12-07, installed and committed):** the maintainer's first feedback was the installed app opening by itself. Cause (from macOS logs, inferred, not reproduced): the ChatGPT desktop app (Codex) starts the MCP server without `ELECTRON_RUN_AS_NODE`, so the binary starts the full app. Fix in the working tree (`index.ts`, `mcp/connect.ts`, `shared/feed.ts`, `tests/mcp.test.ts`, `docs/mcp.md`): a start whose arguments ask for `mcp-server.js` exits with a stderr line; the setup text now runs the server through `/usr/bin/env ELECTRON_RUN_AS_NODE=1 AI_CENTER_DATA=… <binary> <script>`; a single-instance lock per data folder (a second start focuses the window). A first version with a hidden relay process was rejected in review (its `activate` → `open -n` could start extra copies). Installed 2026-12-07 with the maintainer's OK; the maintainer's Codex config was rewritten to the new form (backup `~/.codex/config.toml.bak-2026-12-07`); Claude and AionUI configs still use the old `env` form, which works for them. Checked on the install: `initialize` + `get_today` through the new command with an empty environment, and a stray start exiting without a second app. The maintainer confirmed on 2026-12-11 that it is fixed. Rollback: `backups/pre-install-2026-12-07/` in the app data folder. Cleanup (C1–C3, decided in the vault's `decisions/2026-12-04-ai-center-vault-cleanup.md`) and removing the unused engines (E1) are next, on the AionUI team board.


**Handoff (end of the 2026-12-04 session):** everything is committed and **pushed**, and the installed app runs the latest code (`7aa30a8`). The maintainer is testing it in their daily workflow and ended the session there; **start by asking what they found**. The lists of unverified things below now apply to the installed app. On this install they were told to check: the coming week (blocks synced earlier kept as time blocks, nothing duplicated), one time block created, moved and removed against the calendar, a timer run (nothing written to a calendar), and Show done tasks in List and Board. After the install only the app start and a `get_today` over MCP (calendar events and tasks arrive) were checked. Rollback: the previous build (`0c7b386`, zipped) and its app-data JSON are in `backups/pre-install-2026-12-04/` in the app data folder.

- **Open, offered and not decided:** cleaning up done tasks (auto-archive after N days, which needs a done date on the line or from the log; or an **Archive done** button in Tasks; today only the weekly review archives); deleting the unused `agy`, `ollama` and `command` engines.
- **Waiting on the maintainer:** the scheduled morning brief (and optional email triage) in an outside tool; their Google OAuth client.
- The Show done tasks fix is covered by a test and typecheck, not looked at on screen by an assistant.

**Handoff (2026-12-04, phase 4: the agent hub is removed):** committed. The local tag `pre-hub-removal` marks the last commit that has it.
- Task views: **⋯ → Show done tasks** now applies to the list and the boards and is remembered.
- **Gone:** Chat, Agents, goals, routines, approvals, triggers, data sources, Gmail, account profiles in Settings, agent notifications and the dock badge, the built-in daily brief, `docs/agents.md`. `@agent` in quick capture is now plain text. ⌘1…⌘7 follow the sidebar.
- **Kept:** the model engines and profiles, moved to `electron/main/ai/` (`ai/cli.ts` detects `claude` and `codex` for setup; the `agy`, `ollama` and `command` engines are kept but nothing uses them now). `shared/engines.ts` holds their types. Update context, estimates, wishes and the wrap-up are unchanged; their two CLI choices are under Settings → AI in the app.
- **Left on disk, unread:** agent app data (`chats/`, `runs/`, `approvals.json`, `goals/`, `memory/`, `routines.json`, `queue.json`, `workspaces/`, `agents-org.json`, Gmail tokens), old settings keys, and the vault's `prompts/agents/` files. Nothing deletes them.
- **Brief:** Home shows `tasks/briefs/<date>.md` only if something wrote it (MCP `write_brief`). The automatic morning brief stopped with this install: it needs the scheduled task (Settings → Connect AI tools).
- Weekly structure suggestions (the last item of phase 3) were dropped to ROADMAP "Ideas" (maintainer's decision).

**Same day:**
- **Logging** (`docs/planner.md` "Logging time"): recorded time stays in the app (`shared/record.ts`: `log:` ids, `isAppOnlyLog` covers `mcp:` too), drawn with `GridItem.look: 'record'`; timer (app data `timer.json`, `components/Timer.tsx`, `NowNext.tsx`); **Log time** mode in `NewSlot`; wrap-up in words (`context/wrapup.ts`).
  - Not verified: picking a task or area in the stop dialog by hand, the timer button on a running block, month and agenda with recorded time, narrow windows, Codex for the wrap-up, anything with a connected calendar.
- **Modular feed and brief** (`docs/mcp.md`): `write_brief`, `ref` on `post_result`, Home laid out from `workflows/home-layout.md` (`shared/home.ts`; optional, not in the framework check), `SCHEDULED_TASKS` prompts in `mcp/protocol.ts`.
  - Not verified: a real scheduled task over days, a real email tool, Codex or AionUI, the Edit layout menu click, the Scheduled tasks block on screen, narrow windows.

**Calendar rework (2026-12-03):** one Calendar view with a calendar sidebar and tasks in a right panel; manual planning by default; Event and Time block slots written at once; planning on request (`PlanPanel`); task statuses, board, deadline flags; Google sign-in (all of an account's calendars, tickable; needs the user's own OAuth desktop client, none configured yet); repeating new events.
- Not verified: the final layout, calendar list and repeat picker on screen; Google sign-in; anything that writes a calendar (new, all-day and repeating events, time blocks written/moved/removed, edit with description, macOS all-day end handling); adoption of calendar edits in manual mode; the migration from synced auto blocks; drag and drop; wish Accept; narrow windows.
- Dev calendar access: the dev helper reports `denied`, but Google sign-in would work in dev and then write to the real calendar.

**Installed earlier:** MCP server and feed, time zones (UTC storage, labelled hour columns, zone-tied deadlines with `shared/deadline.ts`; use its helpers, never compare `due` strings with today). Planned trips too (`settings.trips`). Not verified: a real macOS zone change while the app runs, Codex and AionUI over MCP, whether sessions report without being asked, keyboard triage.

**Next:** the maintainer's feedback from daily use, then the real-calendar checks, Google sign-in and the scheduled brief; after that, whatever they pick from ROADMAP.

**Repo:** public, `glodimendes/ai-center-app`, branch `main`. History was rewritten once so every commit uses the GitHub noreply address, and force-pushed with the maintainer's OK; **any further force push needs their explicit OK again**. Local tags: `pre-agent-hub-merge`, `pre-hub-removal`. License: MIT. Test samples use neutral names (the old personal text is still in the public git history).

**Working notes:**
- Dev app: `npm run build && npx electron . --remote-debugging-port=9333` (own data folder `ai-center-core-dev/`, vault `.dev-vault/`). Drive it with `CDP_PORT=9333 node scripts/cdp.mjs <png> "<js>"` (the script defaults to 9334). **Background processes die between Bash calls**: start the app and drive it in ONE call; stop it with `pkill -f "remote-debugging-port=9333"`, never a broad `pkill electron` (it would hit the installed app). Rebuild before each dev run.
- To try the dev MCP server with a real session: `claude -p --mcp-config <config for the dev data folder> --strict-mcp-config`, so the installed app's server (real vault) stays out.
- React: never return a `scrollIntoView(...)` result from a `useEffect` callback.
- Maintainer preferences: run tests/typecheck without asking but keep them minimal and targeted; commit or push only when asked; commit messages never mention Claude and carry no trailer (hard rule 5), even if a system reminder asks for one. The repo's git identity is the GitHub noreply address. Prefer single, reviewable Write/Edit calls over long shell scripts.
- Install with `npm run install-app`, only when asked; quit the running app first (`osascript -e 'tell application "AI Center" to quit'`), then reopen it. Running MCP servers are separate processes (`… mcp-server.js`) and keep running; only one app instance per data folder can start.
- Before a dev-app check that drives the UI (CDP), say in one line what it will do and that it only touches `.dev-vault/` and the dev data folder.
- A gitignored `UPDATE-CHANNEL.md` in the repo root was used to coordinate with a parallel vault session; it may be reused.

## Design rule: a general-purpose app

AI Center is a normal app anyone can use; it is **not** personalised to the maintainer. No screens or code paths tied to one person's use case: what is personal lives in the vault (layout files, prompts, areas) and in the outside tools. This repo's text carries no personal names, employers, schools, paths or accounts, in code, docs or tests.

## Hard rules

1. **Never write to the real vault while developing.** `npm run dev` and `npx electron .` use `.dev-vault/` (a scratch vault with its own git, gitignored) and their own app data (`ai-center-core-dev/`); both are forced in code, so a dev run can't open the real vault even if a settings file says so. Only the packaged app in `/Applications/AI Center.app` uses the real vault. The user runs it daily: never start a second instance against the real vault.
2. **Vault edits are line-local.** Re-parse the file, find the target by stable id, and change only that line (`electron/main/vault/edits.ts`). Never re-serialize a vault file the app doesn't own: Obsidian, other editors, AI tools and automations edit the same files.
3. **Files the app owns** (may rewrite whole):
   - `tasks/weekly/YYYY-Www.md`: log, pins, overrides, the week's focus notes, its own grid hours, day-rule picks and `ratings:`.
   - `tasks/archive/done-YYYY.md`: checked tasks moved out by the weekly review; the app only appends.
   - `tasks/planner/preferences.md`: frontmatter only; the body is kept.
   - `tasks/briefs/YYYY-MM-DD.md`: the daily brief, written through MCP `write_brief`.
   - `tasks/agent-output/<source>/`: results posted through MCP.
   - Framework files (`vault/framework.ts` `TEMPLATES`): the app only *adds* a missing one (when the user chooses a folder, or on a click); it never changes an existing one.
4. **Calendar safety:**
   - Only planner-tagged events may be changed or deleted by the planner/Sync. macOS: `[planner:<id>]` in the notes, enforced inside the Swift helper too. Google: `extendedProperties.private.aiCenterPlanner`.
   - **Exception, user-approved 2026-11-09, extended 2026-12-03: what the user does by hand.** Creating an event (`Controller.createEvent` → `userInsert` → helper `user-create`), editing (title, time, days, description) or deleting one (`editEvent` / `deleteEvent` → `userUpdate` / `userRemove`; one occurrence; refuses planner events and read-only calendars). Never call these from Sync, the planner, any AI path or MCP.
   - **Time blocks in manual planning (user-approved 2026-12-03)** are written at once when the user makes, moves, resizes or removes one, or accepts a proposal (`Controller.mirror` → `blockOps` in `calendar/sync.ts`): planner-tagged, only that block's own event. A plan proposed by the planner or AI is written only after Accept.
   - **AI-proposed bundle (user-approved 2026-12-21):** a role may propose a bundle of at most 10 changes, each to one event or one occurrence. It is applied only by AI Center's executor, after the user's click on the exact bundle in the app's own window (every change shown, accepted or rejected as a whole). The executor never runs from Sync or the planner and never uses the manual-only functions above. It keeps the existing checks (planner tags, no `protectedCalendars`, no read-only calendars), stops at the first failure, shows which changes were applied, and writes an audit line per change. No agent or MCP tool can approve or execute a bundle.
   - Never write to `protectedCalendars` (the calendars the user lists in Settings, e.g. birthdays or a class timetable).
   - In auto planning, Sync only after the user confirms the diff dialog.
   - The user's calendar edits win: a moved planner event becomes a pin, a deleted one is dismissed (`Controller.adoptCalendarEdits`).
5. **Git commits never mention Claude**: no `Co-Authored-By: Claude` trailer and no "Claude" in messages. This applies to this repo, to the vault, and to the app's own `planner: …` commits, which use the user's identity. The maintainer asked for this explicitly.
6. **Commit or push only when the user asks.** The repo is public: never commit vault content, real task data, settings, tokens, calendar data or personal details (`.gitignore` covers the known paths; check `git status` before committing).
7. **Built-in AI uses the cheapest models**: `gpt-5.6-luna` (Codex) and `claude-haiku-5-5` (Claude), medium effort (`CONTEXT_MODELS` in `electron/main/ai/engines/models.ts`). Don't change them without the user asking.
8. **AI never acts without the user.** What the app's own AI proposes (estimates, plans, wrap-up entries) is written only after a click, and Update context edits are reviewed with Keep/Undo. Outside tools may post results, briefs and logged time; a task they propose waits for Accept. **No AI path or MCP tool completes a task or directly writes a calendar**. AI may propose a calendar bundle, and only the executor writes it after the user’s click. Code enforces this, never the prompt.
   - **Unattended and scheduled runs.** They use the user's own login on this Mac. Claude runs with no built-in tools. Codex runs in `read-only` mode (or `workspace-write` confined to the run's scratch folder), never full access, with `features.apps=false`. Codex still has built-in web search, image generation, sub-agents and a model-based approval reviewer that can't be removed; the user accepts this documented gap, and Codex gets only the files its brief names. Scheduled Codex runs are allowed when the user or the orchestrator agent (the general leader) schedules them, in `read-only` mode by default, with `features.apps=false` and never full access. This is enforced in code by the role token and allowlist, not by the prompt: an orchestrator can schedule only runs within the roles and modes it is itself allowed, and can never widen a role, a mode, a tool list or a file list. Children start only through AI Center's `delegate_task`.
   - **Outward actions.** Sending email, creating a mailbox draft and changing a calendar happen only through AI Center's executor (app code, never an agent), and only after the user's click on the complete exact action in the app's window (for the calendar, the exact bundle, rule 4). A failure or retry never replays an action. No exceptions by category.
   - **Mail.** Gmail is read and triaged by the assistant role; replies are drafted in AI Center and sent or saved as a mailbox draft only through the executor. Messaging apps: not in scope.
   - **Proactive notifications** are app-internal, set by the user's rules (quiet hours, daily cap, categories), and never sent to anyone else.
9. The Update context prompt reads the vault's own rules files (`workflows/context-maintenance.md`, `workflows/assistant-file-update-rules.md`) when present; follow them for any vault content change.
10. **Don't design the "Braindump feature"** until the maintainer specifies it (see ROADMAP).

## Where AI is used (and where it is not)

- **Outside tools through MCP** (`docs/mcp.md`): results (`post_result`), briefs (`write_brief`) and logged time (`log_work`) are written at once by the app; a proposed task (`propose_task`) waits in app data `proposals.json` until the user clicks Accept. The server process never writes the vault.
- **Update context** (⌘U, `electron/main/context/agent.ts`)
  - **How:** runs `codex exec -m gpt-5.6-luna` (default) or `claude -p --model claude-haiku-5-5`, inside the vault. Its short prompt points to the vault's `AGENTS.md` and both rules files rather than copying them; it also says to edit `daily-todos.md` one line at a time and never touch the app-owned folders. Claude is limited to file tools; Codex has no flag to disable its shell, so it runs in its `workspace-write` sandbox (writes confined to the vault, no network).
  - **Review:** the vault's text files are snapshotted first, then the user sees a per-file diff and chooses **Keep** (one commit) or **Undo**. Cancel, an error or quitting undoes it too. Undo reverts only the AI's own lines (`context/revert.ts`), so anything written to the same files since survives; a file where that can't be done with certainty is left as is and named in the toast. While a run is going, the app's own background writes wait (calendar-edit adoption, quick capture).
- **One-shot questions** (`electron/main/context/ask.ts`): by default `claude -p --model claude-haiku-5-5 --tools '' --strict-mcp-config`, so the model sees only the prompt text and can't read or change anything; it answers JSON. Settings → AI in the app (`askEngine`) can switch them to Codex (`codex exec -m gpt-5.6-luna -s read-only` from an empty temp folder: no writes, no network, but its shell can't be turned off). Used for **Suggest estimates** (Tasks view), **wishes** (the calendar's Plan panel) and the **wrap-up in your own words** (`context/wrapup.ts`, validated in code). Results are shown for approval; nothing is written without a click.
- **Everything else is deterministic code, not AI:** planning, re-planning, Home, sync diff, logging, budgets.

## Architecture

```
electron/main/
  index.ts              windows, ⌘⇧Space quick capture, IPC dispatch (ipcMain 'api' → Controller method, only names in API_METHODS)
  controller.ts         implements Api (shared/api.ts): vault, calendar provider, plan cache, applying calendar
                        edits, block editing, recorded time and the timer; delegates Update context to context/session.ts
  settings.ts           userData/settings.json (vault path, autoCommit, calendarProvider, OAuth client, contextEngine,
                        askEngine, hiddenCalendars, eventAvailability)
  vault/                parser.ts (tasks, inbox), tokens.ts (~2h, due:/by 31/10, !high, @spread/@asap, repeat:, postpone:, 3x/week),
                        edits.ts (line patches, takeDone for the archive), service.ts (read/write/watch, brief files, results, overrides,
                        archive, week picks/grid/notes/wishes), git.ts (batched, serialized commits with retry),
                        preferences.ts (defaults + frontmatter, migrations, dayRules), weekly.ts (log/pins/overrides/holds/notes),
                        framework.ts (shipped templates, the missing-files check), starter.ts (new vault; the controller gives it its own git history via git.ts initRepo)
  scheduler/plan.ts     pure planner (docs/planner.md "Planning rules"); variants.ts: Re-plan strategies + metrics;
                        cadence.ts: planning day (04:00 rollover) and full-vs-incremental decision; habits.ts: `3x/week`
                        → per-week sessions (ids `<task>@<week>#n`, mapped back before plan() returns); wish.ts: "Plan with
                        a wish" prompt, validation, and writing it into week overrides; day rules live inside plan.ts
  calendar/             provider.ts (interface), macos.ts (→ native/calendar-helper, Swift/EventKit),
                        google.ts (OAuth loopback), sync.ts (pure diff), adopt.ts (pure: which calendar edits win)
  mcp/                  outside AI tools: stdio server → socket → app (the only writer); feed proposals and results
  ai/                   no Electron/UI imports: engines/ (types, process: spawn+stream+timeout+profile env, claude-cli,
                        codex-cli, agy, ollama, command, models), profiles.ts (each CLI's own login), cli.ts (which CLIs are installed)
  context/              wrapup.ts (the wrap-up in the user's words: prompt, validation), agent.ts (Update context run + vault snapshot), session.ts (Update context: snapshot, diff, Keep/Undo),
                        revert.ts (undo only the AI's lines),
                        ask.ts (one-shot Haiku question, no tools, JSON answer: estimates, wishes)
electron/preload/       window.api.call / onState / onProgress
native/calendar-helper/ main.swift → resources/calendar-helper (npm run build:helper; bundled via electron-builder.yml)
shared/                 appearance.ts, areaHue.ts (appearance and area palette), zones.ts, deadline.ts (time zones), feed.ts (MCP feed types), home.ts (Home layout), record.ts (recorded time),
                        types.ts, api.ts (renderer↔main contract), engines.ts (engine types), time.ts, paths.ts (every vault path),
                        categories.ts (heading → area, NO_AREA), repeat.ts (repeat rules: next occurrence, earliest plannable day)
src/                    React 19 + Tailwind 4 + zustand
  views/                Brief (Home), Calendar (day, 3 days, week, month, agenda), Tasks, Alerts, Inbox, Docs, Review,
                        Settings (+ settings/*: areas, strategy, heading map, DayRules, time zones, Connect AI tools), Capture
  components/           TimeGrid (own grid: drag, resize, draw), MonthGrid, Agenda, MiniMonth, TaskPane, DueFlag,
                        CalendarFilter (CalendarList), NewSlot (event | time block), PlanPanel (planning on request and
                        its conversation), BlockPanel (+ block-panel/: event editing, block tools), TaskRow, TaskBoard,
                        RepeatPicker, SyncDialog, DocEditor (Milkdown), WeeklyReview (Review → "Review & plan the week"),
                        Shutdown (Calendar → Wrap up), EstimateSuggestions (Tasks), Feed, NowNext, Timer, ContextUpdate, Setup (first
                        run), SetupPanel (vault check, Home checklist), ui (Button, Header,
                        Modal, Popover in a portal, useEscape)
  lib/                  markdown.tsx + mdparse.ts + math.ts (Markdown and KaTeX), areaColor.ts (area and calendar colours), calendar.ts (ranges, due flags, what a preview adds),
                        taskGroups.ts (statuses, board), greeting.ts, util.ts, taskSort.ts
tests/                  vitest: vault, scheduler, sync, calendar, context, inbox, mcp, engines, record, home, zones, markdown. sample/ = synthetic
                        files (committed); fixtures/ = copies of real vault files (gitignored, optional: their tests skip when absent)
scripts/cdp.mjs         screenshot / eval in the running app over the DevTools protocol (`CDP_PORT`, default 9333)
scripts/make-icon.swift Root SVG tile → build/icon.png/.icns (npm run build:icon; electron-builder picks up build/icon.icns)
scripts/sign-app.sh     signs the packaged app with a local certificate (see "Packaging")
```

Data flow: the main process computes `AppState` (vault + calendar + plan + feed + timer) and pushes it on every change (`state` channel). The renderer calls `api.<method>()` and never touches files. To add a call, put the method in `shared/api.ts` (and `API_METHODS`) and implement it on `Controller`; the preload proxy needs no change.

**App data** (`~/Library/Application Support/AI Center Planner/`, kept from before the rename; dev: `ai-center-core-dev/`; both set in `electron/main/index.ts`; dev always uses `.dev-vault` even if a settings file says otherwise):
- `settings.json`
- `plan-cache.json`: last plan, so blocks stay stable across restarts.
- `sync-state.json`: what was synced, plus dismissals from calendar deletions.
- `seen-tasks.json`: task ids the app created or the user reviewed; any other open task is "new in your todo list" (Inbox). Seeded with everything on first run.
- `google-tokens.bin`: Keychain-encrypted.
- `metrics/` (usage log), `timer.json`.
- MCP: `proposals.json`, `mcp.sock`, `mcp-inbox.jsonl` (writes made while the app was closed).

## Conventions

- TypeScript strict, matching the existing style: no semicolons, single quotes, 2 spaces, long lines, terse comments that explain *why*. There is no Prettier config: **don't run Prettier with defaults** (it rewrites whole files with semicolons and double quotes). Edit by hand.
- Inside the app times are the computer's wall clock: `YYYY-MM-DDTHH:mm:00` from `localISO` (which adds an offset only in the second pass of a repeated daylight-saving hour). Storage is UTC (weekly YAML), converted at the edges with `shared/zones.ts` (`toWall`, `toUtc`); calendar events are converted as they arrive. Compare via `Date`. A weekly file with zone-less times keeps that form until the user converts it (Settings → General). Tests run with `TZ=Europe/Zurich` (`vitest.config.ts`). Never `new Date('YYYY-MM-DD')` (it parses as UTC): use `parseDate` from `shared/time.ts`.
- Vault paths only come from `shared/paths.ts`; never write a folder or file name as a literal elsewhere. Prompts the app sends point to vault files rather than pasting them, and stay short.
- Our own UI primitives (`components/ui.tsx`); no component libraries. The docs editor is Milkdown Crepe.
- New planner rules: add the field to `Preferences` (types + `DEFAULT_PREFERENCES` + `parsePreferences` merge), a Settings control, a test, and a line in docs/planner.md "Planning rules".
- Test files that import code from `src/` must import `.ts` modules (the node tsconfig has no JSX): put pure logic in `.ts` files (like `mdparse.ts`) and keep `.tsx` for rendering.

## Verify your changes

```bash
npm test              # 242 tests (fixed zone, see vitest.config.ts); must stay green (2 skip on a fresh clone without tests/fixtures/)
npm run typecheck
npm run build && npx electron . --remote-debugging-port=9333 &   # runs against .dev-vault
node scripts/cdp.mjs /tmp/shot.png "document.body.innerText.slice(0,300)"   # screenshot + eval in renderer
#   main-process calls from the renderer: window.api.call('<method>', ...args)
cd .dev-vault && git status && git log --oneline | head   # confirm exactly what the app wrote
npm run install-app   # build helper + package + sign + copy to /Applications (real vault at runtime; ask the user to restart the app)
npm run sign          # scripts/sign-app.sh: signs dist with a local certificate so macOS keeps Calendar access
                      #   across rebuilds. Warns and exits 0 if the certificate is missing.
```

macOS `screencapture` is blocked in agent sandboxes; use `scripts/cdp.mjs`. The calendar permission prompt needs the user's click: test calendar features in the packaged app with the user. CDP can't drive HTML5 drag and drop.

## Feature notes and gotchas

Engineering knowledge worth keeping from earlier work, without the session history.

- **Subtasks inherit timing.** A subtask without its own `due:` / `@spread` / `@asap` takes its nearest ancestor's, flagged `dueFromParent` / `timingFromParent` (never written to the line; repeating tasks and habits keep their own `due`). The planner shares one even daily amount between spread leaf subtasks under the same root task (`shares` in `plan.ts`), filled in queue order. Tasks under a heading mapped to no area only get leftover time, where spread doesn't apply.
- **Checking off a repeating task.** Task ids are `file|heading|title#n` (n counts same-titled tasks in order), so the next occurrence must not be inserted above the checked line or it would take over its id. `patchTask` (`vault/edits.ts`) inserts it below the task's subtree; unchecking right after removes that copy again, only if it is still byte-identical to what check-off wrote. The new copy is marked seen (`onOwnTaskIds`) so it isn't "new in your todo list".
- **Skipping one occurrence.** In Today the trash on a repeating task calls `Controller.skipOccurrence` (moves `due:` to `nextOccurrence`, clears `postpone:`, never writes `[x]` or a log entry); the Tasks view still deletes the series. `nextOccurrence` is a *catch-up* repeater (org-mode `++`); counting from the completion date is a ROADMAP idea.
- **Single-day sync.** `buildSyncDiff(..., day?)` narrows the window to one local day, `syncPreview(day?)` passes it, `syncApply` is unchanged. A day diff only touches planner events inside that day. Build the window with `parseDate(day)`; a test fails if someone reintroduces `new Date(day)`.
- **macOS Calendar pulls web edits.** EventKit reads the local Calendar database, which may not fetch from Google until Calendar.app runs. The helper command `refresh [seconds]` calls `refreshSourcesIfNecessary()` and waits for `EKEventStoreChanged`; `Controller.pullRemote` runs it after each refresh (focus, 10-minute timer, at most every 30 s) and `syncPreview` awaits it. The dev helper has no Calendar access, so this is only typechecked there.
- **Drag to reorder** in Tasks: `reorderTask` (`vault/edits.ts`) moves only the dragged task's subtree before/after the target, refusing moves across a different parent or section. `TaskRow` takes `onReorder` (only Tasks passes it) and `skipRepeats` (only Today passes it).
- **Small windows:** min window 640×480; container queries on `<main>`; icon sidebar under 900 px (84 px wide; the macOS window buttons are pinned at x 12 via `trafficLightPosition`, so change both together); Today's list is a drawer and BlockPanel an overlay when narrow; popovers render in a portal and flip.
- **Data safety:** Update context undo reverts only the AI's lines; an offline calendar doesn't dismiss synced blocks; IPC only accepts `API_METHODS`; git commits are serialized with retry and a visible error.
- **Priorities:** `!urgent` > `!high` > medium > low; the flag chip cycles them and updates at once in the UI. Block panel checkboxes save immediately (task done and, once the block has started, the block log).
- **Packaging and signing:** the bundle is signed by `scripts/sign-app.sh` (nested code bottom-up, then the bundle) with a self-signed Code Signing certificate in the login keychain (default name "AI Center Dev", override with `AI_CENTER_SIGN_IDENTITY`). Without a stable identity the code hash changes on every build and macOS asks for Calendar access again. It signs with the certificate's SHA-1 hash, not its name (a self-signed root is hidden from `security find-identity -v`). A missing certificate warns and exits 0; an expired one fails the build. Changing the identity resets the macOS permission once. Not an Apple Developer ID, so first launch may need right-click → Open.
- **Codex for one-shot questions** (`Settings.askEngine`): runs read-only from an empty temp dir and reads `-o last.txt`; UI texts name the chosen engine via `askerName` (`src/lib/util.ts`).
