import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import type { ConnectInfo } from '@shared/feed'
import { SCHEDULED_TASKS, SKILL_MARK, SKILL_TEXT } from './protocol'

/** Claude Code config folders in the home folder: the default one and any other profile (`~/.claude-work`). */
function claudeDirs(home: string): string[] {
  const found = readdirSync(home).filter((n) => /^\.claude(-[\w-]+)?$/.test(n) && (n === '.claude' || existsSync(join(home, n, 'settings.json')) || existsSync(join(home, n, '.claude.json'))))
  return (found.includes('.claude') ? found : ['.claude', ...found]).map((n) => join(home, n))
}

const skillFile = (dir: string) => join(dir, 'skills', 'ai-center', 'SKILL.md')

const quote = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`

export function connectInfo(command: string, script: string, dataDir: string, home = homedir()): ConnectInfo {
  const args = [script]
  const env = { ELECTRON_RUN_AS_NODE: '1', AI_CENTER_DATA: dataDir }
  const add = [
    'claude mcp add ai-center --scope user',
    ...Object.entries(env).map(([k, v]) => `-e ${k}=${quote(v)}`),
    '--',
    quote(command),
    ...args.map(quote)
  ].join(' ')
  return {
    command,
    args,
    env,
    claude: claudeDirs(home).map((dir) => ({
      dir,
      command: dir === join(home, '.claude') ? add : `CLAUDE_CONFIG_DIR=${quote(dir)} ${add}`,
      skillInstalled: existsSync(skillFile(dir))
    })),
    codex: [
      '[mcp_servers.ai-center]',
      `command = ${JSON.stringify(command)}`,
      `args = ${JSON.stringify(args)}`,
      '',
      '[mcp_servers.ai-center.env]',
      ...Object.entries(env).map(([k, v]) => `${k} = ${JSON.stringify(v)}`)
    ].join('\n'),
    json: JSON.stringify({ mcpServers: { 'ai-center': { command, args, env } } }, null, 2),
    skill: SKILL_TEXT,
    scheduled: SCHEDULED_TASKS
  }
}

/** Writes the skill into one Claude profile. A skill of that name the app didn't write is left alone. */
export function installSkill(dir: string, home = homedir()) {
  if (!claudeDirs(home).includes(dir)) throw new Error('Not a Claude profile folder.')
  const file = skillFile(dir)
  if (existsSync(file) && !readFileSync(file, 'utf8').includes(SKILL_MARK)) throw new Error(`${file} exists and wasn't written by AI Center. It was left as it is.`)
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, SKILL_TEXT)
}
