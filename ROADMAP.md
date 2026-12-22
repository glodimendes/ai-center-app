# Roadmap

Open decisions, next steps and known limits. Last revised 2026-12-14. For how the code is organised and the rules for working on it, see `AGENTS.md`.

## Direction (2026-12)

AI Center becomes **feed → day plan → log**, plus **one MCP server** that every outside AI tool (AionUI, Claude Code, Codex) uses to read context and to post results, tasks and logs. AI work happens in those tools; the app shows the results, not every step. All AI-made writes go through the app's own line-local code.

| Reference | Taken | Left out |
|---|---|---|
| Macro | One ranked feed to triage; outside agents and CLIs connected through MCP; results linked to tasks; a Google-Calendar-style calendar; task statuses and a board | Mail client, chat, docs, CRM, team collaboration, guests, booking links |
| Woday | Mac-native and local; morning summary; quick launcher; MCP | Its own notes editor (Obsidian stays the main notes app) |
| Motion | Structure suggested from priorities and deadlines | Auto-placement as the default |

**Decided:** Home is feed first, then the day plan. Results and logs from MCP land directly; proposed tasks wait for a click. The daily brief moves to an outside scheduled task that writes it through MCP. Schedule changes by prompt work in the app and through MCP, both with a reviewed diff. Time can be logged by drawing a block afterwards, by a timer, by a free-text wrap-up (reviewed) and by agents. Email is triage only. The built-in agent hub is removed (after a restore tag) once MCP and the feed replace it. Audience: the maintainer first, code stays generic.

**Long-term goals (maintainer, 2026-12-11):** a setup anyone can download from GitHub, with instructions for connecting the remaining tools; the functions run on one or several orchestrated AI subscriptions and/or APIs; as much as possible automated, so the user only decides the bigger things while agents or teams handle repetitive and scoped work; an orchestrating agent can propose a new agent when none fits.

**How this fits the design:** orchestration lives in outside tools (AionUI teams, Claude Code, Codex); the app stays the feed, plan and log, with the MCP server as its only door; no AI path completes a task or writes a calendar; proposals wait for a click.

**Direction restart (2026-12-11):** the earlier phases and rules above are being re-examined from a clean slate. Phase 0 settles the vision, goals and structure, with research on existing assistants, candidate architectures, safety and terms, and cost. Findings so far: compose existing tools instead of building a new agent runtime; build the day-plan workflow and an approval broker for irreversible actions (outbox, one-time approval, a sender tool that alone holds credentials, audit log); decide the front door after a short check of phone and always-on use. No build phase is planned until the structure is approved.

**Settled (2026-12-14, plan in the maintainer's vault):** AI Center becomes a single app that runs the agents itself. This replaces "orchestration lives in outside tools" above.
- **Assistant and roles:** a proactive assistant within user-set rules; a general leader and project leaders with specialists, as vault configuration.
- **Agents:** Codex over ACP; Claude as the direct Claude Code CLI with its own config folder.
- **Models:** API, other CLI and local models later, behind provider spend limits.
- **Enforcement:** AI Center's MCP server checks each session's role on every call. An executor alone holds the send and calendar credentials and acts only on a click on the exact action or a calendar bundle (at most 10).
- **Mail:** Gmail read-only for testing and the pilot, read in a lean Linux VM.
- **Messaging:** drafts only.
- **Order:** T1 (agent-runner test on made-up data) → T2 (mail VM) → slice 1 (assistant) → slice 2 (mail, models, pilot) → slice 3 (leaders, proactivity) → stage 2 (sending, calendar, phone) → stage 3 (always-on, local or hosted vault).

**Five steps (2026-12-21, replaces the order above):** the maintainer chose the simplest setup that runs soonest.
1. **MVP of everything except project management** (coordinating coding and other AI runs): **done 2026-12-21** (branch `mvp`). The assistant runs three times a day (brief, Gmail triage, wrap-up); reply drafts sent only after the user's click; Google Calendar with AI-proposed bundles applied only after the click; notifications; vault retrieval tools on the MCP server. No mail VM.
2. **MVP stable and secured** (in progress; a full UI rework, Home v3 and an in-app assistant chat were inserted first and installed 2026-12-21): executor as a separate process with single-use, hash-bound approvals; review findings; cleanup and docs; a live red-team run on the made-up mailbox. `mvp` is merged to `main` only after this step.
3. **Project management** (harness and UI): outside tool, built in, or a staged hybrid, decided at this step from the research in the maintainer's vault.
4. **That version stable and secured.**
5. **Full public release:** downloadable release, onboarding for others, clean history, contributor-ready.
- **Rules:** rule changes (8 additive, 4, 3) wait for the maintainer's OK on exact wording.

**Progress (2026-12-17):** T1 done: the runner works with Claude's built-in tools off and Codex's account connectors off; Codex's web, image and sub-agent tools are an accepted gap. Rule wording drafted, not applied. T2 is open: the maintainer chooses between the lean VM (Lima needs a host proxy plus an in-VM firewall for an outgoing allowlist) and "T2-lite" (no VM for the first mail pilot, a Claude-only mail role with no built-in tools, injection tests, plus a Codex check).

**Order:**
1. **MCP server and feed:** tools `get_context`, `get_today`, `list_tasks`, `propose_task`, `post_result`, `log_work`; feed on Home; a Settings page that connects the tools; a work protocol (`workflows/agent-work-protocol.md`, repeated in the server's instructions, plus a skill).
2. **Modular feed and brief:** sections per source, laid out from the vault; `write_brief`; email needing action posted by an outside triage task.
3. **Logging and planner:** blocks and logs without a task; timer; free-text wrap-up; schedule prompts as validated plan edits (extends `scheduler/wish.ts`); weekly structure suggestions; auto-placement as a setting (default decided when this phase starts).
4. **Remove the hub:** keep `engines/` and profiles for the planner's own one-shot AI; delete the rest.

**Progress (2026-12-03):** phase 1 done. Added along the way: time zones (UTC storage, labelled hour columns, deadlines that end in a zone). Planned trips done (each date has one zone; a coming travel date takes the arrival zone, today follows the computer). Still open there: entering times in another zone. A leaner Home is done.

**Logging (2026-12-04), the logging part of phase 3:** done: a timer, logging a past slot, a wrap-up in your own words, and Home's "Now / next" strip. Logged time stays in the app (no calendar writes). Still open in phase 3: weekly structure suggestions. Possible next steps: let a wrap-up entry log the planned block it matches; move a logged entry by dragging.

**Modular feed and brief (2026-12-04), phase 2:** done: `write_brief`, Home laid out from `workflows/home-layout.md`, a card per outside source, `ref` on results so nothing is posted twice, and copy-paste prompts for a scheduled brief and email triage.

**The hub removed (2026-12-04), phase 4:** done: agents, chat, goals, routines, Gmail and the built-in brief are gone; the engines moved to `electron/main/ai/`. The local tag `pre-hub-removal` has the old code. Weekly structure suggestions, the last open item of phase 3, were dropped to Ideas. All four phases are done.

**Cleanup (2026-12-11):** done: retention settings, Clean up now with preview and Undo, and a reminder on Home, for briefs, results and the usage log (`docs/planner.md` "Cleaning up"). Not built: deleting checked tasks (needs a done date) and compacting old weekly logs; the one-time removal of the old agent leftovers.

**Left over:** the `agy`, `ollama` and `command` engines and `availableModels` / `EFFORTS` have no user in the app (kept; delete if nothing needs them). Old agent files and app data stay on disk.

**Calendar and tasks (2026-12-03):** decided and built: manual planning is the default, auto-placement a setting; Today and Week became one Calendar (day, 3 days, week, month, agenda); events and time blocks made by hand are written at once; planning on request in a panel with a conversation; statuses, board and deadline flags. Also: Google sign-in from the calendar sidebar and repeating new events. Still open: checks against a real calendar; changing or ending a whole series; several direct Google accounts (offered, not asked for). Task ideas offered, not picked: a task detail panel; "planned for" and blocked vs estimated time on rows; quick create in plain text from the tokens; saved views; a projects view with progress; keyboard triage with bulk changes; calendar actions in ⌘K; a timeline by deadline.

## Open-source readiness: what is left

- **License:** done (2026-11-22): MIT, copyright under the GitHub handle; `LICENSE` and the `package.json` field.
- **Personal sample data:** done (2026-11-22): the test samples, the tests that named projects, calendars and accounts, and the examples in `docs/planner.md` use neutral names, and the planner doc now states the real shipped defaults. The earlier versions remain in the public git history. Local copies of real files for extra checks go in `tests/fixtures/` (gitignored); keep any such file out of commits.
- **Done:** all commits use the GitHub noreply address (history rewritten and force-pushed 2026-11-22); planner defaults are neutral (Work / Personal / Training, placeholder calendar "Planner"); the README is written for a public audience and the planner reference moved to `docs/planner.md`; no hard-coded vault path (first run creates a starter vault, the setup dialog lets users pick a folder);  `CONTRIBUTING.md`.
- **Planner as an optional module** is not done: the app still always opens a vault and the planner screens.

## Startup setup: the framework every install works on

Done (2026-11-22): every vault path in `shared/paths.ts`, plain lowercase folders, shipped templates (`vault/framework.ts`) added to a chosen folder without overwriting, the missing-files check at every start, a first-run dialog and a Home checklist. Open: a live test on a fresh install (the maintainer will do it); mapping vaults with another layout (nothing is added to a numbered one today), and where that choice would be stored; surfacing the safety rules in the setup.

**Idea: an "evolve" setting (maintainer, 2026-11-22; to specify).** A setting that lets the framework grow with the user instead of staying at the shipped templates. Questions to settle first: what evolves (the rules files, the "What to load" table, the templates, the folder set); who proposes changes (the app from how the vault is used, or the shipped updates); how far it may go on its own (always a reviewed diff, like Update context); and how it stays within the hard rules. It also covers bringing newer shipped templates into existing vaults: one way, tried and set aside, records a hash of each template the app writes so only untouched copies are replaced.

## Open decisions

1. **Braindump feature.** The maintainer will specify it. **Don't design or build it before the spec.** It relates to the Inbox view and ⌘⇧Space capture, which write to `tasks/braindump-inbox.md` under `## YYYY-MM-DD` headings (`parseInbox` / `addInboxItem`).

Decided: **the app owns the calendar blocks it creates** (2026-11-11). The weekly grid and day rules shape the week, Sync is the approval, and calendar edits by the user win. If another tool also writes blocks to the same calendars, its blocks are filled as containers and may sit next to the app's.

## Later (agreed, not now)

- **Skeleton-then-fill placement, with a front-loading option.** Today's order grew from patches: pins → training → breaks → deadlines within the guard → reserved grid hours → other tasks by score (each grabs the first free slot in its area's windows, i.e. front-loading). Proposed redesign (2026-11-09): lay down each area's grid hours first, areas in area-weight order (higher weight wins contested windows), then fill those blocks with tasks by score; unfilled blocks are dropped except for "reserve" areas. Keep the current front-loading behaviour as an option. This rewrites the middle of `scheduler/plan.ts`; most placement tests need review; blocks move once on the first full re-plan. `plan()` is still one ~510-line function whose passes share closure state; splitting it into named passes was deliberately left for this redesign.

## Next

- **Set up the scheduled brief and email triage** in an outside tool (the installed app no longer writes a brief itself).
- **Watch recent work on a real vault** (verified in the dev app and by tests only): anything that writes a calendar; logging with a connected calendar; Google sign-in; single-day sync; checking off or skipping a repeating task; the weekly review with **Archive checked tasks**; a day rule, a habit, Wrap up, Suggest estimates, a wish (also through Codex); narrow windows and drag and drop; first launch on a fresh install.
- **Logging:** let a wrap-up entry log the planned block it matches; move a logged entry by dragging.
- **Vault cleanup (decided 2026-12-04; step 1 done 2026-12-11, the rest paused until the structure is chosen):** step 1 is Settings → General → Clean up. Remaining: retention settings with a **Clean up now** preview and Undo for briefs and posted results (30 days) and app data (90 days); checked tasks deleted 15 days after done (done date from the weekly log, or the day the app first saw it checked); weekly logs older than 12 weeks compacted, never deleted. Then remove the unused `agy`, `ollama` and `command` engines.
- **MCP start (fixed 2026-12-07):** a tool that drops a server's `env` used to open the app; the setup text now passes the variables through `/usr/bin/env`. Configs copied before that keep working only in tools that pass `env`.
- **App optimization (maintainer, 2026-11-22; measure first):** app data and the vault's `planner: …` commits only grow; every state push rebuilds the whole `AppState`; the renderer bundle is large. `npm run usage-report` is the measuring tool.

## Known limitations

- **Removals:** removing a block (or pressing Delete) asks no confirmation. There's an Undo in the toast; after that, only by editing `overrides.dismissed` in the weekly file.
- **Overrides** (assignments, exclusions, dismissals) stay in the weekly files permanently.
- **Blocks that don't take new tasks:** logged or past blocks.
- **Brief ribbon:** "In meetings / classes" counts events that are free only by a per-event override or the calendar's own free flag.
- **Duplicate blocks:** new blocks may be created next to blocks another tool made for areas without matching containers.
- **Packaging:** the app is signed with a local self-signed certificate (`scripts/sign-app.sh`), not an Apple Developer ID, so first launch may need right-click → Open. `install-app` packages, signs, then replaces the bundle; the app must be restarted. The certificate exists to keep the Calendar permission across rebuilds.
- **Vault auto-commits take whole files:** a manual edit to a file the app later writes (e.g. `daily-todos.md`) is included in the app's next `planner: …` commit.
- **Kept-free slots** are released only by Re-plan or "Let the planner use it"; the morning re-plan keeps them.
- **Re-plan options can look alike:** when the weekly hours grid is what limits each area (the usual case), strategies mostly reorder tasks inside the same blocks; the dialog says "same plan as Balanced right now" when nothing differs.
- **Weights vs hours:** area weights only order tasks; hours per area come from the grid (and caps). Users expect weights to move hours; Settings explains it.
- **Docs editor** may normalize Markdown (e.g. `-` → `*` bullets); it shows a diff and asks first.
- **Event hand edits:** container events (calendar blocks the planner fills) are not draggable or editable in the app; deleting an event has no Undo (it asks first); editing a repeating event changes only that occurrence.
- **Urgent is a score, not a rule:** `!urgent` weighs 2 (high 1) in the weighted score, so it usually beats high-priority tasks and far deadlines but still comes after guarded deadlines. A hard "first" rule was offered, not decided.
- **Block panel auto-log** uses the "Time actually spent" field as it stands. For a block still running it defaults to the time elapsed so far (to 5 min); for a finished one, to the planned length. A checked task shows "0m planned here".
- **Tasks without estimates** use the area default, so blocks are sized by guesses. Tasks → **Suggest estimates** fills them in with approval.
- **Week overrides** (a week's own grid, day picks, wish rules, focus) stay in that week's file; a wish's hours and the weekly review's hours share the same week grid, so "Back to usual hours" also drops a wish's hours.
- **"New in your todo list"** goes by task id (file + heading + title), so a task renamed or moved in another editor shows up as new too.
- **Wish focus blocks** are pins (`wish:` ids), so they don't move; they're listed under "Active wishes" in the Re-plan dialog with Remove. They hold the heading's tasks only, even if those take less than the block.
- **Checked repeating tasks pile up as `[x]` lines** above each new occurrence until the weekly review archives them. Archiving shifts the open copy's id back to the old one (ids count same-titled tasks in order), which only matters for past blocks and logs naming it.
- **Codex for one-shot questions** runs with its read-only sandbox from an empty folder: it can't write or reach the network, but unlike Haiku (no tools at all) it could read files on disk; Codex has no switch to turn its shell off.
- **Habits:** a pin or block assignment that names a habit takes one of that week's open sessions; a habit with open subtasks is planned as a normal parent (waits for them). Checking a habit off can't be undone from the row (remove its ✓ block's log in the block panel).

## Ideas (proposed, not approved)

- **Weekly structure suggestions** (dropped from phase 3 on 2026-12-04): on request, a suggested weekly hours grid from priorities, deadlines and logged time, applied only after a click.
- **Outside tools:** an embedded AionUI tab with "Ask about this" on tasks, feed items and blocks; phone capture; a prep note linked to a calendar event.
- **Repeat counted from the completion date.** Today every rule is a *catch-up* repeater (org-mode `++`): the next due date is stepped from the current due date until it is past today. Org-mode's `.+` and Obsidian Tasks' `when done` instead count from when you actually did it, which suits "change the batteries" or a gym session where the *gap* matters more than the slot. Would need a token (e.g. `repeat:2w!`), a `nextOccurrence` branch and a RepeatPicker control.
- **An end to a repeat** (`until:` / a count). Series currently run forever; "delete the series" from the Tasks view is the only way to stop one.
- **Skip history.** A skip leaves no trace, so a task skipped every week looks identical to one being done on time. A counter or a log line would surface repeats that are not working.
- **Docs editor:** keep the file's bullet style.
- **Sunsama-style ideas** (offered, not picked): morning planning against the free time actually left with an "overcommitted" warning; a rollover count ("moved 4 times — reschedule, split or drop?"); weekly objectives as checkable goals linked to tasks; a shutdown note at Wrap up; focus mode (one task full-screen with a timer that logs actual time); tags across areas with time per tag in Review; "Add to tasks" on the Brief's email items; a "Now" mini-window or menu-bar item; natural-language quick add.
- **AI where judgment is needed** (the scheduler stays deterministic): turn braindump entries into well-formed tasks under the right heading; weekly review summary and "what to drop" suggestions when budgets are over.

## Done

- **Vault:** line-local, id-based parser and editor; watcher; batched git commits under the user's identity.
- **Planner:** containers, chunking, budgets, deep-work cap, pins, warnings; training as an ordinary area (sessions are repeating tasks); finer rules (daily cap, per-task-per-day cap, preferred windows, min block sizes, floating breaks, gaps, deadline slack, stale tasks); weighted score with deadline guard, weekly hours grid with reserve, ASAP/spread per area and per task; stable re-planning (incremental by default, full daily after 04:00, on a preference change, or via Re-plan); Re-plan options (Balanced / Deadlines first / Deep work first / Light week) with metrics and Shuffle; Plan with a wish (date limits, a day's hours, a strategy, focus time on a heading); day rules; weekly review (archive, focus, week grid, picks); projected finish per heading and task; habits (`3x/week`); Wrap up the day; Suggest estimates.
- **Screens:** Home (formerly Brief), Today, Week, Tasks, Alerts, Inbox ("New in your todo list" + braindump), Docs (Milkdown), Review, Settings, ⌘K palette, quick capture. Readable at any window size.
- **Tasks:** `repeat:` (common and custom, weekdays, every N weeks), `postpone:`, subtasks that inherit deadline and timing, four priority levels, drag to reorder, skip one occurrence, check-off logs a short block.
- **Blocks:** resize, draw, edit tasks in a block, remove with Undo, postpone, keep-tasks-whole option.
- **Time logging:** actual versus planned in weekly files; budget bars.
- **Calendar:** macOS Calendar provider (Swift EventKit helper) with Google API as the alternative; protected calendars; tagged-only sync with a confirm dialog (week or single day); calendar edits win; hand edits of the user's own events; visibility and Busy/Free per calendar and per event; web edits pulled without opening Calendar.app.
- **Daily brief:** cards on Home; written by an outside task through MCP since 2026-12-04.
- **Update context (⌘U):** Codex or Claude edits the vault; diff review with Keep/Undo; undo reverts only the AI's lines.
- **Vault framework (2026-11-22):** every vault path in `shared/paths.ts`, plain lowercase folders, root `AGENTS.md` + `CLAUDE.md`; shipped templates (`vault/framework.ts`); a chosen folder gets the files it lacks; the missing-files check at every start; the Setup dialog; the Home checklist; a new vault gets its own git history.
- **Agent hub** (built 2026-11, removed 2026-12-04; see the `pre-hub-removal` tag).
- **Packaging:** signed app via `scripts/sign-app.sh`; the README has install steps.
