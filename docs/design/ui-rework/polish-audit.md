# P0 UI/UX polish audit

## Not Motion

Motion's public guides show a left navigation rail, a calendar with events and tasks together, a display option to hide tasks, and right-side controls. Its Agenda puts the day grid alongside work and opens task details on the right. Motion documents dragging a task onto the grid to give it a fixed time and automatically rescheduling the rest as inputs change. The overlap is strongest in the way AI Center asks the user to work. The current Motion comparison is based on public product material. [Sidebar](https://www.usemotion.com/help/getting-started/navigation-basics/sidebar-navigation-guide) · [Calendar display](https://www.usemotion.com/help/getting-started/display-options) · [AI Agenda](https://www.usemotion.com/help/time-management/ai-agenda/ai-agenda-how-to-guide) · [Dragging tasks](https://www.usemotion.com/help/project-management/task/tasks-how-to-guide) · [Auto-scheduling](https://www.usemotion.com/help/time-management/auto-scheduling)

| Overlap | Direction |
| --- | --- |
| Calendar grid between calendar sources and a right-hand task list, with drag-to-schedule | Give the grid the full content width by default. Open a small task picker from the selected slot or the new-block sheet. Keep the optional task drawer for users placing several blocks in one sitting. |
| Events and work blocks compete for attention in filled weeks | Render planned work on a neutral surface with a narrow area marker. Keep calendar tints on events, a check and time for recorded work, and a dashed green edge for proposals. Let open hours look open. |
| Plan looks like a one-click scheduler, then opens a conversation | Use “Preview plan” and show the date range at the top. Put the deterministic preview first and an optional instruction behind “Adjust this preview.” Show changes before the explicit Accept click. |
| Task board columns, status counts and busy task rows | Start in a readable list grouped by the user's Markdown headings. Show title, completion and one useful date or estimate. Open task details for the other metadata. Keep Board as a secondary view. |
| Side navigation, alert counts and nested rails resemble a project management workspace | Keep the familiar Mac sidebar and Home v3's hierarchy. Use the active surface and green icon as the selection cue, reserve counts for actionable queues and move calendar sources to one toolbar menu. |
| Tinted controls and dense metadata make priority hard to judge | Use the style spec's neutral surfaces and green for the primary decision. Express overdue or selected in words or shape as well as colour. Drop decorative chips and repeated source labels. |

## Findings by screen

Evidence paths are relative to the repository root under `.dev-vault/polish-audit/` and local to this checkout. Widths refer to the renderer viewport. Dark and light were applied to the renderer, so native chrome and system dialogs are outside the comparison. High means a primary action is obscured or hard to complete, medium means repeated friction, and low means localized polish.

| Screen | Severity | What the user sees | Fix | Screenshot |
| --- | --- | --- | --- | --- |
| Home | High | “Something was missed” gives no object or next action, while multiple review rows compete with Today. | Name the missed item in the status and link to it. Keep Now / Next first and preserve the review queue's explicit action labels. | `light-1200-Home.png` |
| Home | Medium | A task proposal displays `due:2026-12-21` as metadata next to the title. | Render recognized metadata as “Due Dec 21” everywhere outside raw Markdown editing and preserve the source text. | `light-1200-Home.png` |
| Assistant | High | The Home composer, sidebar “Ask assistant” and Calendar Plan composer look like three ways to ask for the same change. | Label Assistant as the place to ask about the vault and Plan as a dated preview surface. Include the current context in the composer and show all proposed changes before approval. | `light-1200-Chat.png`, `light-1200-Plan.png` |
| Calendar | High | At 720 px the date truncates to “Dec…” while the toolbar retains date navigation, the mode selector, Alerts, Plan and Tasks. | Put date and navigation together, keep a single view selector, and move calendar sources and secondary commands into labeled menus. | `dark-720-Calendar.png` |
| Calendar tasks | High | Search, quick add and narrow wrapped task titles take up grid space during placement. | Close the drawer by default and add “Schedule…” to task commands with a keyboard-accessible time picker. | `light-1200-Task-pane.png` |
| Plan | High | “My usual,” “Deadlines first,” an instruction box and a scope selector appear before the user sees what will move. | Show selected dates, one preview action, and a result with adds/moves/removals, plus inline progress, failure and retry states. | `light-1200-Plan.png` |
| New event / block | Medium | Two modes share a small form and a disabled Save, with compact date/time controls. | Label start and end explicitly, state where this item goes, and show what must be filled before Save. Use the same locale convention as the grid. | `light-1200-New-slot.png` |
| Tasks | Medium | Board columns give empty statuses a large share of the window while titles and deadline labels compete in populated cards. | Default to the heading list, with one metadata line per task and details one click or keystroke away. | `light-1200-Tasks.png` |
| Inbox | Medium | The capture box is clear, but existing raw ideas look like plain text and their next action is easy to miss. | Show a consistent row action for turning an idea into a task, including on keyboard focus. Group dates using the same short day format as Tasks. | `dark-720-Inbox.png` |
| Alerts | Medium | “7 to look at,” ISO dates and repeated postponement buttons make the urgency hard to scan. | Name the categories, show a human-readable due date and keep one visible next step with alternatives in a menu. | `light-1200-Alerts.png` |
| Docs | Medium | At entry, the file browser consumes space beside a mostly empty editor. | At narrow widths use a file list that opens into the editor with a visible Back control. Widen the readable editor surface on desktop. | `dark-720-Docs.png` |
| Review | Medium | “Weekly review · 2026-W52,” “+0m” and “No taps yet” read like storage or instrumentation labels. | Lead with the date range and the week's one review action. Describe empty logging and usefulness data in plain language. | `light-1200-Review.png` |
| Settings | Medium | Settings categories become a horizontal strip with labels beyond the viewport, above a dense schedule form. | Use a labeled category switcher at narrow width and show immediately saved settings separately from preferences that require Save. | `dark-720-Settings.png` |
| Shared dialogs | High | The backdrop visually blocks the app, but the shared Modal has no dialog role, focus trap or return-focus mechanism in its implementation. | Give each dialog an accessible title, move and contain focus, then restore it to the opener on Escape or close. | `light-1200-New-slot.png` (visual state), `src/components/ui.tsx` (implementation) |
| Shared controls | Medium | Icon-only controls and faint labels are easy to miss, especially in dark and narrow layouts. | Verify both themes against the spec's 4.5:1 text target and 28 px dense-control targets. Give icon buttons accessible names and visible focus. | `dark-720-Calendar.png` |

## Builder batches

1. **Calendar layout and placement.** Calendar toolbar, task drawer default and slot-first entry. At 720 px the date, view and New remain reachable and the user can place a task by keyboard.
2. **Plan and Assistant.** Dated preview, distinct labels, explicit diff and timely feedback. Test empty, generating, failed and ready states. Applying a proposal still requires the user's click on the exact reviewed action.
3. **Tasks and daily queues.** Simplify task metadata and action hierarchy in Tasks, Home, Inbox and Alerts. Keep titles verbatim in storage and cover recognized tokens in proposal previews.
4. **Shared controls and secondary screens.** Fix modal semantics and focus, date formatting, dark contrast and narrow Docs, Settings and Review. Use the style spec's existing type and spacing tokens.

## Decisions for the maintainer

| Decision | Options and trade-offs | Recommendation |
| --- | --- | --- |
| Keep the Calendar task panel? | Docked is fastest for repeated drag but costs width. Optional drawer adds a click and gives the grid room. Remove it and rely on the slot picker, which simplifies the app but slows bulk placement. | Optional drawer and slot-first placement. |
| How far to distinguish work blocks from events? | Keep area fills for fast scanning but a busy week stays loud. Neutral fills with area edges preserve identity and give the grid room. Hide work blocks by default for maximum quiet at the cost of losing the day's plan. | Neutral fills with area edges and distinct proposal/log markers. |
| Where should natural-language planning live? | Keep the standalone Plan composer for speed at the cost of overlap. Put it in Assistant for one chat entry point but lose immediate calendar scope. Put an optional instruction in the dated preview flow, adding one disclosure step. | Optional instruction inside Preview plan. Keep Assistant for questions across the vault. |
| What should Tasks open to? | Board gives status overview and consumes width. Heading list fits the Markdown model and small windows. Remember the last choice, which helps regular users but leaves the first-run default undecided. | Heading list on first use, then remember the choice. |

## Coverage

Dev build at `5516a2f`, following the C1 changes on `mvp`. Capture evidence stays local because the dev data contains realistic names and calendar labels. The review used a renderer sweep and targeted component inspection. Screenshots cover all eight primary destinations plus representative dialogs and panels. The three-day view was captured at the initial desktop width only. Separate quick capture, populated approval dialogs, provider error states and startup setup were outside the screenshot matrix, along with live Google/mail actions, model calls, real drag, VoiceOver and measured latency or contrast.
