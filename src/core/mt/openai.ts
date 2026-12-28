// OpenAI and services with the same interface (Gemini, Mistral, OpenRouter, LM Studio…).
import { aiName, aiUrlOk } from '@shared/aiServices'
import type { TranslateResult } from '@shared/types'
import { type EnrichedItem, type LlmContext, outputSchema, parseOutput, systemPrompt, userPayload } from './prompt'
import { __ } from '@shared/i18n'

export async function openaiTranslate(
  items: EnrichedItem[],
  ctx: LlmContext,
  opts: { key: string; model: string; url: string }
): Promise<{ results: TranslateResult[]; inputTokens: number; outputTokens: number }> {
  const name = aiName(opts.url)
  if (!aiUrlOk(opts.url)) throw new Error(__('The AI service address must start with https:// (http:// works only on this computer and in the home network).'))
  if (!opts.model) throw new Error(__('%s: the model name is missing in Settings.', name))
  const send = (schema: boolean) =>
    fetch(`${opts.url.replace(/\/+$/, '')}/chat/completions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${opts.key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: opts.model,
        messages: [
          { role: 'system', content: systemPrompt(ctx) + (schema ? '' : `\n\nReply only with valid JSON that follows this schema:\n${JSON.stringify(outputSchema(ctx))}`) },
          { role: 'user', content: userPayload(items, ctx) }
        ],
        ...(schema ? { response_format: { type: 'json_schema', json_schema: { name: 'translations', strict: true, schema: outputSchema(ctx) } } } : {})
      })
    }).catch((e) => {
      throw new Error(__('%1$s: the service is not responding (%2$s).', name, e instanceof Error ? e.message : e))
    })
  let res = await send(true)
  if (res.status === 400 || res.status === 422) {
    // Some models do not support a response schema: try it with only a description in the prompt.
    const text = await res.text()
    if (!/response_format|json_schema|schema|structured/i.test(text)) throw new Error(__('%1$s: HTTP error %2$s %3$s', name, res.status, text.slice(0, 500)))
    res = await send(false)
  }
  if (res.status === 401) throw new Error(__('%s: invalid API key.', name))
  if (!res.ok) throw new Error(__('%1$s: HTTP error %2$s %3$s', name, res.status, (await res.text()).slice(0, 500)))
  const data = (await res.json()) as {
    choices?: { message: { content: string | null; refusal?: string } }[]
    usage?: { prompt_tokens?: number; completion_tokens?: number }
  }
  const m = data.choices?.[0]?.message
  if (!m?.content) throw new Error(__('%1$s: empty response %2$s', name, m?.refusal ?? ''))
  let results: TranslateResult[]
  try {
    // Without a schema, models often wrap JSON in ```json … ```.
    results = parseOutput(m.content.slice(m.content.indexOf('{'), m.content.lastIndexOf('}') + 1))
    if (!Array.isArray(results)) throw new Error()
  } catch {
    throw new Error(__('%s: the model did not return valid JSON. Try a smaller batch or another model.', name))
  }
  return { results, inputTokens: data.usage?.prompt_tokens ?? 0, outputTokens: data.usage?.completion_tokens ?? 0 }
}
