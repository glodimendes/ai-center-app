# Roadmap

The plan, open decisions, next steps and known limits. Last revised 2026-12-23. For how the code is organised and the rules for working on it, see `AGENTS.md`.

## Plan (five steps, 2026-12-21)

The maintainer chose the simplest setup that runs soonest. Earlier directions are in `docs/history.md`.

1. **MVP of everything except project management** (coordinating coding and other AI runs): **done 2026-12-21** (branch `mvp`). The assistant runs three times a day (brief, Gmail triage, wrap-up) and answers in a chat; reply drafts are sent or saved only after the user's click; Google Calendar with AI-proposed bundles applied only after the click; notifications; vault retrieval tools on the MCP server. No mail VM. A UI rework and Home v3 came with it.
2. **MVP stable and secured** (completed 2026-12-22). Done: the executor as a separate process with single-use, hash-bound approvals; review findings; cleanup and docs; a live red-team run on the made-up mailbox (`docs/security/redteam-2026-12.md`). `mvp` was merged into `main` after it (2026-12-22; pushed 2026-12-23).
3. **Project management** (harness and UI): decided, a staged hybrid (maintainer's vault, `decisions/2026-12-22-pm-staging.md`). First A-lite dashboards, on branch `step3` (HTML pages in a sandbox, widgets as the fallback), then Up.computer as a module, then an own harness. **Stage 1 built and reviewed on `step3` (2026-12-23):** dashboards and the Projects view (`docs/dashboard.md` there); waiting for the merge OK.
4. **That version stable and secured.**
5. **Full public release:** downloadable release, onboarding for others, clean history, contributor-ready.

Changes to the hard rules (`AGENTS.md`) wait for the maintainer's OK on the exact wording.

**Long-term goals:** a setup anyone can download from GitHub, with instructions for connecting the remaining tools; the functions run on one or several orchestrated AI subscriptions and/or APIs; as much as possible automated, so the user only decides the bigger things while agents or teams handle repetitive and scoped work; an orchestrating agent can propose a new agent when none fits.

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

- **Step 3:** merge `step3` into `mvp` after the maintainer tries it; then D5 (old ui-rework mockups) and D6 (unused engines); then the stage 2 spike (does Up.computer build from source, can AI Center start and show it with its own data folder).
- **Check live on step 3:** "Open the note" after a refused due date, and "Open in Up.computer".
- **Step 2:** mail broker refusals appear as refused in the run log and are covered by tests. The maintainer approved moving to step 3 and deferring the remaining live checks.
- **Check live later:** reply drafts and calendar bundles proposed from the chat. A live chat citation opened the expected synthetic note in the dev app on 2026-12-22.
- **Watch recent work on a real vault** (verified in the dev app and by tests only): anything that writes a calendar; logging with a connected calendar; Google sign-in; single-day sync; checking off or skipping a repeating task; the weekly review with **Archive checked tasks**; a day rule, a habit, Wrap up, Suggest estimates, a wish (also through Codex); narrow windows and drag and drop; first launch on a fresh install.
- **Logging:** let a wrap-up entry log the planned block it matches; move a logged entry by dragging.
- **Vault cleanup (decided 2026-12-04; step 1 done 2026-12-11, the rest paused):** step 1 is Settings → General → Clean up. Remaining: retention settings with a **Clean up now** preview and Undo for briefs and posted results (30 days) and app data (90 days); checked tasks deleted 15 days after done (done date from the weekly log, or the day the app first saw it checked); weekly logs older than 12 weeks compacted, never deleted. Then remove the unused `agy`, `ollama` and `command` engines.
- **MCP configs copied before 2026-12-07** work only in tools that pass a server's `env`; copy them again otherwise.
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
- **Assistant:** it runs only while the app is open (missed slots are skipped), one run at a time, on Claude Code only. Pending calendar proposals are lost when the app quits or Google is reconnected.
- **Gmail:** a triage run sees at most 10 unread mails, each cut to 2,000 characters; no attachments.
- **Event hand edits:** container events (calendar blocks the planner fills) are not draggable or editable in the app; deleting an event has no Undo (it asks first); editing a repeating event changes only that occurrence.
- **Urgent is a score, not a rule:** `!urgent` weighs 2 (high 1) in the weighted score, so it usually beats high-priority tasks and far deadlines but still comes after guarded deadlines. A hard "first" rule was offered, not decided.
- **Block panel auto-log** uses the "Time actually spent" field as it stands. For a block still running it defaults to the time elapsed so far (to 5 min); for a finished one, to the planned length. A checked task shows "0m planned here".
- **Tasks without estimates** use the area default, so blocks are sized by guesses. Tasks → **Suggest estimates** fills them in with approval.
- **Week overrides** (a week's own grid, day picks, wish rules, focus) stay in that week's file; a wish's hours and the weekly review's hours share the same week grid, so "Back to usual hours" also drops a wish's hours.
- **"New in your todo list"** goes by task id (file + heading + title), so a task renamed or moved in another editor shows up as new too.
- **A wish for named days in manual planning** can still change another day after Accept: its focus block may take a task's remaining time away from a block you already have on another day, because pins share a task's time in pin order.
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
- **Daily brief:** on Home; written by the assistant's morning run or an outside task through MCP.
- **Assistant (2026-12):** three daily runs and a chat, Gmail triage, reply drafts, calendar proposals, notifications, vault retrieval tools, the executor process.
- **Update context (⌘U):** Codex or Claude edits the vault; diff review with Keep/Undo; undo reverts only the AI's lines.
- **Vault framework (2026-11-22):** every vault path in `shared/paths.ts`, plain lowercase folders, root `AGENTS.md` + `CLAUDE.md`; shipped templates (`vault/framework.ts`); a chosen folder gets the files it lacks; the missing-files check at every start; the Setup dialog; the Home checklist; a new vault gets its own git history.
- **Old agent hub** (built 2026-11, removed 2026-12-04; see the `pre-hub-removal` tag).
- **Packaging:** signed app via `scripts/sign-app.sh`; the README has install steps.
