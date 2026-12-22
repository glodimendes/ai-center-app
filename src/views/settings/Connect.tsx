import { useEffect, useState, type ReactNode } from 'react'
import { Copy } from 'lucide-react'
import type { ConnectInfo } from '@shared/feed'
import { api } from '@/lib/api'
import { act, useStore } from '@/store/app'
import { Button } from '@/components/ui'

/** How to point outside tools (Claude Code, Codex, AionUI) at the app's MCP server. */
export function ConnectSettings() {
  const [info, setInfo] = useState<ConnectInfo | null>(null)
  const [showSkill, setShowSkill] = useState(false)
  const load = () => void api.connectInfo().then(setInfo)
  useEffect(load, [])
  if (!info) return null
  return (
    <>
      <p className="px-3 -mb-6 text-[12px] font-semibold">Nothing to save here: copy what your tool needs.</p>
      <Block title="Claude Code" desc="Run once per profile in a terminal. The skill tells sessions started in any folder to use these tools.">
        {info.claude.map((p) => (
          <div key={p.dir} className="mb-3 last:mb-0">
            <div className="flex items-center gap-2 mb-1">
              <code className="flex-1 min-w-0 truncate text-[12px]">{p.dir}</code>
              <Button
                onClick={async () => {
                  await act(api.installSkill(p.dir), 'Skill written')
                  load()
                }}
              >
                {p.skillInstalled ? 'Update skill' : 'Install skill'}
              </Button>
            </div>
            <Snippet text={p.command} />
          </div>
        ))}
        <button onClick={() => setShowSkill(!showSkill)} className="text-[12px] font-medium text-accent hover:underline">
          {showSkill ? 'Hide' : 'Show'} what the skill contains (written to skills/ai-center/SKILL.md)
        </button>
        {showSkill && <Snippet text={info.skill} />}
      </Block>
      <Block title="Codex" desc="Add to ~/.codex/config.toml.">
        <Snippet text={info.codex} />
      </Block>
      <Block title="AionUI and other MCP clients" desc="Import this in the tool's MCP settings.">
        <Snippet text={info.json} />
      </Block>
      <Block title="Scheduled tasks" desc="Optional work to schedule in one of those tools, not in AI Center: copy a prompt into a new scheduled task there.">
        {info.scheduled.map((t) => (
          <div key={t.title} className="mb-3 last:mb-0">
            <div className="text-[12.5px] font-medium">
              {t.title} <span className="font-normal text-faint">{t.when}</span>
            </div>
            <Snippet text={t.prompt} />
          </div>
        ))}
      </Block>
    </>
  )
}

function Snippet({ text }: { text: string }) {
  const toast = useStore((s) => s.toast)
  return (
    <div className="relative mt-1">
      <pre className="select-text whitespace-pre-wrap break-all rounded-md bg-sunken px-3 py-2 pr-10 text-[11.5px]">{text}</pre>
      <Button kind="ghost" title="Copy" className="absolute top-1 right-1" onClick={() => void navigator.clipboard.writeText(text).then(() => toast('Copied'))}>
        <Copy size={12} />
      </Button>
    </div>
  )
}

function Block({ title, desc, children }: { title: string; desc: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="px-3 text-[13px] font-semibold text-muted">{title}</h2>
      <p className="px-3 text-[12px] text-muted mt-0.5 mb-2 leading-relaxed">{desc}</p>
      <div className="rounded-lg bg-panel shadow-sm px-[18px] py-4 @max-3xl:p-3 min-w-0">{children}</div>
    </section>
  )
}
