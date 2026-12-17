import type { TranslateResult } from '@shared/types'
import { type EnrichedItem, type LlmContext, OUTPUT_SCHEMA, parseOutput, systemPrompt, userPayload } from './prompt'

export async function openaiTranslate(
  items: EnrichedItem[],
  ctx: LlmContext,
  opts: { key: string; model: string }
): Promise<{ results: TranslateResult[]; inputTokens: number; outputTokens: number }> {
  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${opts.key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: opts.model,
      messages: [
        { role: 'system', content: systemPrompt(ctx) },
        { role: 'user', content: userPayload(items) }
      ],
      response_format: {
        type: 'json_schema',
        json_schema: { name: 'translations', strict: true, schema: OUTPUT_SCHEMA }
      }
    })
  })
  if (res.status === 401) throw new Error('OpenAI: neplatný API klíč.')
  if (!res.ok) throw new Error(`OpenAI: chyba HTTP ${res.status} ${await res.text()}`)
  const data = (await res.json()) as {
    choices: { message: { content: string | null; refusal?: string } }[]
    usage?: { prompt_tokens: number; completion_tokens: number }
  }
  const m = data.choices[0]?.message
  if (!m?.content) throw new Error(`OpenAI: prázdná odpověď ${m?.refusal ?? ''}`)
  return { results: parseOutput(m.content), inputTokens: data.usage?.prompt_tokens ?? 0, outputTokens: data.usage?.completion_tokens ?? 0 }
}
