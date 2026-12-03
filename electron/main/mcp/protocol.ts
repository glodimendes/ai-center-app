import { INBOX_FILE, PROTOCOL_FILE, START_FILE, TODOS_FILE } from '@shared/paths'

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

export const SKILL_MARK = '<!-- written by AI Center -->'

export const SKILL_TEXT = `---
name: ai-center
description: Work with the user's AI Center vault and planner. Use when the task concerns the user's tasks, plan, projects or personal context, and at the end of a piece of work to report the result, propose follow-up tasks or log time.
---
${SKILL_MARK}

Use the \`ai-center\` MCP tools:

${PROTOCOL_STEPS}
`
