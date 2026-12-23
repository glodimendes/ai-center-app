# The planner, screen by screen

The reference for AI Center's planner: what each screen does, the task syntax, and every planning rule. The overview and install steps are in the [README](../README.md); the assistant, Gmail, outside AI tools and the feed are in [mcp.md](mcp.md).

Where the text below names areas and values, it uses the defaults of a fresh vault (the areas Work, Personal and Training). Every number is editable in Settings and stored in the vault's `tasks/planner/preferences.md`.

## Features

| Screen | What it does |
|---|---|
| **Home** | **Now / Next** and the timer, then **Today** with brief priorities, due tasks, upcoming calendar items and evening blocks to log. **Needs your review** holds pending decisions (proposed tasks, reply drafts, calendar proposals, the evening wrap-up) and the assistant's run status and details. **Ask your vault** (also ⌘J on any screen) opens the [chat](mcp.md#assistant-chat). **Updates** holds brief sections and results. The footer holds setup and cleanup. The vault file configures Focus and Updates ([Home layout](mcp.md#home-layout)). |
| **Calendar** | One screen with **Day, 3 days, Week, Month and Agenda** (keys `d` `x` `w` `m` `a`; `t` today; `j` / `k` or arrows next / previous; `c` new). The grid takes the full width. The toolbar has the date (click it for a mini-month) with ‹ Today ›, the view switch and **New**; the **Calendars** menu (⋯ in a narrow window) holds the **calendars**, grouped by account, and the commands used now and then: tick to show or hide; each one's ⋮ menu has Show only this, Use for new events, Busy or Free, and its colour; a lock marks read-only and protected ones; with none connected, the ways to connect are there. The task drawer button opens the **task list** on the right, for placing several tasks in one sitting (closed by default; search, sort, soonest deadline first, a Show filter and area chips, remembered on this Mac); planning and a selected slot use the same side. Deadlines show as **flags** on their day, red when overdue: click one for the task, or drag it onto a time. **A new slot** (click empty time for an hour, drag to draw its length, **New**, or `c`) shows its labelled date, start and end, where it will go, and what is still missing before it can be saved. A time block has a task search: type, arrows, Enter adds the task, Enter again saves; tasks that fit the slot come first. A slot is one of two types: an **Event**, a real event of your own (title, time or all day, repeat: daily, weekdays, weekly, monthly, or a custom interval in days, weeks, months or years, with no end, calendar, description; to change or end a whole series, use your calendar app), or a **Time block** that holds tasks (area, title, calendar, tasks; **No area** just holds the time). Drag a task onto empty time for a block, or onto a block to add it. Drag anything to move it, or its bottom edge to resize. An event you can't change says why when you try to drag it. Click a block to log time, add or remove tasks, or remove it; click your own event to see its details, then choose **Edit event** to change its title, start and end, or description, or delete it (asks first). Only that occurrence of a repeating event changes. In manual planning (the default) events and time blocks are **written to your calendar at once**; protected and read-only calendars are never written. **Preview plan** opens the planning panel (below). **Wrap up** (day view of today, in the Calendars menu): log unlogged blocks, say what you did in your own words, mark leftovers done or push them, and preview tomorrow. In the task list the trash on a repeating task skips *this* occurrence only. Week view adds budget bars (actual vs planned vs target/cap) and day-rule labels. |
| **Alerts** | Every planner warning as a worklist: one row per task with all its problems, grouped by the most serious (overdue, won't make the deadline, stale, doesn't fit, budgets, calendar conflicts, training), the header names how many there are of each. Every task row shows one next step (move an overdue deadline to today, move an at-risk one a week out, or open the task) and keeps the rest in its **⋯** menu (other dates, remove the deadline, mark done, show in plan, open task). Filter by area. |
| **Tasks** | `tasks/daily-todos.md` as a list or a **board** (columns by status, priority or area; dragging a card sets its status or priority, while areas follow the file's headings). Done and canceled tasks are hidden in the list and the boards until **⋯ → Show done tasks** (remembered on this Mac); the status board keeps their columns, to drop onto, with a count. The list, grouped by heading, is what opens first; the app remembers List or Board on this Mac. A row shows the title and one date or estimate (overdue, deadline, postponed until, planned time, habit count, else estimate). Click a row (or Enter on it) for the side pane with everything else: status, deadline, estimate, priority, timing, repeat, postpone, when it is planned. Double-click a title to edit it; quick add. Subtasks: in the pane add a subtask, nest the task under the one above, or move it out (Tab / ⇧Tab while editing a title); its own subtasks move with it. **Drag a task onto another** (same parent, same section) to reorder it there — also changes planning order for same-score ties (see "What gets planned first"). This is where a task is deleted outright, repeating ones included — the calendar's task list only skips one occurrence. **Suggest estimates** (when tasks lack a `~` estimate): Claude Haiku (or Codex, chosen in Settings), with no way to change anything, proposes a length for each from its title, area and your own estimates; you untick or edit, then apply (one-line edits). Each heading shows its **projected finish** from the current plan (→ Fri) and how many tasks would finish after their deadline or aren't planned; the side pane shows a task's first block and, if later, the day it finishes. |
| **Inbox** | **New in your todo list**: tasks that appeared in `daily-todos.md` from outside the app (the meeting-review automation, Codex, an Obsidian edit; a renamed task too) wait here until you keep or delete each; the sidebar count includes them. Raw ideas in `tasks/braindump-inbox.md`; turn them into tasks. ⌘⇧Space captures from anywhere while the app is open. |
| **Docs** | WYSIWYG editor for the vault's notes, grouped as Context, Projects, Task notes, Decisions, Workflows and Prompts; Quick access pins current priorities, goals and about-me. Markdown stays the storage. |
| **Review** | Planned vs actual per category, logged blocks, slipped tasks, priorities editor. **Review & plan the week** walks through the weekly review: how last week went, archive checked tasks (to `tasks/archive/done-YYYY.md`, under their heading), the week's focus, this week's own hours per area (Settings' grid otherwise) and day-rule picks, then planning on the calendar. |
| **Update context** (⌘U) | Type what changed; Codex/Claude edits the vault following its rules files (`workflows/`), one line at a time in `daily-todos.md` and never in the app's own folders; review the diff; Keep or Undo. |
| **Settings** | Vault and auto-commit, Vault setup (the framework check: add missing files; Check now), Connect AI tools, AI in the app (which CLI answers Update context and the one-shot questions, and the assistant's daily slots), Mail (Google sign-in and the mailbox triage reads), Notifications, Calendar (Google or macOS), Todo headings → areas, Areas (add/remove; colour, calendar, container events, allowed and preferred windows; "keep tasks whole"; Training is an area like the others, plus a gap around it), Scheduling strategy (weights, timing, weekly hours grid), Planning rules (caps, gaps, breaks, as hh:mm), Working hours. |

Projects (sidebar, provisional): one per project note, with its `Status:` and `Deadline:` lines and a dashboard, changed by the optional `projects/<project>/dashboard.md`; see [dashboard.md](dashboard.md).

Task lines can carry optional metadata: `~2h` / `~45m` estimate, `due:2026-11-12` or `by 12/11` deadline, `!urgent` / `!high` / `!low` priority (the flag chip cycles low → medium → high → urgent), `@spread` / `@asap` timing, `repeat:weekly` repetition (also `daily`, `weekdays`, `biweekly`, `monthly`, `yearly`, custom `3d` / `2w` / `6m` / `1y`, weekdays like `mon,thu`, or every N weeks on weekdays like `3w:sun`; set it with the 🔁 chip), `postpone:2026-11-20` (the 🌙 chip: not planned before that date), `3x/week` habit (set it in the 🔁 chip: that many sessions a week on different days, spread over the days left; checking it off logs one session and keeps the line open; the chip shows e.g. 1/3 for this week).

**Status** is the checkbox, as the Obsidian Tasks plugin writes it: `[ ]` not started, `[/]` in progress, `[x]` done, `[-]` canceled. Done and canceled tasks are closed: nothing is planned for them, and the weekly review archives both. Canceling a repeating task skips that occurrence and keeps the series.

**Checking off a task** (the circle in any task list):
- A **repeating** task stays checked, and its next occurrence is added right below it with the next due date (counted from the old due date, always after today). The checked line keeps its id, so a block shows it done; the new occurrence is planned on its own day. Unchecking it right away takes that new copy back out.
- If it wasn't in a block running right now, a **15-min block ending now** ("✓ title") is logged and pinned, and synced to the calendar like any planner block. The length is in Settings → Planning rules; 0 turns it off. Reopening the task removes that block.

## Manual and automatic planning

Settings → Schedule → **Who plans**.

**Me (manual, the default).** Nothing is placed on its own. The calendar shows your events, the time blocks you made, breaks and deadlines. A deadline is flagged at risk when the free working time before it can no longer hold the work that isn't blocked yet. A block you make, move, resize or remove is written to its calendar at once, touching only its own event (⋯ → **Compare with the calendar** lists anything that didn't get through). Checking off a task writes its record block too. Coming from automatic planning, blocks already synced ahead become your own.

**Planning on request** (**Preview plan**): the panel shows the dates it is about and at once previews them with your usual time distribution (**My usual**: area hours, day rules, deadlines). It lists every addition, change (with the old and new times, calendar and task time) and removal and draws them on the calendar, with other days dimmed. Under **Adjust this preview** pick Deadlines first, Deep work first or Light, **Shuffle** for another arrangement, or say how you want it ("light Friday, thesis on Tuesday morning") and refine it. In manual planning you choose the dates (this day, this week, next 7 days) and accepting only adds; in automatic planning it re-plans every coming day. **Accept** applies it, **Discard** drops it. If the plan would come out differently by then (your calendar or tasks changed, or time passed), Accept applies nothing and shows the new preview to accept. Nothing is saved or written before Accept.

**The planner (automatic).** The rules below under "When the plan changes" apply, and **Sync** writes blocks after you review them.

## Logging time

Besides logging a block (click it), time can be recorded after the fact. Such **logged time stays in the app**: it is drawn on the calendar like a finished task (outline, struck through, ✓), it counts towards the area's weekly hours, and neither Sync nor a hand edit ever writes it to a calendar. It is a log entry plus a pin (id `log:…`) in the week file. Click it to change the minutes or note, or **Remove entry** (with Undo); to change its times, remove it and log it again.

- **Timer:** **Start timer** on Home's **Now / next** strip, or on a block that is running (it takes that block's title, area and tasks). One timer at a time; it survives a restart. **Stop** asks what it was (area, title, tasks) and lets you correct the times; **Keep running** closes the question, **Discard** drops the time. One entry can be a day long at most.
- **A slot that has passed:** drag it on the calendar and pick **Log time** (the default for past slots) instead of Event or Time block.
- **In your own words:** in **Wrap up the day**, describe the day and press **Propose entries**. A cheap model (Settings → AI in the app; Claude Haiku by default, no tools) proposes entries; those that overlap logged time or haven't happened yet are left out and listed. Nothing is saved before **Accept**, and a task is checked off only where you tick **Mark task done**. A logged entry doesn't mark the planned block under it as logged.

## Planning rules (deterministic, no AI)

Code: `electron/main/scheduler/plan.ts` (pure function, unit-tested). Every number below is editable in **Settings → Planning rules / Categories**, stored in `tasks/planner/preferences.md`.

### When the plan changes (automatic planning)
- **The plan stays put during the day.** Adding, editing or finishing tasks, logging time and calendar refreshes only change *what sits inside* existing blocks. New work goes into gaps. Blocks never move.
- **Full re-plan** happens (a) each morning (the planning day rolls over at 04:00), (b) when you change preferences, (c) when you accept a plan from **Preview plan**.
- **Wishes** (**Adjust this preview**, in both modes): type a sentence ("keep Friday afternoon free, 6 h of work on Monday"); Claude Haiku (or Codex, chosen in Settings), given only what you said there, its proposal so far, the next 14 dates (today and tomorrow named, with working hours), your areas, todo headings and hours, turns it into date limits, hours for specific days (that week's grid), **focus time for a heading** ("tomorrow morning on the side project" → a block pinned in the free part of that span, holding only that heading's open tasks, most urgent first) and optionally a strategy. You see the changes and the resulting plan before anything is saved; applied wishes are listed there and can be removed. A request that names days ("tomorrow and Friday", "Monday to Wednesday", dates in the next 14 days) proposes blocks for those days only, and accepting it changes those days only: every other day keeps its blocks, times and tasks. In automatic planning a strategy such as "light" is then not applied, work that no longer fits the named days is reported as not planned instead of moving elsewhere, and the other days stay as accepted until your tasks, weekly files or calendar events change, a full re-plan runs, or the app restarts. A follow-up that names no day keeps the proposal's days; one that names days replaces them. A date outside the next 14 days, or one that doesn't exist, is refused and nothing is proposed. Naming a week or a longer span keeps the chosen scope. The panel plans time blocks; questions across the vault and calendar events go to the chat, **Ask your vault** (the panel links to it, ⌘J).
- **Strategies** (**Adjust this preview**). **My usual** (Balanced) = your settings; **Deadlines first** = deadline weight ×3, guard +2 days, all ASAP; **Deep work first** = deep-work areas +25% grid hours, ×1.5 weight, +1 h deep-work cap, other areas −25% hours, ×0.8 weight; **Light week** = daily caps, deep-work cap, grid hours and weekly targets −25%, no reserved blocks. **Shuffle** = a different arrangement under the same strategy (score ±15%, seeded tie-breaks). The applied strategy stays for later re-plans until you pick another.
- A block **already started** never moves, even on a full re-plan. **Pinned** blocks (dragged or logged) never move.
- If a new calendar event collides with a block, only that block is re-placed, with a "conflict" warning.
- A **removed block's time stays free** (shown as "Kept free") until you click **Re-plan** or "Let the planner use it", so you can put something else there first. Its tasks are planned elsewhere. The same applies to a planner event you delete in your calendar.
- **Resizing** a block (drag its bottom edge, or the hh:mm field in its panel) pins it at the new length.
- A new block that ends up empty disappears (its gap opens up). Unused tails of a block are trimmed.

### What gets planned first (Settings → Scheduling strategy)
1. **Guarded deadlines**: tasks due within 2 days (or recently overdue), earliest first. They may go past the grid hours.
2. Everything else by **weighted score** = (deadline weight 2 × urgency + priority weight 1 × priority) × area weight (Work 1.2, Training 1, Personal 0.8). Urgency = 1 / (1 + days until due); priority urgent 2, high 1, medium 0.5, low 0.
3. Last: **stale** tasks (overdue > 14 days), flagged "reschedule or drop it?".
Ties are broken by order in the file. Only leaf tasks are planned (parents wait for their subtasks). A subtask without its own `due:` or `@spread` / `@asap` takes its parent's (nearest ancestor's; shown muted, never written to the line; repeating tasks and habits keep their own dates).

### Timing
- **As soon as possible** (default): earliest free day first.
- **Spread**: evenly over the working days until deadline − slack (or over 5 days if undated); leftovers fall back to ASAP. Set per area, or per task with the ⇄ button (writes `@spread` / `@asap` on the line). The spread subtasks of one task share a single even daily amount and are filled in file order, so the parts follow each other across the days instead of all starting on the first day.

### Weekly hours grid
Off by default; switch it on in Settings → Scheduling strategy (or set a week's own hours in the weekly review). Hours per area per weekday, for example Work 4 h on weekdays and Personal 1 h. An area never gets more than its hours that day, except for guarded deadlines. **A 0 sets nothing aside rather than forbidding the area:** once every area with hours that day is planned, tasks still left over (any area, plus Other, which has no row) may use the remaining time on days where their area has 0 hours, ranked by the usual score. Areas marked **reserve** (for example a main project area) keep their hours as blocks even without concrete tasks. Reserved hours are placed right after training, breaks and deadlines due within the guard window, before other areas' tasks, so they get their preferred windows; the area's own tasks then fill them. **Weights only decide which tasks go first; the grid decides how many hours an area gets.** Training is outside the grid.

### Areas and headings
Settings → **Todo headings → areas** lists every heading of `daily-todos.md`: click a colour to assign it, and sub-headings inherit from their parent. Container events are picked from the titles actually in the area's calendar.
Duration = `~` estimate or the area's default (Work 60m, Training 60m, Personal 30m, Other 30m).

### Day rules (Settings → Day rules)
Rules for some days, so a routine change is a setting: **Every** chosen weekday, or **One day a week, the lightest of** some weekdays (the one with the least calendar time; pick another per week in the weekly review). Each rule either keeps areas out of part of the day (**No** work / chosen areas, from–to; e.g. no work after 13:00) or caps them (**At most** 2 h of Personal tasks). They apply to time the planner adds; your calendar events, pins and already-placed blocks stay. A sample "Lighter half-day" rule ships switched off.

### Shape of a day
| Rule | Default |
|---|---|
| Working hours | Mon–Fri 08–21, Sat–Sun 09–19 |
| Max planned work per day (training and breaks don't count) | 8 h weekdays, 4 h weekends |
| Max deep work (areas marked deep work, Work by default) per day | 6 h |
| Max time on one task per day (big tasks spread over days) | 3 h |
| Longest block | 3 h |
| Gaps | 30 min after deep work and around training, 15 min otherwise |
| Protected floating breaks | Lunch 60 min within 12–14, Dinner 45 min within 19–21 |
| Finish deadline tasks early (spread tasks aim for it) | 1 day |

### Where each category goes
Each area can have several preferred windows, tried in order, then its allowed window. Defaults:

| Category | Tried first (preferred) | Allowed (hard window) | Shortest new block |
|---|---|---|---|
| Work | 08:00–12:30 | 08:00–19:00 | 45 min |
| Personal | 17:00–20:00 | 09:00–20:00 | 30 min (small tasks batch into one block) |
| Training | 18:00–21:00, then 07:00–09:00 | 07:00–21:30 | 30 min |

### Placement order for each day, per task
1. Your existing calendar blocks with matching titles (the container titles you list per area in Settings, for example "Focus time").
2. Free room in blocks already planned for that category.
3. Growing a planned block (end only, up to 3 h).
4. A new block in each preferred window in turn, then anywhere in the hard window.
The next day is tried only after all of that fails, subject to the daily, deep-work, per-task and weekly caps (an area's own weekly maximum, if you set one).

### Training and budgets
- Training is an ordinary area: its tasks (under the headings mapped to Training, typically with a `repeat:` rule) get the same scoring, windows, grid hours, warnings and Re-plan options as everything else. It fills the container events you name for it (for example "Sport") like any area, and a new single-session block is named after the session. Differences: it's placed before breaks (dinner floats around it), a session is never split ("Keep tasks whole" in Settings → Areas, on for Training), a gap around it, and it doesn't count toward (or use up) the daily work cap.
- Repeating tasks are planned by their rule: weekday rules (`repeat:mon`, `repeat:3w:sun`) **on** their due day; interval rules (`repeat:weekly`, `repeat:3d`) anywhere in the period ending on the due date.
- **Postponed** tasks (`postpone:2026-11-20`, the 🌙 chip) aren't planned before that date; from then on they're ranked as usual.
- **Habits** (`3x/week`) become that many sessions per week, minus sessions already logged this week: each due at the end of its week, not before its slot (spread over the days left), one per day, each kept whole. Weeks cut off by the 14-day horizon only get the sessions inside it.
- Weekly minimums: an area with a weekly minimum and **reserve** switched on gets reserved blocks until the minimum (logged + planned) is reached.
- Warnings: overdue, deadline at risk, stale, doesn't fit in 14 days, budget behind/over, calendar conflict.

**Calendar connection:** Google Calendar is the default for new setups (it needs [your own OAuth client](../README.md#connect-google-gmail-and-calendar)). Existing setups keep their selected provider until you switch in Settings → Calendar. macOS Calendar uses EventKit via the bundled `native/calendar-helper` and can read Google calendars added in System Settings → Internet Accounts. Planner events are tagged (macOS: `[planner:<id>]` in the notes; Google: a hidden property); Sync never changes an untagged event, and your own events change only when you create, edit or delete them by hand. Protected calendars (the ones you list in Settings → Calendar, e.g. Birthdays or a class timetable) are never written.

**Your calendar edits win:** move or resize a planner event in your calendar and it becomes a pin at the new time; delete it and it isn't recreated (its time stays free until Re-plan; its work is planned elsewhere).

**Sync** (calendar header in automatic planning; ⋯ → Compare with the calendar in manual): covers today + 7 days, or the one day in day view. It writes blocks to the calendar named on each area (Settings → Areas; the defaults use a placeholder calendar called "Planner", so pick yours before the first sync), only touches events the planner created (hidden tag), and shows every add, move and remove for confirmation first. Container events and breaks are never written.

## Safety

- Vault edits change only the affected lines, re-located by task id on the current file, so concurrent edits elsewhere survive.
- Every save is committed to the vault's git history under your identity (`planner: …`), batched every few seconds; this can be turned off.
- Docs refuse to save over a file changed on disk since opening and show a diff before reformatting untouched Markdown.
- Update context never keeps anything without **Keep**. Undo takes back only the AI's own edits, so changes you (or the app) made to the same files since are kept; if a file can't be separated cleanly it's left alone and named.
- A calendar account that's offline or missing doesn't count as "you deleted those events": synced blocks are only dismissed when their calendar actually loaded.

## Cleaning up

Settings → General → **Clean up** sets how long the app keeps what it wrote itself (defaults, at least 7 days each): daily briefs (`tasks/briefs/`) 30 days, results posted by outside tools (`tasks/agent-output/`) 30 days after posting, and the app's own usage log (`metrics/` in its data folder) 90 days. **Clean up now…** lists every file past its limit, and only those; a click deletes them and **Undo** brings the same bytes back (kept in memory until the app quits; the vault's git history keeps the vault files anyway). A result still waiting in the feed (new) is never listed, and neither is any file whose age can't be read from its name or front matter. With auto-commit on, the deletion is one vault commit (`planner: clean up N old files`, the paths in its body) and Undo another. Home shows a prompt when something is due; **Later** hides it for a week. Nothing is ever deleted without the preview and a click. Checked tasks and weekly logs are not part of this.

## Time zones

Weekly files store times in UTC; the app shows everything in the computer's current zone, using the system's zone rules (daylight saving, past rule changes, half-hour offsets). Past work, pins and calendar events keep the real moment; working hours, breaks and day rules follow the local clock; a deadline ends at midnight in the zone on its line (`due:2027-01-31 tz:Europe/Zurich`), else in the default chosen in Settings, else wherever you are, and with a default chosen each new deadline records the zone you are in. Files written before this keep zone-less times until you convert them once in Settings → General → Time zone. The calendar can show hour columns for up to three zones you name (Settings → General → Time zone), your usual one included. A label stays with its zone: the saved zone the computer is in is the main column and the others sit beside it; somewhere not on the list, all of them stay beside the local column. **Planned trips** (Settings → General → Time zone): "from this date I'm in this zone", a return being another entry. Coming dates are then planned and shown in that zone (the travel date takes the arrival zone), and their events are written at those moments; the week view names the zone under such days, and its hour column follows today or the first day shown. Today and the past always follow the computer, so on the travel morning the day stays on the departure clock until macOS changes zone. Of the few night hours around a change, some belong to both dates (flying east, shown on the arrival date) or to neither (flying west). Entering times in another zone is not built yet.

### Switching calendar providers

Choose **Google Calendar** in Settings → Calendar. Google uses the same connection as Gmail. Set up the Google OAuth client in Settings → Mail and enable the Gmail and Google Calendar APIs. Reconnect there if the connection predates the Calendar List permission. Disconnecting Google disconnects both features.

AI Center reads one provider at a time. Calendars available only in macOS disappear from the app while Google is selected. Switching does not write to either provider. Previously synced time blocks stay in the planner and their original calendar events stay where they were. Sync and manual mirroring skip blocks already synced through the other provider. Edits and removals in AI Center while the original provider is inactive do not change those events. New blocks use the selected provider. Switching back restores the original provider's sync history.

### Calendar proposals

With Google selected and connected, the assistant can propose up to ten changes. Review each change on Home under **Calendar proposals**, then select **Accept all** or **Reject all**. A move or deletion can target a planner-tagged event or individual occurrence. Moving an event preserves whether it is timed or all-day. The executor applies approved changes in order and reports how many Google confirmed if it stops. Check Google Calendar for the result of an unconfirmed request before making another proposal. Pending proposals belong to the current app session and connection.

Task text supports inline KaTeX with `$…$`, and Settings → Areas lets you override the automatically assigned area hues.
