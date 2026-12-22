# UI rework: mockups

Mockup first: no app code changes until the design is settled. Round 2 (2026-12-21): the user chose variant A with a green accent; variant B is dropped.

| File | What |
|---|---|
| `style-spec.md` | tokens for both themes, mapped onto `src/styles.css`; area and calendar colours; logo; theme switch; type, spacing, focus, motion; component rules |
| `variant-a.html` | Home and Calendar in the chosen design |
| `logo-options.html` | three logo marks (center, origin, root) at 16, 32 and 128px, in the sidebar and as app tiles, light and dark |
| `home-references.md` | U3: ten references for a calm "today" screen and the patterns taken from them |
| `home-v2.html` | U3 round 1: a less crowded Home in the same style (bar on top: Collapsed / Expanded, Clean / What moved, theme; `#open`, `#notes`, `#dark`, `#light`) |
| `home-structure-memo.md` | U3: brainstorm on Home's sections, the assistant chat and the layout file |
| `home-v3.html` | U3 round 2: Today first, Needs your review, Updates, the Ask bar and the chat (bar on top: Morning / Day / Evening / Empty / Chat open / ⌘J over Calendar, theme; `#morning`, `#evening`, `#empty`, `#chat`, `#cal`, `-dark`, `-light`; ⌘J and Esc work) |
| `polish-directions.html` | P1: two whole-app visual directions away from Motion, A Notebook (warm paper, serif titles, rules instead of cards) and B Mac utility (source list, unified toolbar, inset grouped lists). Same screens for each: shell and Home, Calendar week at 1200 and 720 px, Tasks by heading, Plan panel ready, New block dialog. Bar on top: direction and theme; `#a`, `#b`, `-dark`, `-light` |
| `logo/` | the marks as SVG (`logo-a.svg`, …), the app tiles (`logo-a-tile-light.svg`, `logo-a-tile-dark.svg`, …) and the chosen root mark's 16 px variant `logo-c-small.svg` |

Open a file in a browser. In `variant-a.html` the bar at the top switches Home / Calendar and System / Light / Dark (System follows macOS). URL shortcuts: `#cal`, `#dark`, `#light`, combinable (`variant-a.html#cal-dark`). Self-contained: no network requests, system fonts only, made-up data.

## The design in short

- Calm and neutral: grey surfaces, white cards, hairline borders; colour only where it carries meaning.
- Accent: the brand green (`#265537` light, `#367f53` dark buttons) with a green-to-teal gradient for today's date, the Now line and AI marks; primary buttons, the active nav icon and focus use the accent.
- Areas: nine hues without green or teal, assigned automatically and editable per area in Settings → Areas. Calendar events keep their calendar's own colour.
- Theme: follows macOS, with a System / Light / Dark switch in Settings → General.
- Logo: option (a) is a placeholder in the mockup until the user picks.

## What the builder needs

- **Tokens**: replace the values in `src/styles.css` `@theme` and its dark block, and add the new names (`raised`, `sidebar`, `hover`, `line-strong`, `grid`, `accent-btn`, `focus`, `gradient-accent`, status softs, `today-col`, `weekend`, `panel-side`, `math-bg`, the 9 area hues × 3). `gradient-accent` is a gradient: use it through `background`, not Tailwind `bg-<color>` classes.
- **Theme switch**: move the dark variant from the media query to `data-theme` on `<html>` (spec §1.5), add the Appearance setting and set `nativeTheme.themeSource`.
- **Area colours**: a hue per area in preferences (auto-assigned, Settings → Areas picker) and an `areaVars(hue)` helper that sets `--a`, `--a-soft`, `--a-ink`; a `calendarVars(color)` helper for events from the calendar's own colour. Replace `color + '22'` style alphas in `TimeGrid` and the all-day row.
- **Logo**: once picked, the sidebar mark goes into the sidebar component and the tile replaces the drawing in `scripts/make-icon.swift` (or the SVG is rasterised into `build/icon.icns`).
- **KaTeX**: add `katex` (npm, MIT) and import `katex/dist/katex.min.css`; its fonts ship with the package and get bundled by Vite (no CDN). Render `$…$` and `$$…$$` in the Markdown renderer used for the feed, brief and results (`src/lib/markdown.tsx` / `mdparse.ts`) and in task titles/notes, with `throwOnError: false` and `trust: false`; never change the vault line. Test: a title with `$` amounts of money (`$5 and $10`) must not turn into math (require no space after the opening `$` and before the closing one, as Pandoc does).
- **Fonts**: none to add; the system font stack stays.
- **Icons**: lucide stays, stroke 1.7 (already in `styles.css`).
- **No component library**: all of this fits the existing `ui.tsx` primitives (Button kinds, Header, Modal, Popover) plus a `Chip` and a `SegmentedControl`.
- **Out of scope here**: math in the Docs editor; other screens (Tasks, Inbox, Alerts, Docs, Review, Settings) follow the same spec.

## Open question for the user

Which logo: (a) center, (b) origin or (c) root?

Assumptions not yet checked with use: nine area hues are enough; the Now line in the accent instead of red is easy enough to find; calendar colours close to the accent green are still easy to tell apart from accent marks.

## Home v3 (U3): Today first

Proposal for round 2, built from `home-structure-memo.md` and the user's decisions of 2026-12-21. `home-v2.html` stays for comparison. One column (max ~720 px), a **fixed main order**, and a slim **Ask assistant** bar pinned under the scroll area. States in `home-v3.html`: Morning (before the brief), Day (busy), Evening (blocks to log, wrap-up), Empty, Chat open, ⌘J over Calendar.

Order, top to bottom:
1. **Now / Next**: the v2 strip with the timer button at the end.
2. **Today**: one card with up to four groups. *Focus*: up to 3 ranked priorities from the brief, rating thumbs in the group label. Before the brief, one quiet line: "Up to three priorities arrive with the morning brief at 07:00". *Left to log* (evening only): past blocks with Log as planned and Adjust on hover. *Due*: due today and recent overdue. *Coming up*: the next calendar items, at most 3, without the Next event. A task shown in Focus is not repeated in Due. The heading link "Open calendar →" replaces the header button.
3. **Needs your review** with a count: one row per decision. Each row shows its kind (Task, Inbox, Reply, Calendar, Wrap-up), its title, its source and time, and one review action (Accept, Add, Review reply, Review changes, Review wrap-up). Dismiss or Hide shows on hover. Rows open in place to the exact content (the reply text with Send / Save as draft / Edit / Discard; the wrap-up with Save). A calendar bundle opens the existing bundle review. When empty: "Nothing to review."
4. **Updates**: collapsed rows for informational brief sections and `source:` results, with a count or preview line and the time. Left out entirely when empty.
5. **Footer**: setup check (plus the Settings dot), cleanup, Edit the Home layout.

| v2 / today | v3 |
|---|---|
| Stats line | Dropped (totals stay in Calendar and Review) |
| "Focus today" section | Focus group inside Today |
| "Later today" | Coming up group inside Today, no Next duplicate |
| Assistant row with badge, slots, drafts, bundles, wrap-up | Drafts, bundles, wrap-up become rows in Needs your review. Run status becomes one line in that heading: three slot dots plus one phrase ("next run 07:00", "3 runs today"). On failure it names the scope and next step ("14:00 ran without mail · Retry"). Click opens a popover: slot times and states, Retry mail triage, Tool calls of the last run (collapsed), Pause runs. It is also in the ⋯ menu as "Assistant runs" |
| "Waiting for you" (proposals, results, due tasks) | Proposals → review. Results → Updates, unless a result belongs to a proposal (then it is a link on that row: "result: 6 sources"). Due tasks → Today |
| "From the brief" | Updates. Inbox suggestions with Add move to review |
| Header: "n blocks to log", Open calendar | Left to log group in Today, and the "Open calendar →" link in Today |
| — | Ask assistant bar (pinned) and an "Ask assistant ⌘J" item above Settings in the sidebar |

**Home layout file.** The format and `parseHome` stay the same. The main order is fixed. `now` shows or hides the strip. `triage` maps to Needs your review, which is always shown. `brief: Priorities` (a heading containing "priorit") feeds Focus and its title. Other `brief:` and `source:` lines become Updates rows in file order, using their titles. A `source:` proposal always goes to review. Update the shipped example and the Edit Home layout help so they say that line positions no longer move the main sections.

**Time of day.** Before the brief, Focus shows its waiting line and Today uses live tasks and calendar data. Updates is usually absent. In the evening, done focus items collapse into one summary row ("2 of 3 done · Show"), past schedule rows collapse behind "n earlier today", Left to log appears, and the wrap-up is the first review row, opened. "Nothing scheduled today" appears only when calendar data loaded and is empty. When the calendar is unavailable, say that instead.

### Assistant chat

- **Entry points.** The pinned Ask bar on Home; ⌘J on every screen, which toggles; the sidebar item. Check ⌘J against existing shortcuts before building.
- **One component, two anchors.** On Home the sheet rises from the bar across the column, max 720 px wide and about 80 % of the height, over a light scrim. On other screens it docks on the right (420 px) without a scrim, so the grid or list stays readable. On Calendar, proposed blocks are drawn dashed on the grid.
- **Context chip.** The chip shows where the chat was opened ("Home · Mon 21 Dec", "Calendar · week of 21 Dec"). × removes the chip, so the question goes in without that context.
- **Conversation.** One conversation is kept in memory for the app session, across screens. "New" clears it. Esc or × closes the sheet. Focus goes back to the opener, and Home keeps its scroll position.
- **Answers** are Markdown, followed by a "Used" row: links to the exact items read (events, tasks, notes, a mail, preferences). A click opens the item on its own screen.
- **Proposal cards** (task, reply draft, calendar bundle ≤ 10 changes) carry "Nothing happens until you click". The actions are Accept / Edit / Dismiss for a task, Send / Save as draft / Edit / Discard for a reply, and Apply n changes / Edit / Reject for a bundle. A pending card also appears in Needs your review, with source "Chat · time". It is one item counted once, so deciding in either place resolves both.
- **States to build:**

| State | What it shows |
|---|---|
| Closed | The Ask bar |
| Open and empty | Composer, plus 3 suggestions: "What changed in my plan?", "What's left for today?", "Find the note behind a task" |
| Thinking | A grey line with the step ("Reading today's plan…") and Stop |
| Answer | Markdown plus the Used links |
| Card pending | Footer with the hold note and the actions |
| Card done | Green footer, e.g. "Added to Tasks at 14:11 by your click", with an Open link. Bundle: "Applied 3 of 3", with a link to Calendar |
| Rejected / Dismissed | The card fades and shows a one-word state |
| Partial failure (bundle) | "Applied 1 of 3, stopped at: Reading (calendar is read-only)", with the changes listed by state and no auto-retry |
| Stale | "Your calendar or mail changed since this was proposed", with Ask again and no Apply. An approval is bound to the exact content |
| Error | "Assistant unavailable: sign-in missing", with a link to Settings → Assistant. On a mail error, say what is missing and keep answering from the plan |

- **Composer hint:** "Reads your plan and vault · can only propose". In code the chat role has read and propose tools only: no completing tasks, no calendar writes, no sending, no mailbox drafts. The executor does those after the click.

**Builder notes.** Reuse the v2 classes (`nowbar`, `list`, `row`, `glabel`, `foot`, `badge`, `bundle-row`). New classes: `runline`, `askbar`, `sheet` (`home` / `side`), `msg`, `uchip`, `pcard`. No new tokens. The Home nav count equals the Needs your review count. The sheet is `role="dialog"` with a focus trap while open, the Ask bar has `aria-haspopup="dialog"`, and the run popover closes on Esc and outside click. Keep the last list row clear of the pinned bar (bottom padding of about 96 px).

Assumptions not yet checked with use: three Coming up rows are enough; a run failure in the review heading gets noticed; the right-docked chat is wide enough for bundle cards; people find ⌘J without the sidebar item.

## Home v2 (U3, superseded by v3): what moved where

Proposal, not decided. One primary column (max ~720 px) instead of a full-width stack; nothing is removed, only moved or collapsed. Read top to bottom: what matters now, what waits for a click, the rest of the day, then reference material.

| Today on Home | In v2 |
|---|---|
| Greeting, date, "Something was missed", ⋯, Open calendar | Greeting and date; "n blocks to log", ⋯, Open calendar. "Something was missed" moves into the assistant panel's footer and the ⋯ menu |
| Setup check banner (top) | Quiet footer line with Review / Add it / Hide, plus a warn dot on Settings in the sidebar. A blocking problem (vault missing, calendar access lost) stays a banner on top |
| Cleanup reminder | Footer line with Preview |
| Stats line (planned, first event, training, due this week) | In the heading of "Later today" as grey meta |
| Now / Next card | Compact two-cell strip on top, timer button at the end |
| Brief priorities card | "Focus today": top 3 ranked rows, "Show n more"; rating thumbs in the heading |
| Daily assistant panel (slot list, full wrap-up, last run, tool calls, drafts, bundles) | First row of "Waiting for you": one status line (summary, three slot dots, badge "n to review" = wrap-up + drafts + bundles). Expanded: one row each for the wrap-up (preview line, full text behind Show, Save wrap-up), each reply draft (Review reply → Send / Save as draft / Edit / Discard), each calendar bundle (Review changes → the exact bundle, Apply n changes / Reject all). Run details (slot times and states, last run summary, allowed/refused) behind a second disclosure, tool calls behind a third; Run mail triage now in its footer |
| Feed "To triage": proposals, results, overdue and due today | Same list under "Waiting for you": proposals as one row with Accept (Dismiss on hover); results as one line (source dot, title, preview, time), body with math and Done / Open / Dismiss / rating on expand; due tasks first 2 rows + "Show n more" |
| Brief cards from `home-layout.md` (Email, Temporary inbox, `source:` cards) | "From the brief": one collapsed row each, in layout order, with a count in the row ("4 points · 2 need a reply"); Add buttons for inbox suggestions inside |
| Edit the Home layout (⋯) | Still in ⋯, plus a footer link |

**Home layout file stays valid.** `parseHome` and the line format don't change. Mapping: `now` → the Now/Next strip; `triage` → "Waiting for you" (always shown, the assistant row always first in it); `brief: Priorities` → "Focus today" (a brief section whose heading contains "priorit" gets the ranked style); other `brief:` and `source:` lines → collapsed rows in "From the brief", in file order. The `wide` flag and the two-column pairing in `Brief.tsx` go away: everything is one column. "Later today" is a fixed part after `triage` (or a new optional `schedule` line, if the user wants to place it; open question).

**Builder notes.** Rows use `<details>`/`<summary>` or a button with `aria-expanded`; two disclosure levels at most (run details → tool calls is the one exception, both in the assistant). Secondary row actions show on hover and on keyboard focus (`:focus-within`), always on touch. Remember open/closed per section for the day in renderer state, not in the vault. The badge count on the assistant row and the count on the Home nav item use the same sum (items waiting for a click). Empty states: an empty "Waiting for you" collapses to one grey line "Nothing waits for you"; an empty brief section disappears. New classes only (`nowbar`, `list`, `row`, `badge`, `glabel`, `foot`); no new tokens.

Assumptions not yet checked with use: three priorities are enough before "Show more"; one-line result previews are enough to decide whether to open them; the setup check in the footer is still seen.

## Polish directions (P1, 2026-12-22)

`polish-directions.html` shows two looks for the whole app. Both keep the green accent, the root logo, light and dark, Home v3's order and the decisions of 22 Dec. These are the calendar task drawer closed by default with a slot picker, neutral work blocks with an area edge, events in their calendar's colour, dashed green proposals and logged time as a check and its time. Plan is dated and separate from the ⌘J chat, and Tasks opens as a heading list. The maintainer picks A or B (or a mix); the chosen one then updates `style-spec.md` tokens (surfaces, type, selection) before any build. Neither direction uses chips or tinted pills in lists, and counts appear only on Home's review queue.
