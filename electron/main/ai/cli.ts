import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import type { CliInfo } from '@shared/engines'
import { resolveBinary } from './engines'

const exec = promisify(execFile)

/** Which of the CLIs behind Update context and the planning questions are installed (setup dialog and checklist). */
export function detectCli(): Promise<CliInfo[]> {
  return Promise.all(
    (['claude', 'codex'] as const).map(async (engine): Promise<CliInfo> => {
      try {
        const path = await resolveBinary(engine)
        const { stdout } = await exec(path, ['--version'])
        return { engine, path, version: stdout.trim().split('\n')[0] }
      } catch (e) {
        return { engine, error: (e as Error).message }
      }
    })
  )
}
