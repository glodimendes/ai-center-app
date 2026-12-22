# AGENTS.md: context for AI assistants working on this repo

Read this first, then `README.md` (what the app is, install, safety), `docs/planner.md` (screens, task syntax, planning rules), `docs/mcp.md` (MCP tools, the feed, Home layout, the in-app assistant, Gmail and the executor) and `ROADMAP.md` (the plan, open decisions, known limits). Codex reads this file directly; Claude Code reads it via `CLAUDE.md`.

## What this is

AI Center (formerly AI Center Planner) is a macOS Electron app: **feed → day plan → log** over the user's Markdown knowledge base ("the vault", any folder, typically an Obsidian vault under git) and their calendars (Google directly by default for a new setup, or macOS Calendar). The app runs its own assistant (scheduled runs and a chat, both Claude Code with only AI Center's tools) and a few one-shot AI features; outside tools (AionUI, Claude Code, Codex) reach it through its MCP server.

The UI is in English. Task text is whatever language the user writes, and it must be kept verbatim.

## Current state (2026-12-21)

The plan has five steps (`ROADMAP.md`); older handoffs are in `docs/history.md`.

- **Step 1 (MVP) is done and installed** from the local branch `mvp`: the assistant's three daily runs, Gmail triage, reply drafts, Google Calendar with proposals, notifications, vault retrieval tools, and after it a UI rework, Home v3 and the assistant chat.
- **Step 2 (stable and secured) is in progress** on `mvp`: done are the separate executor process with single-use, expiring, hash-bound approvals, the review findings, the cleanup of settings and docs, and a live red-team run on the made-up mailbox (`docs/security/redteam-2026-12.md`). The step 2 changes are not installed.
- **Nothing is merged to `main` or pushed** until step 2 is done and the maintainer says so.
- **Not checked live:** chat citation clicks, chat-proposed drafts and calendar bundles, and the older calendar and view checks listed in `ROADMAP.md` ("Next").
- **Rollback** for each install is in `backups/` in the app data folder; upgrade and rollback notes are in `docs/mvp-install.md`.

**Repo:** public, `glodimendes/ai-center-app`, branch `main`. History was rewritten once so every commit uses the GitHub noreply address, and force-pushed with the maintainer's OK; **any further force push needs their explicit OK again**. Local tags: `pre-agent-hub-merge`, `pre-hub-removal` (the last commit with the removed agent hub). License: MIT. Test samples use neutral names (the old personal text is still in the public git history).

**Working notes:**
- Dev app: `npm run build && npx electron . --remote-debugging-port=9333` (own data folder `ai-center-core-dev/`, vault `.dev-vault/`). Drive it with `CDP_PORT=9333 node scripts/cdp.mjs <png> "<js>"` (the script defaults to 9334). **Background processes die between Bash calls**: start the app and drive it in ONE call; stop it with `pkill -f "remote-debugging-port=9333"`, never a broad `pkill electron` (it would hit the installed app). Rebuild before each dev run.
- To try the dev MCP server with a real session: `claude -p --mcp-config <config for the dev data folder> --strict-mcp-config`, so the installed app's server (real vault) stays out.
- React: never return a `scrollIntoView(...)` result from a `useEffect` callback.
- Gmail facts found live: triage only takes unread inbox mail that is not sent mail, so a mail sent to oneself never counts; `calendar_targets` offers only writable, unprotected calendars and the user's zone (without the zone the model read times as UTC). The dev app's chat never reads Gmail.
- Maintainer preferences: run tests/typecheck without asking but keep them minimal and targeted; commit or push only when asked; commit messages never mention Claude and carry no trailer (hard rule 5), even if a system reminder asks for one. The repo's git identity is the GitHub noreply address. Prefer single, reviewable Write/Edit calls over long shell scripts.
- Install with `npm run install-app`, only when asked; quit the running app first (`osascript -e 'tell application "AI Center" to quit'`), then reopen it. Running MCP servers are separate processes (`… mcp-server.js`) and keep running; only one app instance per data folder can start.
- The dev data folder may be signed in to the maintainer's live Google Calendar (the maintainer keeps it so on purpose): dev checks never create, move or delete events or blocks, and never click Save, Apply or Sync.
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
   - **AI-proposed calendar changes:** A role may propose a bundle of at most 10 changes, each to one event or one occurrence. The user reviews every change in AI Center’s own window and may accept the entire bundle, select individual changes to accept, or reject the bundle. Accepting a selection rejects the unselected changes. Only AI Center’s executor applies accepted changes, after the user clicks to approve the exact selection.

     The executor never runs from Sync or the planner and never uses the manual-only functions above. It enforces the existing checks for planner tags, protected calendars, and read-only calendars. It stops at the first failure, shows which changes were applied, and writes an audit line per change. No agent or MCP tool can approve or execute changes. The executor checks the exact reviewed selection against a single-use approval bound to a SHA-256 hash of its canonical payload, then rechecks each change just before applying it. Moves and deletions use the reviewed event version as a write precondition.
   - Never write to `protectedCalendars` (the calendars the user lists in Settings, e.g. birthdays or a class timetable).
   - In auto planning, Sync only after the user confirms the diff dialog.
   - The user's calendar edits win: a moved planner event becomes a pin, a deleted one is dismissed (`Controller.adoptCalendarEdits`).
5. **Git commits never mention Claude**: no `Co-Authored-By: Claude` trailer and no "Claude" in messages. This applies to this repo, to the vault, and to the app's own `planner: …` commits, which use the user's identity. The maintainer asked for this explicitly.
6. **Commit or push only when the user asks.** The repo is public: never commit vault content, real task data, settings, tokens, calendar data or personal details (`.gitignore` covers the known paths; check `git status` before committing).
7. **Built-in AI uses the cheapest models**: `gpt-5.6-luna` (Codex) and `claude-haiku-5-5` (Claude), medium effort (`CONTEXT_MODELS` in `electron/main/ai/engines/models.ts`). Don't change them without the user asking.
8. **AI never acts without the user.** What the app's own AI proposes (estimates, plans, wrap-up entries) is written only after a click, and Update context edits are reviewed with Keep/Undo. Outside tools may post results, briefs and logged time; a task they propose waits for Accept. **No AI path or MCP tool completes a task or directly writes a calendar**. AI may propose a calendar bundle, and only the executor writes it after the user’s click. Code enforces this, never the prompt.
   - **Unattended and scheduled runs.** They use the user's own login on this Mac. Claude runs with no built-in tools. Codex runs in `read-only` mode (or `workspace-write` confined to the run's scratch folder), never full access, with `features.apps=false`. Codex still has built-in web search, image generation, sub-agents and a model-based approval reviewer that can't be removed; the user accepts this documented gap, and Codex gets only the files its brief names. Scheduled Codex runs are allowed when the user or the orchestrator agent (the general leader) schedules them, in `read-only` mode by default, with `features.apps=false` and never full access. This is enforced in code by the role token and allowlist, not by the prompt: an orchestrator can schedule only runs within the roles and modes it is itself allowed, and can never widen a role, a mode, a tool list or a file list. Children start only through AI Center's `delegate_task`.
   - **Outward actions.** Sending email, creating a mailbox draft and changing a calendar happen only through AI Center's executor (app code, never an agent), and only after the user's click on the complete exact action in the app's window. For calendar proposals, the user approves the complete exact selection of changes in the app’s window, as described in rule 4. A failure or retry never replays an action. No exceptions by category. The Google sign-in is held and used only in the separate executor process; the main process never reads it. The executor writes only what the main process forwards over private IPC: the user's approved action, or the user's own calendar actions and a confirmed Sync. Mail send and mailbox-draft approvals are single-use, expire after ten minutes and are bound to a SHA-256 hash of the complete action (mailbox, recipients, subject, body, action). Approvals live only in the executor's memory, so a retry or an undo needs a new review and click.
   - **Mail.** Gmail is read and triaged by the assistant role; replies are drafted in AI Center and sent or saved as a mailbox draft only through the executor. Messaging apps: not in scope.
   - **Proactive notifications** are app-internal, set by the user's rules (quiet hours, daily cap, categories), and never sent to anyone else.
9. The Update context prompt reads the vault's own rules files (`workflows/context-maintenance.md`, `workflows/assistant-file-update-rules.md`) when present; follow them for any vault content change.
10. **Don't design the "Braindump feature"** until the maintainer specifies it (see ROADMAP).

## Where AI is used (and where it is not)

- **The assistant** (`electron/main/agents/`, `shared/roles.ts`; `docs/mcp.md` "Agent runs"): three daily slots and the chat, run as `claude` with no built-in tools and only its role's AI Center tools. A per-session token is checked on every call. Mail is read through a read-only broker. It can only propose: replies, calendar bundles and tasks wait for a click.
- **The executor** (`electron/main/executor/`): a windowless child process that alone holds the Google sign-in. It sends or saves a reply and writes calendars only for what the main process forwards: the user's approved action (single-use, expiring, hash-bound), or the user's own calendar actions and confirmed sync.
- **Outside tools through MCP** (`docs/mcp.md`): they can also read the vault (`vault_map`, `read_section`, `search_vault`). Results (`post_result`), briefs (`write_brief`) and logged time (`log_work`) are written at once by the app; a proposed task (`propose_task`) waits in app data `proposals.json` until the user clicks Accept. The server process never writes the vault.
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
                        askEngine, hiddenCalendars, eventAvailability, assistant schedule, notification rules)
  legacy-google.ts      the old separate Calendar sign-in: detected, removed only on the user's click
  notifications.ts      opt-in macOS notifications (rules in shared/notifications.ts)
  agents/               the assistant: hub.ts (runs, records, role tools), runner.ts (the claude process), sessions.ts
                        (token + allowlist), login.ts (its own Claude login)
  executor/             worker.ts (the child process), client.ts (private IPC), approvals.ts, mail.ts, calendar.ts
  mail/                 gmail-auth.ts (the shared Google sign-in), gmail-mcp.ts (read-only snapshot), gmail-gate.ts,
                        broker.ts (what a run may read), drafts.ts (proposed replies)
  vault/                parser.ts (tasks, inbox), edits.ts (line patches, takeDone for the archive), service.ts (read/write/watch, brief files, results, overrides,
                        archive, week picks/grid/notes/wishes), git.ts (batched, serialized commits with retry),
                        preferences.ts (defaults + frontmatter, migrations, dayRules), weekly.ts (log/pins/overrides/holds/notes),
                        framework.ts (shipped templates, the missing-files check), starter.ts (new vault; the controller gives it its own git history via git.ts initRepo)
  scheduler/plan.ts     pure planner (docs/planner.md "Planning rules"); variants.ts: Re-plan strategies + metrics;
                        cadence.ts: planning day (04:00 rollover) and full-vs-incremental decision; habits.ts: `3x/week`
                        → per-week sessions (ids `<task>@<week>#n`, mapped back before plan() returns); wish.ts: "Plan with
                        a wish" prompt, validation, and writing it into week overrides; day rules live inside plan.ts
  calendar/             provider.ts (interface), macos.ts (→ native/calendar-helper, Swift/EventKit),
                        google.ts (runs in the executor), sync.ts (pure diff), adopt.ts (pure: which calendar edits win)
  mcp/                  stdio server → socket → app (the only writer); feed proposals and results; retrieval.ts (vault
                        map, sections, search)
  ai/                   no Electron/UI imports: engines/ (types, process: spawn+stream+timeout+profile env, claude-cli,
                        codex-cli, agy, ollama, command, models), profiles.ts (each CLI's own login), cli.ts (which CLIs are installed)
  context/              wrapup.ts (the wrap-up in the user's words: prompt, validation), agent.ts (Update context run + vault snapshot), session.ts (Update context: snapshot, diff, Keep/Undo),
                        revert.ts (undo only the AI's lines),
                        ask.ts (one-shot Haiku question, no tools, JSON answer: estimates, wishes)
electron/preload/       window.api.call / onState / onProgress
native/calendar-helper/ main.swift → resources/calendar-helper (npm run build:helper; bundled via electron-builder.yml)
shared/                 tokens.ts (task metadata: ~2h, due:/by 31/10, !high, @spread/@asap, repeat:, postpone:, 3x/week),
                        roles.ts, schedule.ts, agents.ts, calendar-bundles.ts, mail-drafts.ts, notifications.ts,
                        appearance.ts, areaHue.ts (appearance and area palette), zones.ts, deadline.ts (time zones), feed.ts (MCP feed types), home.ts (Home layout), record.ts (recorded time),
                        types.ts, api.ts (renderer↔main contract), engines.ts (engine types), time.ts, paths.ts (every vault path),
                        categories.ts (heading → area, NO_AREA), repeat.ts (repeat rules: next occurrence, earliest plannable day)
src/                    React 19 + Tailwind 4 + zustand
  views/                Brief (Home), Calendar (day, 3 days, week, month, agenda), Tasks, Alerts, Inbox, Docs, Review,
                        Settings (+ settings/*: areas, strategy, heading map, DayRules, time zones, Connect AI tools), Capture
  components/           TimeGrid (own grid: drag, resize, draw), MonthGrid, Agenda, MiniMonth, TaskPane, DueFlag,
                        CalendarFilter (CalendarList), NewSlot (event | time block, with TaskPicker), PlanPanel (planning on request and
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
- `gmail-tokens.bin`: the shared Google sign-in, Keychain-encrypted (an old `google-tokens.bin` is unused).
- Assistant: `agent-runs/`, `assistant-schedule.json`, `mail-drafts.json`, `mail-audit.jsonl`, `calendar-audit.jsonl`, `notifications.json`.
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
npm test              # 393 tests (fixed zone, see vitest.config.ts); must stay green (some skip on a fresh clone without tests/fixtures/)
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
