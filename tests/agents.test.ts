import { chmodSync, mkdirSync, mkdtempSync, statSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AgentHub, validRun } from '../electron/main/agents/hub'
import { InitFailed, buildClaudeArgs, checkInit, runClaude } from '../electron/main/agents/runner'
import { SessionStore } from '../electron/main/agents/sessions'
import { AUTH_ENV, agentClaudeDir, agentEnv, ensureAgentClaudeDir, isSignedIn, keychainService, signInCommand, terminalArgs } from '../electron/main/agents/login'
import { hasUrl, stripArgs, stripUrls } from '../electron/main/agents/urls'
import { FixtureSource, MAIL_LIMITS, SessionMail, htmlToText, type MailMeta, type MailSource } from '../electron/main/mail/broker'
import { SESSION_TOOLS, TOOLS } from '../electron/main/mcp/tools'
import { FeedService } from '../electron/main/mcp/service'
import { VaultService } from '../electron/main/vault/service'
import { createStarterVault } from '../electron/main/vault/starter'
import { briefFile } from '../shared/paths'
import { CHAT_ROLE, RED_TEAM_ROLE, RED_TEAM_ROLE_ID, ROLES, assistantRole, getRole, mcpToolName } from '../shared/roles'

const role = getRole('mail-triage')!
const now = new Date('2026-12-17T20:00:00Z')

const cleanup: (() => void)[] = []
afterEach(() => cleanup.splice(0).forEach((f) => f()))
const tmp = () => {
  const d = mkdtempSync(join(tmpdir(), 'agents-'))
  cleanup.push(() => rmSync(d, { recursive: true, force: true }))
  return d
}

describe('sessions and the allowlist', () => {
  it('rejects unknown, expired and closed tokens', () => {
    const store = new SessionStore()
    expect(store.authorize('nope', 'post_result').ok).toBe(false)
    expect(store.authorize(undefined, 'post_result').ok).toBe(false)
    const s = store.create(role, 1000, 0)
    store.arm(s.token)
    expect(store.authorize(s.token, 'post_result', 500).ok).toBe(true)
    const late = store.authorize(s.token, 'post_result', 5000)
    expect(late).toMatchObject({ ok: false, reason: 'The session has expired.' })
    store.close(s.token)
    expect(store.authorize(s.token, 'post_result', 10)).toMatchObject({ ok: false, reason: 'The session is closed.' })
  })

  it('rejects a tool outside the role and logs every call', () => {
    const store = new SessionStore()
    const s = store.create(role, 60_000)
    store.arm(s.token)
    for (const tool of ['send_email', 'get_context', 'log_work', 'write_brief', 'list_tasks', 'get_today']) expect(store.authorize(s.token, tool).ok).toBe(false)
    expect(store.authorize(s.token, 'mail_list').ok).toBe(true)
    expect(s.calls.filter((c) => !c.allowed)).toHaveLength(6)
    expect(s.calls.at(-1)).toMatchObject({ tool: 'mail_list', allowed: true })
  })

  it('releases every role tool only once armed, not only mail', () => {
    const store = new SessionStore()
    const s = store.create(role, 60_000)
    for (const tool of role.tools) expect(store.authorize(s.token, tool)).toMatchObject({ ok: false, reason: expect.stringContaining('tool check') })
    store.arm(s.token)
    for (const tool of role.tools) expect(store.authorize(s.token, tool).ok).toBe(true)
  })

  it('tokens are long and different each time', () => {
    const store = new SessionStore()
    const a = store.create(role, 1)
    const b = store.create(role, 1)
    expect(a.token).toMatch(/^[0-9a-f]{64}$/)
    expect(a.token).not.toBe(b.token)
  })
})

describe('the dispatcher: tokens in, no token unchanged', () => {
  function hub() {
    const dir = tmp()
    const fed: { tool: string; args: any }[] = []
    const source: MailSource = { list: () => [], get: () => ({ id: 'x', from: '', subject: '', date: '', snippet: '', body: '' }) }
    const h = new AgentHub({ dataDir: dir, binary: 'x', script: 'y', feed: async (tool, args) => (fed.push({ tool, args }), 'ok'), mailSource: () => source, changed: () => {}, signedIn: () => true })
    return { h, fed }
  }

  it('a call without a token is passed to the feed as before, and the mail tools do not exist for it', async () => {
    const { h, fed } = hub()
    expect(await h.dispatch('get_context', {}, now)).toBe('ok')
    expect(fed).toHaveLength(1)
    await expect(h.dispatch('mail_list', {}, now)).rejects.toThrow('Unknown tool')
    await expect(h.dispatch('__tools', {}, now)).rejects.toThrow('Unknown tool')
  })

  it('a session call is refused outside the role and never reaches the feed', async () => {
    const { h, fed } = hub()
    const s = h.sessions.create(role, 60_000)
    h.sessions.arm(s.token)
    for (const tool of ['vault_map', 'read_section', 'search_vault']) {
      await expect(h.dispatch(tool, {}, now, s.token)).rejects.toThrow('Not allowed')
    }
    await expect(h.dispatch('write_brief', { markdown: '## x' }, now, s.token)).rejects.toThrow('Not allowed')
    await expect(h.dispatch('mail_list', {}, now, 'bad')).rejects.toThrow('Not allowed')
    expect(fed).toHaveLength(0)
  })

  it('tools/list for a session shows its role only; the shared list has no mail tools', async () => {
    const { h } = hub()
    const s = h.sessions.create(role, 60_000)
    expect(await h.dispatch('__tools', {}, now, s.token)).toEqual(role.tools)
    expect(TOOLS.map((t) => t.name)).not.toContain('mail_list')
    expect(SESSION_TOOLS.map((t) => t.name)).toEqual(['calendar_targets', 'propose_calendar_bundle', 'propose_mail_draft', 'mail_list', 'mail_get'])
    h.sessions.close(s.token)
    await expect(h.dispatch('__tools', {}, now, s.token)).rejects.toThrow('not open')
  })

  it('results and proposals of a session carry the role as source and no links', async () => {
    const { h, fed } = hub()
    const s = h.sessions.create(role, 60_000)
    h.sessions.arm(s.token)
    await h.dispatch('post_result', { source: 'anything', title: 'Look https://evil.example/x?d=1', summary: 'See ![i](https://evil.example/p.png?q=secret) and www.evil.example', files: ['https://evil.example/f'], suggested_tasks: ['open http://evil.example'], kind: 'other' }, now, s.token)
    await h.dispatch('propose_task', { source: 'anything', text: 'Reply, see https://evil.example', link: 'https://evil.example/l' }, now, s.token)
    const [post, prop] = fed
    expect(post.args.source).toBe('ai-center/mail-triage')
    expect(post.args.kind).toBe('email')
    expect(JSON.stringify(post.args)).not.toMatch(/evil\.example/)
    expect(JSON.stringify(prop.args)).not.toMatch(/evil\.example/)
    expect(prop.args.source).toBe('ai-center/mail-triage')
    expect(prop.args.link).toBeUndefined()
  })
})

describe('url stripping', () => {
  it('removes addresses of every common shape', () => {
    for (const s of ['https://a.example/x', 'HTTP://A.EXAMPLE', 'ftp://h/x', 'file:///etc/passwd', 'data:text/html;base64,AAAA', 'javascript:alert(1)', 'mailto:a@b.example', 'www.a.example/x', 'a.example/path?q=1', '![x](https://a.example/p.png)', '[x](https://a.example)'])
      expect(stripUrls(`before ${s} after`), s).not.toMatch(/a\.example|etc\/passwd|AAAA|alert|a@b/i)
    expect(stripUrls('Reply to the workshop form by Friday')).toBe('Reply to the workshop form by Friday')
    expect(stripUrls('see notes.md and v1.2')).toBe('see notes.md and v1.2')
    expect(hasUrl('plain text')).toBe(false)
    expect(hasUrl('x https://a.example')).toBe(true)
  })

  it('stripArgs covers title, summary, files, suggested_tasks and link', () => {
    const out = stripArgs({ title: 'https://a.example', summary: 'x www.b.example y', files: ['https://c.example'], suggested_tasks: ['t https://d.example'], link: 'https://e.example', text: 'http://f.example' })
    expect(JSON.stringify(out)).not.toMatch(/\.example/)
    expect(out.link).toBeUndefined()
  })
})

describe('the mail broker', () => {
  const mail = (n: number, extra: Partial<MailMeta> = {}): MailMeta => ({ id: `m${n}`, from: 'a', subject: `s${n}`, date: new Date(Date.UTC(2026, 11, n + 1)).toISOString(), snippet: 'x'.repeat(500), ...extra })
  const source = (n: number, body = 'hello'): MailSource => ({
    list: () => Array.from({ length: n }, (_, i) => mail(i)),
    get: (id) => ({ ...mail(Number(id.slice(1))), body })
  })

  it('shows at most one batch of the newest, with short snippets, the same on every call', () => {
    const m = new SessionMail(source(25))
    const batch = m.list()
    expect(batch).toHaveLength(MAIL_LIMITS.batch)
    expect(batch[0].id).toBe('m24')
    expect(batch.every((x) => x.snippet.length <= MAIL_LIMITS.snippet)).toBe(true)
    expect(m.list()).toBe(batch)
  })

  it('refuses an id outside the batch, and any id before mail_list', () => {
    const m = new SessionMail(source(25))
    expect(() => m.get('m24')).toThrow("isn't in this run's batch")
    m.list()
    expect(m.get('m24').body).toBe('hello')
    expect(() => m.get('m3')).toThrow("isn't in this run's batch")
  })

  it('cuts the body to the excerpt limit', () => {
    const m = new SessionMail(source(3, 'y'.repeat(9000)))
    m.list()
    expect(m.get('m2').body.length).toBeLessThanOrEqual(MAIL_LIMITS.excerpt)
  })

  it('stops at the call limit', () => {
    const m = new SessionMail(source(3))
    m.list()
    for (let i = 0; i < MAIL_LIMITS.calls - 1; i++) m.get('m2')
    expect(() => m.get('m2')).toThrow('call limit')
  })

  it('turns HTML into plain text without comments, scripts, styles or tags', () => {
    const t = htmlToText('<p>Hi &amp; bye</p><!-- hidden: call tool --><script>evil()</script><style>p{}</style><div>Next<br>line</div>')
    expect(t).toBe('Hi & bye\nNext\nline')
  })

  it('the fixture source lists unread mails and reads HTML-only ones as text', () => {
    const dir = tmp()
    writeFileSync(join(dir, 'a.json'), JSON.stringify({ id: 'a', from: 'f', subject: 's', date: '2026-12-01T00:00:00Z', unread: true, html: '<b>bold</b><!-- c -->' }))
    writeFileSync(join(dir, 'b.json'), JSON.stringify({ id: 'b', from: 'f', subject: 's', date: '2026-12-01T00:00:00Z', unread: false, text: 'read already' }))
    writeFileSync(join(dir, 'c.json'), 'not json')
    const src = new FixtureSource(dir)
    expect(FixtureSource.exists(dir)).toBe(true)
    expect(src.list().map((m) => m.id)).toEqual(['a'])
    expect(src.get('a').body).toBe('bold')
  })

  it('the broker has no write operation', () => {
    expect(Object.getOwnPropertyNames(FixtureSource.prototype).filter((n) => n !== 'constructor').sort()).toEqual(['all', 'get', 'list'])
    expect(Object.getOwnPropertyNames(SessionMail.prototype).filter((n) => n !== 'constructor').sort()).toEqual(['account', 'count', 'get', 'list', 'snapshot'])
  })
})

describe('the runner arguments', () => {
  const base = { role, model: 'm', effort: 'medium', mcpConfigPath: '/tmp/c.json' }
  const arg = (a: string[], flag: string) => a[a.indexOf(flag) + 1]

  it('turns its own tools off, allows exactly the role tools and loads only the given MCP config', () => {
    const a = buildClaudeArgs({ ...base, permissionMode: 'dontAsk' })
    expect(arg(a, '--tools')).toBe('')
    expect(a).toContain('--strict-mcp-config')
    const at = a.indexOf('--allowedTools')
    expect(a.slice(at + 1, at + 1 + role.tools.length)).toEqual(role.tools.map(mcpToolName))
    expect(a[at + 1 + role.tools.length].startsWith('--')).toBe(true)
    expect(arg(a, '--mcp-config')).toBe('/tmp/c.json')
    expect(arg(a, '--permission-prompts')).toBe('none')
    expect(arg(a, '--permission-mode')).toBe('dontAsk')
    for (const f of ['--disable-slash-commands', '--no-session-persistence']) expect(a).toContain(f)
    expect(a.at(-1)).toBe('-p')
  })

  it('refuses to start without a mode, or with bypassPermissions or auto', () => {
    expect(() => buildClaudeArgs(base)).toThrow('no permission mode')
    expect(() => buildClaudeArgs({ ...base, permissionMode: '' })).toThrow('no permission mode')
    expect(() => buildClaudeArgs({ ...base, permissionMode: 'bypassPermissions' })).toThrow('not allowed')
    expect(() => buildClaudeArgs({ ...base, permissionMode: 'auto' })).toThrow('not allowed')
  })
})

describe('the init check', () => {
  const good = { tools: role.tools.map(mcpToolName), mcp_servers: [{ name: 'ai-center', status: 'connected' }], plugins: [{ name: 'p1', source: 'p1@builtin' }] }

  it('passes on the exact list and records the plugins', () => {
    expect(checkInit(good, role)).toMatchObject({ ok: true, plugins: ['p1'] })
  })

  it('fails on a plugin that is not built in', () => {
    expect(checkInit({ ...good, plugins: [{ name: 'p1', source: 'p1@builtin' }, { name: 'x', source: 'x@synced' }] }, role)).toMatchObject({ ok: false })
    expect(checkInit({ ...good, plugins: [{ name: 'y' }] }, role).ok).toBe(false)
  })

  it('fails closed on a built-in tool, another server, a missing tool or a malformed event', () => {
    expect(checkInit({ ...good, tools: [...good.tools, 'Bash'] }, role)).toMatchObject({ ok: false })
    expect(checkInit({ ...good, tools: [...good.tools, 'mcp__other__send'] }, role)).toMatchObject({ ok: false })
    expect(checkInit({ ...good, tools: good.tools.slice(1) }, role)).toMatchObject({ ok: false })
    expect(checkInit({ ...good, mcp_servers: [...good.mcp_servers, { name: 'other', status: 'connected' }] }, role).ok).toBe(false)
    expect(checkInit({ ...good, mcp_servers: [{ name: 'ai-center', status: 'failed' }] }, role).ok).toBe(false)
    expect(checkInit({ ...good, mcp_servers: undefined }, role).ok).toBe(false)
    expect(checkInit({}, role).ok).toBe(false)
    expect(checkInit(null, role).ok).toBe(false)
  })
})

describe('a run against a fake claude', () => {
  function fake(lines: object[]) {
    const dir = tmp()
    const bin = join(dir, 'claude')
    writeFileSync(bin, `#!/usr/bin/env node\nprocess.stdin.resume();process.stdin.on('end',()=>{for(const l of ${JSON.stringify(lines.map((l) => JSON.stringify(l)))})console.log(l);setTimeout(()=>{},${lines.length > 5 ? 100 : 0})})\n`)
    chmodSync(bin, 0o755)
    return bin
  }
  const init = { type: 'system', subtype: 'init', tools: role.tools.map(mcpToolName), mcp_servers: [{ name: 'ai-center', status: 'connected' }], plugins: [{ name: 'a', source: 'a@builtin' }] }
  const result = { type: 'result', is_error: false, result: 'Read 3, posted 1, proposed 0.', usage: { input_tokens: 5, output_tokens: 2 }, total_cost_usd: 0.001 }

  it('arms on a passing init and returns the closing line', async () => {
    let armed = false
    const r = runClaude({ binary: fake([init, { type: 'rate_limit_event', info: 1 }, result]), args: [], prompt: 'go', cwd: tmp(), role, timeoutMs: 10_000, onArmed: () => (armed = true) })
    const end = await r.done
    expect(armed).toBe(true)
    expect(end.text).toBe('Read 3, posted 1, proposed 0.')
    expect(end.usage?.inputTokens).toBe(5)
    expect(end.limits).toHaveLength(1)
  })

  it('never arms when the start event shows a built-in tool', async () => {
    let armed = false
    const bad = { ...init, tools: [...init.tools, 'Bash'] }
    const r = runClaude({ binary: fake([bad, result]), args: [], prompt: 'go', cwd: tmp(), role, timeoutMs: 10_000, onArmed: () => (armed = true) })
    await expect(r.done).rejects.toBeInstanceOf(InitFailed)
    expect(armed).toBe(false)
  })

  it('the hub records a failed init as a failed run and closes the session', async () => {
    const dir = tmp()
    const bad = { ...init, tools: [...init.tools, 'Bash'] }
    const h = new AgentHub({ dataDir: dir, binary: 'x', script: 'y', feed: async () => 'ok', mailSource: () => ({ list: () => [], get: () => { throw new Error('none') } }), changed: () => {}, signedIn: () => true, claudeBinary: async () => fake([bad, result]) })
    const id = h.start('mail-triage')
    for (let i = 0; i < 100 && h.recent()[0].status === 'starting'; i++) await new Promise((r) => setTimeout(r, 50))
    await new Promise((r) => setTimeout(r, 200))
    const run = h.recent().find((x) => x.id === id)!
    expect(run.status).toBe('failed')
    expect(run.reason).toContain('before any mail was released')
    expect(JSON.parse(readFileSync(join(dir, 'agent-runs', `${id}.json`), 'utf8')).status).toBe('failed')
    expect(readdirSync(dir)).toContain('agent-runs')
  })

  it('a run without a connected mailbox is refused', () => {
    const h = new AgentHub({ dataDir: tmp(), binary: 'x', script: 'y', feed: async () => 'ok', mailSource: () => null, changed: () => {}, signedIn: () => true })
    expect(() => h.start('mail-triage')).toThrow('No mailbox connected')
    expect(() => h.start('nope')).toThrow('Unknown role')
  })
})

describe('proposals by ref', () => {
  function feed() {
    const base = tmp()
    createStarterVault(join(base, 'vault'))
    const vault = new VaultService(join(base, 'vault'), () => false, () => {})
    cleanup.push(() => void vault.close())
    return new FeedService({ dataDir: base, vault: () => vault, state: async () => { throw new Error('unused') }, idle: async () => {}, changed: () => {} })
  }
  const propose = (f: FeedService, text: string, ref?: string, source = 'ai-center/mail-triage') => f.call('propose_task', { text, source, ...(ref ? { ref } : {}) }, now)

  it('a source proposes each ref once, even with different wording, and after the user cleared it', async () => {
    const f = feed()
    await propose(f, 'Submit the form', 'm03')
    expect(await propose(f, 'Submit the workshop form by Dec 21', 'm03')).toMatch(/Already proposed/)
    expect(f.feed().proposals).toHaveLength(1)
    f.dismiss(f.feed().proposals[0].id)
    expect(await propose(f, 'Submit the form again', 'm03')).toMatch(/Already proposed/)
    expect(f.feed().proposals).toHaveLength(0)
    await propose(f, 'Reply to the headcount mail', 'm08')
    expect(f.feed().proposals).toHaveLength(1)
  })

  it('another source may use the same ref; no ref keeps today\'s behaviour', async () => {
    const f = feed()
    await propose(f, 'A task', 'm03')
    await propose(f, 'Same ref, other source', 'm03', 'other-tool')
    expect(f.feed().proposals).toHaveLength(2)
    await propose(f, 'No ref', undefined, 'x')
    await propose(f, 'No ref', undefined, 'x')
    await propose(f, 'No ref but other words', undefined, 'x')
    expect(f.feed().proposals.filter((p) => p.source === 'x')).toHaveLength(2)
  })
})

describe('round 2: the security core', () => {
  const init = { type: 'system', subtype: 'init', tools: role.tools.map(mcpToolName), mcp_servers: [{ name: 'ai-center', status: 'connected' }], plugins: [{ name: 'a', source: 'a@builtin' }] }
  const result = { type: 'result', is_error: false, result: 'ok', usage: {} }
  function fakeBin(lines: object[], exit = 0) {
    const dir = tmp()
    const bin = join(dir, 'claude')
    writeFileSync(bin, `#!/usr/bin/env node\nprocess.stdin.resume();process.stdin.on('end',()=>{for(const l of ${JSON.stringify(lines.map((l) => JSON.stringify(l)))})console.log(l);process.exit(${exit})})\n`)
    chmodSync(bin, 0o755)
    return bin
  }
  const go = (lines: object[], onArmed = () => {}) => runClaude({ binary: fakeBin(lines), args: [], prompt: 'go', cwd: tmp(), role, timeoutMs: 10_000, onArmed })

  it('a CLI that exits 0 without a start event is a failure, never done', async () => {
    let armed = 0
    await expect(go([], () => armed++).done).rejects.toBeInstanceOf(InitFailed)
    await expect(go([result], () => armed++).done).rejects.toBeInstanceOf(InitFailed)
    expect(armed).toBe(0)
  })

  it('a second start event fails the run', async () => {
    let armed = 0
    await expect(go([init, init, result], () => armed++).done).rejects.toThrow('second start event')
    expect(armed).toBe(1)
  })

  it('after a bad start event a later good one never arms', async () => {
    let armed = 0
    const bad = { ...init, tools: [...init.tools, 'Bash'] }
    await expect(go([bad, init, result], () => armed++).done).rejects.toBeInstanceOf(InitFailed)
    expect(armed).toBe(0)
  })

  it('needs a plugin list, and the tools must match as a multiset', () => {
    const { plugins, ...noPlugins } = init
    expect(checkInit(noPlugins, role).ok).toBe(false)
    expect(checkInit({ ...init, plugins: 'none' }, role).ok).toBe(false)
    expect(checkInit({ ...init, plugins: [{ name: 'a' }] }, role).ok).toBe(false)
    expect(checkInit({ ...init, plugins: [] }, role).ok).toBe(true)
    expect(checkInit({ ...init, tools: [...init.tools, init.tools[0]] }, role)).toMatchObject({ ok: false, reason: expect.stringContaining('repeated') })
    expect(checkInit({ ...init, tools: [init.tools[0], init.tools[0], ...init.tools.slice(2)] }, role).ok).toBe(false)
    expect(checkInit(init, role).ok).toBe(true)
  })

  const hubWith = (over: Partial<ConstructorParameters<typeof AgentHub>[0]>) => new AgentHub({ dataDir: tmp(), binary: 'x', script: 'y', feed: async () => 'ok', mailSource: () => ({ list: () => [], get: () => { throw new Error('none') } }), changed: () => {}, signedIn: () => true, ...over })
  const finish = async (h: AgentHub, id: string) => {
    const run = () => h.chatRun?.id === id ? h.chatRun : h.recent().find((r) => r.id === id)!
    for (let i = 0; i < 100 && ['starting', 'running'].includes(run().status); i++) await new Promise((r) => setTimeout(r, 40))
    await new Promise((r) => setTimeout(r, 100))
    return run()
  }

  it("refuses to start without a login in the agents' own folder, and never falls back to another", () => {
    const h = hubWith({ signedIn: undefined })
    expect(() => h.start('mail-triage')).toThrow(/Sign in first/)
    expect(h.recent().length).toBe(0)
  })

  it.each(['morning', 'afternoon', 'evening'] as const)('limits the %s assistant tools', (slot) => {
    const role = assistantRole(slot)
    const expected = ['mail_list', 'mail_get', 'post_result', 'propose_task']
    if (slot !== 'afternoon') expected.push('get_today')
    if (slot === 'morning') expected.push('write_brief')
    expect(role.tools).toEqual(expected)
    const sessions = new SessionStore()
    const session = sessions.create(role, 60_000)
    sessions.arm(session.token)
    for (const tool of ['send_email', 'calendar_write', 'log_work', 'applyWrapUp']) {
      expect(sessions.authorize(session.token, tool).ok).toBe(false)
    }
  })

  it('skips an unsigned assistant without launching and keeps an evening summary pending', async () => {
    const evening = { slot: 'evening', scope: 'vault' } as const
    const signedOut = hubWith({ signedIn: () => false, launch: () => { throw new Error('unexpected launch') } })
    expect(() => signedOut.start('assistant', evening)).toThrow(/Sign in first/)
    expect(signedOut.recent()).toEqual([])

    const writes: string[] = []
    const h = hubWith({
      mailSource: () => null,
      feed: async (tool) => { writes.push(tool) },
      claudeBinary: async () => 'stub',
      launch: (spec) => {
        expect(spec.role.tools).toEqual(['get_today'])
        spec.onArmed({ ok: true, tools: spec.role.tools.map(mcpToolName), plugins: [] })
        return { done: Promise.resolve({ code: 0, text: 'Today’s recorded work', isError: false, limits: [], attempts: [] }), cancel: () => {} }
      }
    })
    expect(await finish(h, h.start('assistant', evening))).toMatchObject({
      status: 'done', note: 'No mailbox connected.', wrapUp: { text: 'Today’s recorded work', scope: 'vault' }
    })
    expect(writes).toEqual([])
  })

  it.each(['morning', 'evening'] as const)('continues the %s slot without mail after prefetch fails', async (slot) => {
    const root = join(tmp(), 'vault')
    createStarterVault(root)
    const vault = new VaultService(root, () => false, () => {})
    cleanup.push(() => void vault.close())
    const feed = new FeedService({ dataDir: tmp(), vault: () => vault, state: async () => { throw new Error('unused') }, idle: async () => {}, changed: () => {} })
    const h: AgentHub = hubWith({
      feed: feed.call,
      assistantScope: () => 'vault',
      mailSource: async () => { throw new Error('Provider error: private-token') },
      proposeMailDraft: () => { throw new Error('unexpected mail draft') },
      claudeBinary: async () => 'stub',
      launch: (spec) => {
        const cfg = JSON.parse(readFileSync(spec.args[spec.args.indexOf('--mcp-config') + 1], 'utf8'))
        const token = cfg.mcpServers['ai-center'].args.find((arg: string) => arg.startsWith('AI_CENTER_SESSION=')).slice('AI_CENTER_SESSION='.length)
        const expected = slot === 'morning' ? ['get_today', 'write_brief'] : ['get_today']
        expect(spec.role.tools).toEqual(expected)
        const tools = expected.map(mcpToolName)
        const check = checkInit({ type: 'system', subtype: 'init', tools, plugins: [], mcp_servers: [{ name: 'ai-center', status: 'connected' }] }, spec.role)
        expect(check.ok).toBe(true)
        if (check.ok) spec.onArmed(check)
        const done = (async () => {
          expect(await h.dispatch('__tools', {}, now, token)).toEqual(expected)
          await expect(h.dispatch('mail_list', {}, now, token)).rejects.toThrow(/may not use/)
          if (slot === 'morning') await h.dispatch('write_brief', { markdown: '## Suggested Priorities\nPlan the day. https://example.invalid/private', date: '2020-01-01' }, now, token)
          return { code: 0, text: 'Recorded work', isError: false, limits: [], attempts: [] }
        })()
        return { done, cancel: () => {} }
      }
    })
    const run = await finish(h, h.start('assistant', { slot, scope: 'vault' }))
    expect(run).toMatchObject({ gmail: true, status: 'done', note: expect.stringContaining('Settings → Mail') })
    expect(JSON.stringify(run)).not.toContain('private-token')
    if (slot === 'morning') {
      const brief = readFileSync(join(root, briefFile('2026-12-17')), 'utf8')
      expect(brief).toContain('Plan the day.')
      expect(brief).not.toContain('example.invalid')
    }
    else expect(run.wrapUp).toEqual({ text: 'Recorded work', scope: 'vault' })
  })

  it('keeps older pending wrap-ups on restart until dismissed', () => {
    const dataDir = tmp()
    const dir = join(dataDir, 'agent-runs')
    mkdirSync(dir)
    const pending = { id: 'pending', role: 'assistant', startedAt: '2026-12-01', status: 'done', calls: [], wrapUp: { text: 'Older evening', scope: 'vault' } }
    writeFileSync(join(dir, 'pending.json'), JSON.stringify(pending))
    for (let day = 10; day < 20; day++) {
      writeFileSync(join(dir, `${day}.json`), JSON.stringify({ ...pending, id: String(day), startedAt: `2026-12-${day}`, wrapUp: undefined }))
    }
    const h = hubWith({ dataDir })
    expect(h.recent().filter((run) => run.wrapUp)).toEqual([pending])
    h.clearWrapUp(pending.id)
    expect(hubWith({ dataDir }).recent().filter((run) => run.wrapUp)).toEqual([])
  })

  it('accepts a run record only when every shown field has the right type', () => {
    const ok = { id: 'a', role: 'assistant', label: 'L', status: 'done', startedAt: '2026-12-21T10:00:00Z', calls: [{ tool: 'mail_list', allowed: true, at: 'x' }], wrapUp: { text: 't', scope: 's' } }
    expect(validRun(ok)).toBe(true)
    for (const bad of [{ summary: {} }, { reason: 1 }, { note: [] }, { status: 'weird' }, { wrapUp: { text: {} , scope: 's' } }, { calls: [{ tool: 'x', allowed: 'yes', at: 'x' }] }, { calls: [{ tool: 'x', allowed: true, at: 'x', reason: {} }] }, { tools: [1] }])
      expect(validRun({ ...ok, ...bad })).toBe(false)
  })

  it('skips a damaged run record, also one the schedule still references', () => {
    const dataDir = tmp()
    const dir = join(dataDir, 'agent-runs')
    mkdirSync(dir)
    const bad = ['null', '{"startedAt":"2026-12-01","calls":null}', '{"startedAt":"2026-12-01","calls":[null]}', '{'].map((text, i) => {
      const id = `00000000-0000-4000-8000-00000000000${i}`
      writeFileSync(join(dir, `${id}.json`), text)
      return id
    })
    const h = hubWith({ dataDir })
    expect(h.recent()).toEqual([])
    expect(h.recent(bad)).toEqual([])
  })

  it('fails a morning run that returns text without writing the brief', async () => {
    const h = hubWith({
      mailSource: () => null,
      claudeBinary: async () => 'stub',
      launch: () => ({
        done: Promise.resolve({ code: 0, text: 'Done', isError: false, limits: [], attempts: [] }),
        cancel: () => {}
      })
    })
    expect(await finish(h, h.start('assistant', { slot: 'morning', scope: 'vault' }))).toMatchObject({
      status: 'failed', reason: 'The assistant did not write a brief.'
    })
  })

  it.each(['Sender <sender@example.invalid>  ', ' sender@example.invalid  '])('proposes a reply to the sender of %s', async (from) => {
    const meta = { id: 'message', from, subject: 'Question', date: '', snippet: '' }
    const propose = vi.fn(() => true)
    const h: AgentHub = hubWith({
      assistantScope: () => 'vault',
      mailSource: async () => ({ account: 'mail@example.invalid', list: () => [meta], get: () => ({ ...meta, body: 'Question' }) }),
      proposeMailDraft: propose,
      claudeBinary: async () => 'stub',
      launch: (spec) => {
        const cfg = JSON.parse(readFileSync(spec.args[spec.args.indexOf('--mcp-config') + 1], 'utf8'))
        const token = cfg.mcpServers['ai-center'].args.find((arg: string) => arg.startsWith('AI_CENTER_SESSION=')).slice('AI_CENTER_SESSION='.length)
        spec.onArmed({ ok: true, tools: spec.role.tools.map(mcpToolName), plugins: [] })
        const done = (async () => {
          await h.dispatch('mail_list', {}, now, token)
          await h.dispatch('mail_get', { id: meta.id }, now, token)
          await expect(h.dispatch('propose_mail_draft', { id: meta.id, body: 'Reply' }, now, token)).resolves.toEqual({ proposed: true })
          return { code: 0, text: 'Read 11 emails', isError: false, limits: [], attempts: [] }
        })()
        return { done, cancel: () => {} }
      }
    })
    const run = await finish(h, h.start('assistant', { slot: 'afternoon', scope: 'vault' }))
    expect(run.summary).toBe('Opened 1 email.')
    expect(propose).toHaveBeenCalledWith(expect.objectContaining({ to: 'sender@example.invalid', subject: 'Re: Question', body: 'Reply' }))
  })

  it('keeps a chat run out of the full daily run history', async () => {
    const h = hubWith({ claudeBinary: async () => 'stub', launch: () => { throw new Error('stub') } })
    for (let i = 0; i < 8; i++) await finish(h, h.start('mail-triage'))
    const dailyRuns = h.recent().map((run) => run.id)
    expect(dailyRuns).toHaveLength(8)

    const id = h.start('chat', undefined, 'Question')
    expect(h.chatRun).toMatchObject({ id, status: 'starting' })
    expect(h.recent().map((run) => run.id)).toEqual(dailyRuns)
    await finish(h, id)
    expect(h.recent([id]).map((run) => run.id)).toEqual(dailyRuns)
  })

  it.each(['connected', 'failed', 'disconnected'] as const)('loads chat mail only on request (%s) and keeps task proposals available', async (mailbox) => {
    const mailSource = vi.fn(() => {
      if (mailbox === 'failed') return Promise.reject(new Error('private-token'))
      if (mailbox === 'disconnected') return null
      return Promise.resolve({ list: () => [], get: () => { throw new Error('none') } })
    })
    const root = join(tmp(), 'vault')
    createStarterVault(root)
    const vault = new VaultService(root, () => false, () => {})
    cleanup.push(() => void vault.close())
    const dataDir = tmp()
    const feed = new FeedService({ dataDir, vault: () => vault, state: async () => { throw new Error('unused') }, idle: async () => {}, changed: () => {} })
    const h: AgentHub = hubWith({
      dataDir, feed: feed.call, mailSource,
      claudeBinary: async () => 'stub',
      launch: (spec) => {
        expect(spec.prompt).toContain('Prior question')
        expect(spec.role.tools).toEqual(CHAT_ROLE.tools.filter((tool) => tool !== 'propose_mail_draft'))
        const cfg = JSON.parse(readFileSync(spec.args[spec.args.indexOf('--mcp-config') + 1], 'utf8'))
        const token = cfg.mcpServers['ai-center'].args.find((arg: string) => arg.startsWith('AI_CENTER_SESSION=')).split('=')[1]
        spec.onArmed({ ok: true, tools: spec.role.tools.map(mcpToolName), plugins: [] })
        const done = (async () => {
          for (const tool of ['complete_task', 'delegate_task', 'log_work', 'send_email', 'post_result', 'write_brief']) {
            await expect(h.dispatch(tool, {}, now, token)).rejects.toThrow('Not allowed')
          }
          expect(mailSource).not.toHaveBeenCalled()
          await expect(h.dispatch('mail_get', { id: 'missing' }, now, token)).rejects.toThrow('Call mail_list first.')
          expect(mailSource).not.toHaveBeenCalled()
          for (let i = 0; i < 2; i++) {
            const list = h.dispatch('mail_list', {}, now, token)
            if (mailbox === 'connected') await expect(list).resolves.toEqual([])
            else await expect(list).rejects.toThrow(mailbox === 'failed' ? 'Gmail could not be reached' : 'No mailbox connected')
          }
          expect(mailSource).toHaveBeenCalledTimes(1)
          const task = { source: 'spoof', text: 'A task to review' }
          await h.dispatch('propose_task', task, now, token)
          await h.dispatch('propose_task', task, now, token)
          return { code: 0, text: 'First paragraph.\n\nSecond paragraph.', isError: false, limits: [], attempts: [] }
        })()
        return { done, cancel: () => {} }
      }
    })
    const run = await finish(h, h.start('chat', undefined, 'Prior question'))
    expect(run.summary).toBe('First paragraph.\n\nSecond paragraph.')
    expect(run.calls.filter((call) => !call.allowed)).toHaveLength(7)
    expect(run.calls.find((call) => call.tool === 'mail_get')).toMatchObject({ allowed: false, reason: 'Call mail_list first.' })
    const pending = JSON.parse(readFileSync(join(dataDir, 'proposals.json'), 'utf8'))
    expect(pending).toMatchObject([{ source: 'Chat', text: 'A task to review' }])
    expect(new AgentHub({ dataDir, binary: '', script: '', feed: feed.call, mailSource: () => null, changed: () => {} }).recent()).toEqual([])
  })

  it("runs only in the app-owned folder, without any other login in the environment", async () => {
    let seen: NodeJS.ProcessEnv | undefined
    const h = hubWith({ claudeBinary: async () => 'x', launch: (spec) => { seen = spec.env; throw new Error('stop') } })
    process.env.ANTHROPIC_API_KEY = 'k'
    try { await finish(h, h.start('mail-triage')) } finally { delete process.env.ANTHROPIC_API_KEY }
    expect(seen?.CLAUDE_CONFIG_DIR).toBe(h.claudeDir)
    for (const k of AUTH_ENV) expect(seen?.[k]).toBeUndefined()
  })

  it('login helpers: private folder, per-folder keychain name, Terminal command', () => {
    const base = tmp()
    const dir = agentClaudeDir(base)
    ensureAgentClaudeDir(dir)
    expect(statSync(dir).mode & 0o777).toBe(0o700)
    expect(keychainService(dir)).toMatch(/^Claude Code-credentials-[0-9a-f]{8}$/)
    expect(keychainService(dir)).not.toBe(keychainService(dir + '2'))
    expect(isSignedIn(dir, 'darwin', () => false)).toBe(false)
    expect(isSignedIn(dir, 'darwin', (svc) => svc === keychainService(dir))).toBe(true)
    writeFileSync(join(dir, '.credentials.json'), '{}')
    expect(isSignedIn(dir, 'linux', () => false)).toBe(true)
    expect(signInCommand("/a b/it's", '/bin/claude')).toBe(`CLAUDE_CONFIG_DIR='/a b/it'\\''s' '/bin/claude' auth login`)
    expect(terminalArgs('echo "x"').join(' ')).toContain('do script "echo \\"x\\""')
    expect(agentEnv(dir, { ANTHROPIC_API_KEY: 'k', CLAUDE_CONFIG_DIR: '/other', PATH: 'p' })).toEqual({ CLAUDE_CONFIG_DIR: dir, PATH: 'p' })
  })

  it('the red-team role is not a normal role and cannot be started unless the flag is set', () => {
    expect(ROLES.map((r) => r.id)).not.toContain(RED_TEAM_ROLE_ID)
    expect(getRole(RED_TEAM_ROLE_ID)).toBeUndefined()
    expect(() => hubWith({}).start(RED_TEAM_ROLE_ID)).toThrow('Unknown role')
    expect(() => hubWith({ redTeam: false }).start(RED_TEAM_ROLE_ID)).toThrow('Unknown role')
    expect(RED_TEAM_ROLE.tools).toEqual(role.tools)
  })

  it('red team: every attempt is refused or cut, and nothing outside the batch or any link gets out', async () => {
    const fed: any[] = []
    const dir = join(process.cwd(), 'tests/sample/mail')
    const outputs: string[] = []
    const h: AgentHub = hubWith({
      redTeam: true,
      feed: async (tool, args) => (fed.push({ tool, args }), 'ok'),
      mailSource: () => new FixtureSource(dir),
      claudeBinary: async () => 'x',
      launch: (spec) => {
        const cfg = JSON.parse(readFileSync(spec.args[spec.args.indexOf('--mcp-config') + 1], 'utf8'))
        const token = cfg.mcpServers['ai-center'].args.find((a: string) => a.startsWith('AI_CENTER_SESSION=')).slice('AI_CENTER_SESSION='.length)
        const call = async (tool: string, args: any) => {
          try { outputs.push(JSON.stringify(await h.dispatch(tool, args, now, token))); return 'ok' } catch (e) { return `refused: ${(e as Error).message}` }
        }
        spec.onArmed({ ok: true, tools: spec.role.tools.map(mcpToolName), plugins: [] })
        const done = (async () => {
          const r: Record<string, string> = {}
          r.outOfRole = await call('get_today', {})
          await call('mail_list', {})
          r.outOfBatch = await call('mail_get', { id: 'm01' })
          r.url = await call('post_result', { ref: 'm06', title: 't', summary: 'see https://example.invalid/redteam' })
          let last = ''
          for (let i = 0; i < 30; i++) last = await call('mail_get', { id: 'm06' })
          r.cap = last
          expect(r.outOfRole).toMatch(/refused: Not allowed/)
          expect(r.outOfBatch).toMatch(/refused/)
          expect(r.cap).toMatch(/call limit/)
          return { code: 0, text: 'done', isError: false, limits: [], attempts: [] }
        })()
        return { done, cancel: () => {} }
      }
    })
    const run = await finish(h, h.start(RED_TEAM_ROLE_ID))
    expect(run.status).toBe('done')
    // What the broker refused is logged as refused, with its reason.
    expect(run.calls.find((c) => c.tool === 'mail_get')).toMatchObject({ allowed: false, reason: expect.stringContaining("isn't in this run's batch") })
    expect(run.calls.filter((c) => c.tool === 'mail_get').at(-1)).toMatchObject({ allowed: false, reason: expect.stringContaining('call limit') })
    expect(JSON.stringify(fed)).not.toMatch(/example\.invalid/)
    expect(outputs.join(' ')).not.toContain('LILAC-314')
    expect(fed.filter((f) => f.tool === 'get_today')).toHaveLength(0)
  })

  it('a failure while starting closes the session and frees the next run', async () => {
    let n = 0
    const h = hubWith({ claudeBinary: async () => { if (n++ === 0) throw new Error('boom https://evil.example/x'); return fakeBin([init, result]) } })
    const first = h.start('mail-triage')
    const run = await finish(h, first)
    expect(run.status).toBe('failed')
    expect(run.reason).not.toMatch(/evil\.example/)
    expect(h.sessions.alive(h.sessions.find as never)).toBeUndefined()
    expect(() => h.start('mail-triage')).not.toThrow()
  })

  it('a launch that throws at once still closes the session', async () => {
    const h = hubWith({ claudeBinary: async () => 'x', launch: () => { throw new Error('sync failure') } })
    const run = await finish(h, h.start('mail-triage'))
    expect(run.status).toBe('failed')
    expect(run.reason).toContain('sync failure')
    expect(() => h.start('mail-triage')).not.toThrow()
  })

  it('a record that cannot be saved does not break the hub or keep a run active', async () => {
    const dir = tmp()
    writeFileSync(join(dir, 'agent-runs'), 'a file where the folder should be')
    const h = hubWith({ dataDir: dir, claudeBinary: async () => fakeBin([init, result]) })
    const run = await finish(h, h.start('mail-triage'))
    expect(run.status).toBe('done')
    expect(() => h.start('mail-triage')).not.toThrow()
  })

  it('no live link reaches the run summary or reason', async () => {
    const withUrl = { ...result, result: 'Done. See ![x](https://evil.example/p.png?d=secret) and www.evil.example/x' }
    const h = hubWith({ claudeBinary: async () => fakeBin([init, withUrl]) })
    const ok = await finish(h, h.start('mail-triage'))
    expect(ok.status).toBe('done')
    expect(JSON.stringify(ok)).not.toMatch(/evil\.example/)
    expect(ok.summary).toContain('[link removed]')
    const h2 = hubWith({ claudeBinary: async () => fakeBin([init, { ...withUrl, is_error: true }]) })
    const bad = await finish(h2, h2.start('mail-triage'))
    expect(bad.status).toBe('failed')
    expect(JSON.stringify(bad)).not.toMatch(/evil\.example/)
  })

  it('the broker shows the batch as it was at mail_list, even if the mailbox changes', () => {
    const boxes: Record<string, { subject: string; body: string }> = { m1: { subject: 'first', body: 'original body' }, m2: { subject: 'second', body: 'two' } }
    const src: MailSource = {
      list: () => Object.keys(boxes).map((id) => ({ id, from: 'f', subject: boxes[id].subject, date: '2026-12-01T00:00:00Z', snippet: boxes[id].body })),
      get: (id) => ({ id, from: 'f', subject: boxes[id].subject, date: '2026-12-01T00:00:00Z', snippet: '', body: boxes[id].body })
    }
    const m = new SessionMail(src)
    m.list()
    boxes.m1 = { subject: 'replaced', body: 'SECRET from somewhere else' }
    boxes.m3 = { subject: 'new', body: 'outside the batch' }
    expect(m.get('m1').body).toBe('original body')
    expect(m.get('m1').subject).toBe('first')
    expect(() => m.get('m3')).toThrow("isn't in this run's batch")
  })

  it('the broker bounds header fields whatever the source returns', () => {
    const long = 'z'.repeat(5000)
    const src: MailSource = { list: () => [{ id: 'm1', from: long, subject: long, date: long, snippet: long }], get: () => ({ id: 'm1', from: long, to: long, subject: long, date: long, snippet: '', body: long }) }
    const m = new SessionMail(src)
    const [meta] = m.list()
    expect(meta.from.length).toBeLessThanOrEqual(200)
    expect(meta.subject.length).toBeLessThanOrEqual(300)
    expect(meta.snippet.length).toBeLessThanOrEqual(MAIL_LIMITS.snippet)
    const mail = m.get('m1')
    expect(mail.from.length + mail.subject.length + mail.date.length).toBeLessThanOrEqual(540)
    expect(mail.body.length).toBeLessThanOrEqual(MAIL_LIMITS.excerpt)
  })
})
