import type { TranslateResult } from '@shared/types'
import { type EnrichedItem, type LlmContext, outputSchema, parseOutput, systemPrompt, userPayload } from './prompt'
import { __ } from '@shared/i18n'

const base = (url: string) => url.trim().replace(/\/+$/, '') || 'http://localhost:11434'

function connError(url: string, e: unknown): Error {
  // fetch reports an unavailable server as a TypeError ("fetch failed").
  if (e instanceof TypeError)
    return new Error(__('Ollama is not running at %s. Start the Ollama app (icon in the system tray) and try again.', base(url)))
  return e instanceof Error ? e : new Error(String(e))
}

export async function ollamaModels(url: string): Promise<string[]> {
  let res: Response
  try {
    res = await fetch(`${base(url)}/api/tags`)
  } catch (e) {
    throw connError(url, e)
  }
  if (!res.ok) throw new Error(__('Ollama: HTTP error %s', res.status))
  const data = (await res.json()) as { models?: { name: string }[] }
  return (data.models ?? []).map((m) => m.name).sort()
}

export async function ollamaTranslate(
  items: EnrichedItem[],
  ctx: LlmContext,
  opts: { url: string; model: string }
): Promise<{ results: TranslateResult[]; inputTokens: number; outputTokens: number }> {
  let res: Response
  try {
    res = await fetch(`${base(opts.url)}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: opts.model,
        stream: true,
        // Structured output: the model has to return JSON that follows the schema.
        format: outputSchema(ctx),
        options: { temperature: 0.2, num_ctx: 16384 },
        keep_alive: '30m',
        messages: [
          { role: 'system', content: systemPrompt(ctx) },
          { role: 'user', content: userPayload(items, ctx) }
        ]
      })
    })
  } catch (e) {
    throw connError(opts.url, e)
  }
  if (res.status === 404) throw new Error(__('Ollama: the model “%1$s” is not downloaded. Run in a terminal: ollama pull %2$s', opts.model, opts.model))
  if (!res.ok || !res.body) throw new Error(__('Ollama: HTTP error %1$s %2$s', res.status, await res.text()))

  // The response comes as NDJSON (one JSON object per line).
  const decoder = new TextDecoder()
  let buf = ''
  let content = ''
  let inputTokens = 0
  let outputTokens = 0
  const handle = (line: string) => {
    if (!line.trim()) return
    const chunk = JSON.parse(line) as {
      message?: { content?: string }
      error?: string
      done?: boolean
      prompt_eval_count?: number
      eval_count?: number
    }
    if (chunk.error) throw new Error(`Ollama: ${chunk.error}`)
    content += chunk.message?.content ?? ''
    if (chunk.done) {
      inputTokens = chunk.prompt_eval_count ?? 0
      outputTokens = chunk.eval_count ?? 0
    }
  }
  for await (const part of res.body as unknown as AsyncIterable<Uint8Array>) {
    buf += decoder.decode(part, { stream: true })
    let nl: number
    while ((nl = buf.indexOf('\n')) >= 0) {
      handle(buf.slice(0, nl))
      buf = buf.slice(nl + 1)
    }
  }
  handle(buf)
  try {
    return { results: parseOutput(content), inputTokens, outputTokens }
  } catch {
    throw new Error(__('Ollama: the model did not return valid JSON. Try a smaller batch or another model.'))
  }
}
