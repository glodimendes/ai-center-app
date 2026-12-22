# Home: references for a calmer "today" screen

Short research for U3 (2026-12-21). Links only, no copied images. What each does to stay calm, and what Home takes from it. Entries marked *(from knowledge)* were not re-checked on the web in this pass.

| # | Reference | What makes it calm | Take for Home |
|---|---|---|---|
| 1 | [Things 3, Today and This Evening](https://culturedcode.com/things/features/) | One list. Calendar events are grouped at the top, to-dos under them, "This Evening" as a separate block at the bottom. No dashboard cards, no stats. | One primary column; the day's fixed things first, later things grouped at the end. |
| 2 | [Linear, "A calmer interface for a product in motion" (2026)](https://linear.app/now/behind-the-latest-design-refresh) and the [2024 redesign](https://linear.app/now/how-we-redesigned-the-linear-ui) | Navigation and chrome a few notches dimmer so the work area leads; softer borders; tighter rows. Inbox rows are one line, details open on the side. | Quiet header; triage items as one-line rows that open in place. |
| 3 | [Sunsama, daily list and Focus mode](https://sunsama.com/features/focus-mode) | Separate layers: planning, the day's list, and a single-task Focus view. Planning is a guided routine, not always on screen. | "Now" at the top as the focus line; planning and wrap-up are separate flows, not inline text. |
| 4 | [Amie](https://blakecrosley.com/guides/design/amie) | "Collapse what you don't need": every side panel can go to zero width; near-white surfaces, colour used sparingly. | Panels that are rarely needed (run details, setup) start collapsed. |
| 5 | [Apple HIG, disclosure controls](https://developer.apple.com/design/human-interface-guidelines/disclosure-controls) | Hide details until they are relevant; keep the most-used controls on top; label what is hidden ("Show details"). | Every collapsed part says what it hides and how many ("Tool calls · 17", "Show the wrap-up"). |
| 6 | [Nielsen Norman Group, progressive disclosure](https://www.nngroup.com/articles/progressive-disclosure/) *(from knowledge)* | Primary options first, secondary ones one click away; at most two levels. | Two levels only: a row, then its details. No nested accordions. |
| 7 | [Notion Calendar](https://www.notion.com/product/calendar) *(from knowledge)* | The menu-bar view shows only the next event and a join button; the day is one quiet column with time on the left. | A compact Now / Next line instead of a big card. |
| 8 | [Raycast](https://www.raycast.com/) *(from knowledge)* | Everything is one list with a single highlighted row; actions live in one menu (⌘K) instead of buttons on every row. | Row actions show on hover / focus; one primary button per row at most. |
| 9 | [Linear changelog, Inbox density (2024)](https://linear.app/changelog/2024-03-20-new-linear-ui) | Higher density and contrast in the Inbox: more rows readable at once without more chrome. | Counts and one-line previews instead of full bodies. |
| 10 | Up.computer task list *(from use)* | Tasks show a status pill and a one-line output; the full output opens on click. | Assistant runs as one status line with a badge; the long text behind "Show". |

## Patterns we apply

1. **One primary column** (max ~720 px), read top to bottom: now → what waits for a click → the rest of the day. No two-column card grid.
2. **Counts before lists.** Sections show a count in their heading and the first few rows; "Show n more" for the rest.
3. **Progressive disclosure, two levels.** Row → details in place. Long AI text (wrap-up, results) is never shown in full by default.
4. **Quiet chrome.** Status and stats are small grey text in the place they explain, not a line of their own at the top.
5. **Out-of-the-way secondary info.** Setup check, cleanup reminder, run details and tool calls move to a footer line or a disclosure; a blocking problem (vault missing) still shows on top.
6. **Quiet empty states.** An empty section collapses to one grey line ("Nothing waits for you") or disappears.
