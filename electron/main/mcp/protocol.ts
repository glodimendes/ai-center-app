import { BRIEF_PROMPT_FILE, INBOX_FILE, PROTOCOL_FILE, START_FILE, TODOS_FILE } from '@shared/paths'

// The one work pattern every outside tool follows. Shipped as a vault file, repeated in the MCP server's
// instructions (for clients that load nothing else) and pointed to by the skill.

export const PROTOCOL_STEPS = `1. Start: call \`get_context\` (pass the project you are working on, if any). It returns where the vault is, what to load and the current priorities. Read only what the task needs.
2. Work where you are. Vault edits follow the vault's own rules.
3. Never add or change tasks by editing \`${TODOS_FILE}\` or \`${INBOX_FILE}\`: call \`propose_task\`. The user accepts it in the app.
4. At the end of a piece of work: call \`post_result\` once with the main outcome (what was done, where it is, what is open), not every step.
5. If real time was spent for the user, call \`log_work\` with the start and the minutes.
6. Never claim something was added, sent or completed because you proposed it.`

export const PROTOCOL_FILE_TEXT = `# Agent Work Protocol

How AI tools (CLIs, AionUI and others) work with this vault and report back to AI Center through its MCP server (\`ai-center\`).

${PROTOCOL_STEPS}
`

export const MCP_INSTRUCTIONS = `AI Center is the user's planner over their Markdown vault. Its entry point is \`${START_FILE}\` in the vault, and \`${PROTOCOL_FILE}\` holds this protocol:

${PROTOCOL_STEPS}`

/** Instructions to paste into the user's own scheduled tasks (Claude Code, Codex, AionUI…). The app doesn't run them. */
export const SCHEDULED_TASKS = [
  {
    title: 'Morning brief',
    when: 'Once a day, early.',
    prompt: `Write my daily brief into AI Center, using its MCP tools (\`ai-center\`).
1. Call get_context, then get_today. If ${BRIEF_PROMPT_FILE} exists in the vault, follow its instructions; {{date}}, {{calendar}} and {{email}} there stand for today, get_today's events and what you may read of my email.
2. Use only the calendar events get_today returns. Read email only if you have a read-only tool for it.
3. Call write_brief with source "daily-brief" and the sections "## Suggested Priorities", "## Emails / Attention" and "## Temporary Inbox Suggestions" ("- <task>" lines, or "- none").
Don't send, draft, label or delete anything, and don't edit files.`
  },
  {
    title: 'Email triage',
    when: 'As often as you like. Needs an email tool in that AI tool.',
    prompt: `Triage my recent email into AI Center, using its MCP tools (\`ai-center\`). Read only: never send, draft, label, archive or delete.
For each thread that needs an action from me (a reply, a decision, a deadline), call post_result once with source "email-triage", kind "email", ref set to the thread's id, a short title, a summary of who wants what by when, and suggested_tasks with the follow-up as one task line (add due:YYYY-MM-DD when there is a date).
Skip newsletters, receipts and anything that needs nothing from me. If nothing needs me, post nothing.`
  }
]

export const SKILL_MARK = '<!-- written by AI Center -->'

export const SKILL_TEXT = `---
name: ai-center
description: Work with the user's AI Center vault and planner. Use when the task concerns the user's tasks, plan, projects or personal context, and at the end of a piece of work to report the result, propose follow-up tasks or log time.
---
${SKILL_MARK}

Use the \`ai-center\` MCP tools:

${PROTOCOL_STEPS}
`
