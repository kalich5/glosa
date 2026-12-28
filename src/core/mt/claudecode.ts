// Claude through Claude Code in non-interactive mode (claude -p) – paid from the Claude subscription (Pro/Max).
import { spawn } from 'node:child_process'
import type { TranslateResult } from '@shared/types'
import { type EnrichedItem, type LlmContext, outputSchema, parseOutput, systemPrompt, userPayload } from './prompt'
import { __ } from '@shared/i18n'

export interface ClaudeCodeOpts {
  /** Long-lived token from the `claude setup-token` command. */
  token: string
  model: string
  effort: 'low' | 'medium' | 'high'
  /** Path to the claude program (default: from PATH). */
  bin?: string
  timeoutMs?: number
}

interface CliResult {
  is_error?: boolean
  subtype?: string
  result?: string
  structured_output?: unknown
  api_error_status?: number | null
  usage?: { input_tokens?: number; output_tokens?: number; cache_read_input_tokens?: number; cache_creation_input_tokens?: number }
}

/** Runs Claude Code without tools and without saving the session and returns its result as JSON. */
function runCli(prompt: string, system: string, schema: object, opts: ClaudeCodeOpts): Promise<CliResult> {
  const args = [
    '-p',
    '--output-format',
    'json',
    '--json-schema',
    JSON.stringify(schema),
    '--model',
    opts.model,
    '--effort',
    opts.effort,
    '--tools',
    '',
    '--system-prompt',
    system,
    '--no-session-persistence',
    '--strict-mcp-config'
  ]
  // Sign in only with the subscription token; an API key from the environment would take precedence, so it is removed.
  const env: NodeJS.ProcessEnv = { ...process.env, CLAUDE_CODE_OAUTH_TOKEN: opts.token, DISABLE_AUTOUPDATER: '1', CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1' }
  delete env.ANTHROPIC_API_KEY
  delete env.ANTHROPIC_AUTH_TOKEN

  return new Promise((resolve, reject) => {
    const child = spawn(opts.bin || 'claude', args, { env, stdio: ['pipe', 'pipe', 'pipe'] })
    let out = ''
    let err = ''
    const timer = setTimeout(() => {
      child.kill('SIGKILL')
      reject(new Error(__('Claude Code: the translation took too long, use a smaller batch size.')))
    }, opts.timeoutMs ?? 10 * 60000)
    child.stdout.on('data', (d) => (out += d))
    child.stderr.on('data', (d) => (err += d))
    child.on('error', (e: NodeJS.ErrnoException) => {
      clearTimeout(timer)
      reject(new Error(e.code === 'ENOENT' ? __('Claude Code is not installed on the server (the “claude” program was not found).') : `Claude Code: ${e.message}`))
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      try {
        resolve(JSON.parse(out.trim().split('\n').pop() || '') as CliResult)
      } catch {
        const why = (err || out).trim().split('\n').slice(-3).join(' ').slice(0, 400)
        reject(new Error(__('Claude Code failed (code %1$s)%2$s', code ?? undefined, why ? ': ' + why : '.')))
      }
    })
    child.stdin.end(prompt)
  })
}

export async function claudeCodeTranslate(
  items: EnrichedItem[],
  ctx: LlmContext,
  opts: ClaudeCodeOpts
): Promise<{ results: TranslateResult[]; inputTokens: number; outputTokens: number }> {
  const r = await runCli(userPayload(items, ctx), systemPrompt(ctx), outputSchema(ctx), opts)
  if (r.is_error || r.subtype !== 'success') {
    const msg = String(r.result ?? '').slice(0, 300)
    if (r.api_error_status === 401 || /invalid.*(token|api key)|authenticat|log ?in/i.test(msg))
      throw new Error(__('Claude Code: sign-in failed – the token from “claude setup-token” is invalid or has expired.'))
    if (r.api_error_status === 429 || /limit/i.test(msg)) throw new Error(__('Claude Code: the subscription limit is used up, try again later.') + ' ' + msg)
    throw new Error(`Claude Code: ${msg || __('translation failed')}`)
  }
  const data = r.structured_output ?? r.result ?? ''
  const u = r.usage ?? {}
  return {
    results: parseOutput(typeof data === 'string' ? data : JSON.stringify(data)),
    inputTokens: (u.input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0),
    outputTokens: u.output_tokens ?? 0
  }
}
