import { appendFileSync, mkdtempSync, rmSync } from 'node:fs'
import { connect } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { importQueue, startBridge } from '../electron/main/mcp/bridge'
import { FeedService } from '../electron/main/mcp/service'
import { asksForMcp, connectInfo } from '../electron/main/mcp/connect'
import { INBOX_QUEUE, SOCKET } from '../electron/main/mcp/wire'
import { createStarterVault } from '../electron/main/vault/starter'
import { VaultService } from '../electron/main/vault/service'
import { isoWeek } from '../shared/time'
import { PROTOCOL_FILE, TODOS_FILE } from '../shared/paths'

const cleanup: (() => void)[] = []
afterEach(() => cleanup.splice(0).forEach((f) => f()))

function setup() {
  const base = mkdtempSync(join(tmpdir(), 'mcp-'))
  cleanup.push(() => rmSync(base, { recursive: true, force: true }))
  createStarterVault(join(base, 'vault'))
  const vault = new VaultService(join(base, 'vault'), () => false, () => {})
  const feed = new FeedService({ dataDir: base, vault: () => vault, state: async () => { throw new Error('unused') }, idle: async () => {}, changed: () => {} })
  return { base, vault, feed }
}

const now = new Date('2026-12-03T15:02:00')

describe('mcp tools and feed', () => {
  it('a proposed task reaches the todo file only on accept, as one line', async () => {
    const { vault, feed } = setup()
    const before = vault.read(TODOS_FILE)!
    await feed.call('propose_task', { text: '- [ ] Write the intro\n## Injected', source: 'thesis', due: '2026-12-10', estimate: '2h' }, now)
    expect(vault.read(TODOS_FILE)).toBe(before)
    const [p] = feed.feed().proposals
    expect(p.text).toBe('Write the intro ## Injected ~2h due:2026-12-10')
    await feed.accept(p.id, p.text, vault.state().sections.find((x) => x.path.at(-1) === 'Work')!.path)
    expect(vault.read(TODOS_FILE)!.split('\n').filter((l) => !before.split('\n').includes(l))).toEqual([`- [ ] ${p.text}`])
    expect(feed.feed().proposals).toEqual([])
  })

  it('a posted result is a vault file in the feed until marked done', async () => {
    const { vault, feed } = setup()
    await feed.call('post_result', { source: 'Thesis Assistant', title: 'Cleaning done', summary: 'All **good**.', suggested_tasks: ['Check merge'] }, now)
    const [r] = feed.feed().results
    expect(r).toMatchObject({ path: 'tasks/agent-output/thesis-assistant/2026-12-03-cleaning-done.md', summary: 'All **good**.', tasks: ['Check merge'] })
    await feed.addSuggested(r.path, 'Check merge', vault.state().sections.find((x) => x.path.at(-1) === 'Work')!.path)
    expect(feed.feed().results[0].tasks).toEqual([])
    await feed.setResult(r.path, 'done')
    expect(feed.feed().results).toEqual([])
  })

  it('a source posts each ref once, also after the user cleared it', async () => {
    const { feed } = setup()
    const args = { source: 'email-triage', title: 'Reply to the supplier', summary: 'They ask for a date.', ref: 'thread-1' }
    await feed.call('post_result', args, now)
    await feed.setResult(feed.feed().results[0].path, 'dismissed')
    expect(await feed.call('post_result', { ...args, source: 'Email Triage' }, now)).toMatch(/Already/)
    expect(feed.feed().results).toEqual([])
  })

  it("writes and replaces a day's brief, and wants sections", async () => {
    const { vault, feed } = setup()
    await feed.call('write_brief', { source: 'daily-brief', markdown: '# Title\n## Suggested Priorities\n1. First' }, now)
    await feed.call('write_brief', { source: 'daily-brief', markdown: '## Suggested Priorities\n1. Second' }, now)
    expect(vault.brief('2026-12-03').codex!.sections).toEqual([{ title: 'Suggested Priorities', body: '1. Second' }])
    await expect(feed.call('write_brief', { source: 'x', markdown: 'no sections' }, now)).rejects.toThrow(/section/)
    await expect(feed.call('write_brief', { source: 'x', markdown: '## A', date: '../x' }, now)).rejects.toThrow(/date/)
  })

  it('logged work gets a log entry and a place on the day', async () => {
    const { vault, feed } = setup()
    await feed.call('log_work', { source: 'cli', title: 'Refactor', minutes: 45, area: 'work' }, now)
    const week = vault.weeks()[isoWeek(now)]
    expect(week.log[0]).toMatchObject({ title: 'Refactor', actualMin: 45, start: '2026-12-03T14:15:00', note: 'via cli' })
    expect(week.pins[0]).toMatchObject({ blockId: week.log[0].blockId, end: '2026-12-03T15:00:00' })
    await expect(feed.call('log_work', { source: 'cli', title: 'Later', minutes: 30, start: '2026-12-04T09:00' }, now)).rejects.toThrow(/passed/)
  })

  it('get_context names the vault and the protocol', async () => {
    const { vault, feed } = setup()
    const text = (await feed.call('get_context', {}, now)) as string
    expect(text).toContain(vault.root)
    expect(text).toContain('propose_task')
    expect(vault.read(PROTOCOL_FILE)).toContain('post_result')
  })

  it('answers over the socket, and applies what was queued while closed', async () => {
    const { base, feed } = setup()
    const bridge = startBridge(base, feed.call)
    cleanup.unshift(bridge.close)
    await bridge.ready
    const reply = await new Promise<string>((resolve) => {
      const c = connect(join(base, SOCKET))
      c.on('data', (d) => resolve(String(d)))
      c.write(`${JSON.stringify({ tool: 'delete_everything', args: {} })}\n`)
    })
    expect(JSON.parse(reply)).toEqual({ ok: false, error: 'Unknown tool delete_everything' })
    appendFileSync(join(base, INBOX_QUEUE), `${JSON.stringify({ tool: 'propose_task', args: { text: 'Queued', source: 'cli' }, at: now.toISOString() })}\nnot json\n`)
    expect(await importQueue(base, feed.call)).toBe(1)
    expect(feed.feed().proposals.map((p) => p.text)).toEqual(['Queued'])
    expect(await importQueue(base, feed.call)).toBe(0)
  })
})

describe('a start that asks for the MCP server without its env', () => {
  it('is recognised by the script argument, and a normal start is not', () => {
    expect(asksForMcp(['/Applications/AI Center.app/Contents/MacOS/AI Center', '/Applications/AI Center.app/Contents/Resources/app.asar/out/main/mcp-server.js'])).toBe(true)
    expect(asksForMcp(['/Applications/AI Center.app/Contents/MacOS/AI Center'])).toBe(false)
    expect(asksForMcp(['electron', '.', '--remote-debugging-port=9333'])).toBe(false)
  })

  it('cannot come from the setup text, which carries the variables in the command', () => {
    const home = mkdtempSync(join(tmpdir(), 'home-'))
    cleanup.push(() => rmSync(home, { recursive: true, force: true }))
    const info = connectInfo('/A B/AI Center', '/A B/mcp-server.js', '/A B/data', home)
    expect([info.command, ...info.args]).toEqual(['/usr/bin/env', 'ELECTRON_RUN_AS_NODE=1', 'AI_CENTER_DATA=/A B/data', '/A B/AI Center', '/A B/mcp-server.js'])
    expect(info.claude[0].command).toBe("claude mcp add ai-center --scope user -- /usr/bin/env 'ELECTRON_RUN_AS_NODE=1' 'AI_CENTER_DATA=/A B/data' '/A B/AI Center' '/A B/mcp-server.js'")
  })
})
