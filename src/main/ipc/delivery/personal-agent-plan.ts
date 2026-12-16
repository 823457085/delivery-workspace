import { realpath } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { runProcess } from '@orca/process-host'
import {
  personalAgentPlanSchema,
  type PersonalAgentPlan
} from '../../../shared/delivery/personal-agent-plan'
import { nodeModeEnv } from '../../../shared/runtime/install-sibling-require'

let pending: Promise<PersonalAgentPlan> | undefined

async function readPlan(): Promise<PersonalAgentPlan> {
  const home = homedir()
  const script = join(home, '.codex', 'skills', 'lzr-day', 'scripts', 'steward.mjs')
  if ((await realpath(script).catch(() => null)) !== script) {
    throw new Error('PERSONAL_AGENT_UNAVAILABLE')
  }
  try {
    const result = await runProcess({
      program: process.execPath,
      args: [script, 'plan', '--json'],
      cwd: dirname(script),
      env: nodeModeEnv({
        HOME: home,
        PATH: process.env.PATH,
        SystemRoot: process.env.SystemRoot,
        USERPROFILE: process.env.USERPROFILE,
        TMPDIR: process.env.TMPDIR,
        TEMP: process.env.TEMP,
        ORCA_BACKGROUND_LAUNCH: '1'
      }),
      timeoutMs: 30_000,
      maxOutputBytes: 2 * 1024 * 1024,
      killOnOutputLimit: true
    })
    // Steward exits 1 with a usable plan when some sources are unavailable.
    if (result.timedOut || result.outputTruncated || (result.code !== 0 && result.code !== 1)) {
      throw new Error('Invalid plan result')
    }
    return personalAgentPlanSchema.parse(JSON.parse(result.stdout))
  } catch {
    throw new Error('PERSONAL_AGENT_READ_FAILED')
  }
}

export function getPersonalAgentPlan(): Promise<PersonalAgentPlan> {
  pending ??= readPlan().finally(() => {
    pending = undefined
  })
  return pending
}
