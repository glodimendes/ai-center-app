# Home structure and assistant chat

Use one column with three jobs: **pick up my day**, **make the decisions waiting for me**, and **catch up on what changed**. Keep **Ask assistant** in a slim bar below the scroll area. Bring back a small conversation about today's work, with the deeper work still happening in outside tools.

## Home structure

| Option | Top to bottom | Trade-off |
|---|---|---|
| **Today first (recommended)** | Now / Next and timer → Today (focus, due, upcoming) → Needs your review → Updates → footer | Keeps the planner useful even on days with no AI output. Cap Today to a few visible rows so pending reviews stay close to the top. |
| Decision first | Now / Next → Needs your review → Today → Updates → footer | Good if people open Home to clear a queue. On busy mail days, other people's requests can crowd out the user's plan. |
| Planner only | Now / Next → Today → two links with counts for Inbox and Alerts → footer | Fastest to scan. Requires moving approvals to a clearly owned destination and adds a trip away from Home to review them. |

For **Today first**, make these moves:

- **Now / Next** keeps the timer and the immediate commitment. **Today** takes up to three priorities from the morning brief, due-today and recent overdue work, and a short **Coming up** list from the live calendar. Show a linked task once with its due label, skip the Next event in Coming up, and link to the Calendar for the full day. Keep week-ahead due counts in Tasks and totals in Calendar or Review. Drop the standalone stats line and its training-specific callout.
- **Needs your review** takes proposed tasks, brief inbox suggestions with an Add button, reply drafts, calendar bundles, and the unsaved wrap-up. Show each row's source and one review affordance. Count only pending decisions, once per item. Due tasks belong to Today. Newly discovered vault tasks still belong in Inbox. A posted result with a linked proposal can serve as evidence on the proposal row.
- **Updates** replaces **From the brief** with a short list of informational brief sections and outside results, collapsed by default. An email fact can appear here, while a linked reply draft lives in review. Keep result details and their existing affordances reachable from the row. Use Alerts for actual alerts and Review for saved wrap-ups and logged time.
- **Assistant run status** moves to one compact line reachable from the assistant sheet and the Home menu. Slot history and tool calls open there on demand. Show a failure only with its scope and a next step, such as retry mail triage. Keep setup and cleanup in the footer, with the agreed Settings dot for setup and a blocking vault or calendar issue above the day.

In the morning, use the brief when it arrives. Until then, Today shows live tasks and calendar items. In the evening, show any blocks left to log and surface the wrap-up review when it arrives. Collapse completed morning priorities and past schedule rows, retaining the link to the day's plan. Omit empty Updates, show a quiet “Nothing to review” line, and use “Nothing scheduled today” only when calendar data is available and empty. A failed or paused run has its own status.

## Chat while scrolling

| Placement | What the user sees | Trade-off |
|---|---|---|
| **Pinned bottom bar (recommended)** | A slim **Ask assistant** button below the Home scroll area. It opens a conversation sheet with a composer. Close it and return to the same scroll position and current conversation. | Always visible, including in a narrow window. The open sheet takes space, so keep it dismissible with Esc and return focus to the button. |
| Collapsible right panel | An Assistant button docks chat beside the day's rows. | Best for reading both at once on wide windows. Squeezes the one-column layout and needs a sheet fallback at small widths. |
| App-wide ⌘J overlay with a Home button | The same conversation opens from Calendar, Tasks, or Home. | Handy across views, but requires a clear context indicator and shortcut conflict check. Add it if people repeatedly leave other screens just to ask. |
| Expand the assistant line | An Assistant row opens a conversation inline, with a pinned header shortcut that jumps to it. | Keeps the feature in the page. The jump costs the user's place and mixes conversation with run history. |

Start with the Home sheet as a reversible pilot. It can answer “What changed in my plan?” or “Find the note behind this task” using today's plan and scoped, read-only vault retrieval, with links to the items it used. Keep the current conversation in memory for the app session. Start read-only, then add user-requested task proposals, reply drafts from explicitly selected mail context, and calendar bundles through the existing review surfaces once executor checks are verified. Accept adds the exact task. Send or Save as draft and Apply calendar bundle require a click on the exact content in the app window and go through the executor. Calendar bundles retain the ten-change cap and existing calendar guards. Code limits the chat tools to reads and proposals. Task completion, calendar writes, sending, and saving mailbox drafts are outside the chat role's permissions.

Use the same assistant name as scheduled brief, triage, and wrap-up, with a separate interactive session and a narrow allowlist. Default to the existing rule 7 Claude model, `claude-haiku-5-5`, at medium effort and with built-in tools disabled. If Codex is supported later, rule 7 calls for `gpt-5.6-luna` at medium effort under the app's restricted runner. Keep AionUI, Claude Code, and Codex over MCP as the place for longer or project-wide work. Their posted results and proposals still reach Home. Drop the idea of a general chat hub unless daily use shows the narrow sheet solves too little.

## Vault layout

- **Keep full order control.** Honor today's line order and add a `schedule` line. This preserves the most freedom, but makes Home's glance order dependent on a local file.
- **Keep the syntax, fix the main order (recommended).** Keep reading existing files and their optional titles. `now` still controls whether the strip appears in its fixed position. `triage` still resolves to a required Needs your review. Map the configured priorities match and title into Today. Preserve the relative order of informational `brief:` and `source:` rows inside Updates. A custom source can group informational results while its actionable proposals stay in review. Pending decisions stay visible regardless of layout. Keep the calendar preview, footer, and chat launcher app-owned.
- **Move layout entirely into Settings.** Makes configuration easier to discover but costs vault portability and needs a migration to preserve custom sources and headings.

Update the shipped example and the Edit Home layout help to explain the new ordering. Existing files can be read as-is. In particular, old `now` and `triage` positions no longer move the main sections under the recommended option.

## Open questions

1. On a typical opening, do you check the plan first or clear pending decisions? If reviews usually come first, put Needs your review immediately under Now / Next.
2. Is today's plan and vault context enough for the chat pilot, or is asking about a selected email essential from day one?
3. Do you rely on being able to reorder the main sections in the vault, or is controlling which brief and source rows appear enough?

**Confidence:** high on separating decisions from updates, medium on the section order and chat placement. Try the Today-first layout at morning and evening with an empty queue and a busy queue before building chat actions.
