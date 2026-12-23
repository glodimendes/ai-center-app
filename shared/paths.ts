// Every vault path the app knows, relative to the vault root. Code, prompts and UI texts import these
// instead of repeating literals, so a change of the vault layout is a change to this file only.

// Top level
/** Entry point for AI tools: what to load for which task, and the rules. */
export const START_FILE = 'AGENTS.md'
/** One-line pointer so Claude Code loads START_FILE (`@AGENTS.md`). */
export const CLAUDE_FILE = 'CLAUDE.md'
export const PROJECTS_DIR = 'projects'
/** A project's hub: the note directly in the projects folder. The user's file; the app writes only its deadline line, on a click. */
export const hubFile = (project: string) => `${PROJECTS_DIR}/${project}.md`
/** Hub lines the app reads: `Status: active | paused | done | archived` and `Deadline: YYYY-MM-DD`. */
export const HUB_STATUS_LABEL = 'Status:'
export const HUB_DEADLINE_LABEL = 'Deadline:'
export const WORKFLOWS_DIR = 'workflows'
export const CONTEXT_DIR = 'context'
export const TASKS_DIR = 'tasks'
export const PROMPTS_DIR = 'prompts'
export const DECISIONS_DIR = 'decisions'
export const REFERENCES_DIR = 'references'
/** Optional, the user's file: a project's dashboard spec (shared/dashboard.ts), a part of its hub. The app only reads it. */
export const dashboardFile = (project: string) => `${PROJECTS_DIR}/${project}/dashboard.md`
/** Optional, the user's file: a project's dashboard as a web page, shown in a sandboxed frame. The app only reads it. */
export const dashboardPageFile = (project: string) => `${PROJECTS_DIR}/${project}/dashboard.html`

// Rules every assistant follows (read by Update context)
export const RULES_FILE = `${WORKFLOWS_DIR}/assistant-file-update-rules.md`
export const MAINTENANCE_FILE = `${WORKFLOWS_DIR}/context-maintenance.md`
/** How outside AI tools work with the vault and report back through the MCP server. */
export const PROTOCOL_FILE = `${WORKFLOWS_DIR}/agent-work-protocol.md`
/** Optional: the sections of Home and their order (shared/home.ts). The user's file. */
export const HOME_LAYOUT_FILE = `${WORKFLOWS_DIR}/home-layout.md`

// Context
export const ABOUT_ME_FILE = `${CONTEXT_DIR}/about-me.md`
export const GOALS_FILE = `${CONTEXT_DIR}/goals-and-direction.md`
/** Its "## Active Priority Areas" list is shown in Review. */
export const PRIORITIES_FILE = `${CONTEXT_DIR}/current-priorities.md`

// Tasks (user-owned files; edited line by line)
export const TODOS_FILE = `${TASKS_DIR}/daily-todos.md`
export const INBOX_FILE = `${TASKS_DIR}/braindump-inbox.md`

// Tasks (app-owned folders; no AI edits them)
export const BRIEFS_DIR = `${TASKS_DIR}/briefs`
export const briefFile = (date: string) => `${BRIEFS_DIR}/${date}.md`
export const WEEKLY_DIR = `${TASKS_DIR}/weekly`
export const weeklyFile = (week: string) => `${WEEKLY_DIR}/${week}.md`
export const PLANNER_DIR = `${TASKS_DIR}/planner`
export const PREFERENCES_FILE = `${PLANNER_DIR}/preferences.md`
export const AGENT_OUTPUT_DIR = `${TASKS_DIR}/agent-output`
/** In the app's own data folder, not the vault: the usage log, one file per day. */
export const METRICS_DIR = 'metrics'
export const ARCHIVE_DIR = `${TASKS_DIR}/archive`
export const archiveFile = (year: string) => `${ARCHIVE_DIR}/done-${year}.md`
export const APP_OWNED_DIRS = [BRIEFS_DIR, WEEKLY_DIR, PLANNER_DIR, AGENT_OUTPUT_DIR, ARCHIVE_DIR]

// Prompts
export const BRIEF_PROMPT_FILE = `${PROMPTS_DIR}/daily-brief.md`

/** Disposable section search databases live in app data. */
export const VAULT_SEARCH_PREFIX = 'vault-search-'
