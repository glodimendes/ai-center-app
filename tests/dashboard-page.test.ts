import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AppState } from '@shared/api'
import { MAX_PAGE_BYTES } from '@shared/dashboard'
import { TODOS_FILE, dashboardPageFile } from '@shared/paths'
import { VaultService } from '../electron/main/vault/service'
import { PAGE_BOOT, PAGE_REQUEST } from '@shared/dashboard-view'
import { PAGE_CSP, dashboardMessage, loadLimit, pageDocument, pageRequest, pageShown } from '../src/lib/dashboardPage'

const TODOS = `## Work

### Sample

- [ ] Ship it due:2026-12-24 !urgent
- [x] Drafted

### Other

- [ ] Secret elsewhere due:2026-12-23
`

describe('project dashboard pages', () => {
  let dir: string
  let vault: string
  const put = (path: string, text: string | Buffer) => {
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, text)
  }
  const service = () => new VaultService(vault, () => false, () => {})
  const list = () => service().dashboards()
  const sample = () => list().projects.find((p) => p.id === 'Sample')!
  const page = (text: string) => put(join(vault, dashboardPageFile('Sample')), text)

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'dashboard-page-'))
    vault = join(dir, 'vault')
    put(join(vault, TODOS_FILE), TODOS)
    put(join(vault, 'projects/Sample.md'), '# Sample\n')
    put(join(vault, 'projects/Other.md'), '# Other\n')
  })
  afterEach(() => rmSync(dir, { recursive: true, force: true }))

  it('reads the page, and falls back when it is missing, too large or outside the vault', () => {
    expect(sample().page).toBeUndefined()
    page('<p>Hi</p>')
    expect(sample().page).toEqual({ status: 'ok', html: '<p>Hi</p>' })
    page('x'.repeat(MAX_PAGE_BYTES))
    expect(sample().page?.status).toBe('ok')
    page('x'.repeat(MAX_PAGE_BYTES + 1))
    expect(sample().page).toEqual({ status: 'invalid', reason: 'The file is too large.' })
    rmSync(join(vault, dashboardPageFile('Sample')))
    put(join(dir, 'outside.html'), 'private')
    symlinkSync(join(dir, 'outside.html'), join(vault, dashboardPageFile('Sample')))
    expect(sample().page?.status).toBe('invalid')
    expect(JSON.stringify(sample())).not.toContain('private')
  })

  it.each([
    ['not UTF-8', Buffer.from([0x3c, 0x70, 0x3e, 0xc3, 0x28]), 'not UTF-8'],
    ['a NUL byte', 'a\0b', 'not UTF-8'],
    ['empty', '', 'empty'],
    ['whitespace only', '\uFEFF \n\t', 'empty'],
    ['an unclosed comment', '<!-- <h1>Lost</h1>', 'no visible element'],
    ['an unterminated tag', '<div class="x', 'no visible element'],
    ['an unclosed style', '<style> body {} <h1>Lost</h1>', 'no visible element'],
    ['only hidden parts', '<html><head><title>T</title></head><body> <script>1</script><template><p>x</p></template></body></html>', 'no visible element'],
    ['one hidden element', '<div hidden></div>', 'no visible element'],
    ['one hidden input', '<input type="hidden">', 'no visible element'],
    ['one element not displayed', '<div style="display:none"></div>', 'no visible element'],
    ['a hidden body', '<body hidden><p>x</p></body>', 'no visible element']
  ])('shows the widgets for a page that is %s', (_name, content, reason) => {
    put(join(vault, dashboardPageFile('Sample')), content)
    expect(sample().page).toMatchObject({ status: 'invalid', reason: expect.stringContaining(reason) })
  })

  it('accepts text alone, an empty container and a real replacement character', () => {
    for (const html of ['Hello', '<div id="app"></div><script>1</script>', '<p>\uFFFD</p>']) {
      page(html)
      expect(sample().page).toEqual({ status: 'ok', html })
    }
  })

  it('takes WebRTC away before the page runs, and passes on only the open message of its own window', () => {
    const lines: string[] = []
    let listener: (e: unknown) => void = () => {}
    const window: Record<string, unknown> = { RTCPeerConnection: 1, webkitRTCPeerConnection: 1, RTCDataChannel: 1, RTCIceCandidate: 1, WebTransport: 1, Keep: 1 }
    window.window = window.top = window
    new Function('window', 'console', 'addEventListener', PAGE_BOOT)(window, { log: (line: string) => lines.push(line) }, (_type: string, fn: typeof listener) => (listener = fn))
    expect(Object.keys(window).sort()).toEqual(['Keep', 'top', 'window'])
    listener({ source: {}, data: { type: 'open', target: 'review' } })
    listener({ source: window, data: { type: 'ai-center/dashboard' } })
    listener({ source: window, data: { type: 'open', target: 'review', pad: 'x'.repeat(600) } })
    expect(lines).toEqual([])
    listener({ source: window, data: { type: 'open', target: 'review' } })
    expect(lines).toEqual([`${PAGE_REQUEST}{"type":"open","target":"review"}`])
  })

  it('stops a child frame and hands it nothing', () => {
    let stopped = 0
    const window: Record<string, unknown> = { RTCPeerConnection: 1, top: {}, stop: () => void stopped++ }
    window.window = window
    new Function('window', 'console', 'addEventListener', PAGE_BOOT)(window, console, () => expect.fail('no listener in a child'))
    expect(stopped).toBe(1)
    expect(window.RTCPeerConnection).toBeUndefined()
  })

  it('shows the widgets and says why when a page has not loaded within 5 seconds', () => {
    vi.useFakeTimers()
    try {
      let failed: string | undefined
      const shown = () => pageShown('dashboard.html', '<p>Hi</p>', 'page', failed)
      loadLimit(() => (failed = '<p>Hi</p>'))
      vi.advanceTimersByTime(4999)
      expect(shown()).toEqual({ broken: false, framed: '<p>Hi</p>', line: undefined })
      vi.advanceTimersByTime(1)
      expect(shown()).toEqual({ broken: true, framed: undefined, line: "dashboard.html didn't load within 5 seconds or stopped, so these are the widgets." })
      const late = vi.fn()
      loadLimit(late)()
      vi.advanceTimersByTime(10000)
      expect(late).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })

  it('puts the policy before the page', () => {
    expect(PAGE_CSP).toBe("default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; font-src data:; base-uri 'none'; form-action 'none'")
    const doc = pageDocument('\uFEFF<!doctype html><script>1</script>')
    expect(doc).toBe(`<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${PAGE_CSP}"><!doctype html><script>1</script>`)
    expect(readFileSync(join(__dirname, '../src/index.html'), 'utf8')).toContain("content=\"frame-src 'none'\"")
  })

  it('tells the page the listed fields of its own project only', () => {
    const vaultState = service().state()
    const state = {
      vault: vaultState,
      feed: {
        proposals: [
          { id: 'p1', text: 'Write notes', source: 'Sample', createdAt: '2026-12-22', note: 'private note' },
          { id: 'p2', text: 'Not ours', source: 'Other', createdAt: '2026-12-22' }
        ]
      }
    } as unknown as AppState
    const project = { ...sample(), results: [{ path: 'tasks/agent-output/x/y.md', title: 'Done', source: 'x', created: '2026-12-22', ref: 'Sample:a' }] }
    const message = dashboardMessage(state, project, '2026-12-22T09:00:00.000Z', new Date('2026-12-22T10:00:00'))
    expect(message).toMatchObject({ type: 'ai-center/dashboard', version: 1 })
    const { data } = message
    expect(Object.keys(data)).toEqual(['asOf', 'label', 'tasks', 'deadlines', 'progress', 'time', 'results', 'proposals'])
    expect(data.tasks.map((t) => t.title)).toEqual(['Ship it', 'Drafted'])
    expect(Object.keys(data.tasks[0])).toEqual(['id', 'title', 'status', 'due', 'priority', 'heading'])
    expect(Object.keys(data.deadlines[0])).toEqual(['id', 'title', 'due'])
    expect(data.results).toEqual([{ title: 'Done', created: '2026-12-22', ref: 'Sample:a' }])
    expect(data.proposals).toEqual({ count: 1, titles: ['Write notes'] })
    expect(data.progress).toEqual({ done: 1, total: 2 })
    const text = JSON.stringify(message)
    for (const hidden of ['Secret elsewhere', 'Not ours', 'private note', TODOS_FILE, 'agent-output', '.md']) expect(text).not.toContain(hidden)
  })

  it('takes only an open request, for its own tasks or Home', () => {
    const ask = (data: unknown) => pageRequest(PAGE_REQUEST + JSON.stringify(data), ['t1'])
    expect(ask({ type: 'open', target: 'task', id: 't1' })).toEqual({ target: 'task', id: 't1' })
    expect(ask({ type: 'open', target: 'review', extra: 1 })).toEqual({ target: 'review' })
    expect(ask({ type: 'open', target: 'task', id: 't2' })).toBeNull()
    expect(ask({ type: 'open', target: 'settings' })).toBeNull()
    expect(ask({ type: 'complete', target: 'task', id: 't1' })).toBeNull()
    expect(ask('open')).toBeNull()
    expect(ask(null)).toBeNull()
    expect(pageRequest('{"type":"open","target":"review"}', [])).toBeNull()
    expect(pageRequest(`${PAGE_REQUEST}{`, [])).toBeNull()
  })

  it('has an example in the docs that fits the limit', () => {
    const doc = readFileSync(join(__dirname, '../docs/dashboard.md'), 'utf8')
    const html = doc.match(/```html\n([\s\S]*?)```/)![1]
    page(html)
    expect(sample().page).toEqual({ status: 'ok', html })
  })
})
