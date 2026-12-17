import Anthropic from '@anthropic-ai/sdk'
import type { TranslateResult } from '@shared/types'
import { type EnrichedItem, type LlmContext, OUTPUT_SCHEMA, parseOutput, systemPrompt, userPayload } from './prompt'

export async function claudeTranslate(
  items: EnrichedItem[],
  ctx: LlmContext,
  opts: { key?: string; model: string; effort: 'low' | 'medium' | 'high' }
): Promise<{ results: TranslateResult[]; inputTokens: number; outputTokens: number }> {
  // Bez klíče SDK samo použije ANTHROPIC_API_KEY nebo přihlášení z `ant auth login`.
  try {
    const client = opts.key ? new Anthropic({ apiKey: opts.key }) : new Anthropic()
    const stream = client.beta.messages.stream({
      model: opts.model,
      max_tokens: 32000,
      // Při odmítnutí požadavku API automaticky zkusí záložní model.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: opts.effort, format: { type: 'json_schema', schema: OUTPUT_SCHEMA } },
      system: systemPrompt(ctx),
      messages: [{ role: 'user', content: userPayload(items) }]
    })
    const msg = await stream.finalMessage()
    if (msg.stop_reason === 'refusal') throw new Error('Claude odmítl tento požadavek přeložit.')
    if (msg.stop_reason === 'max_tokens') throw new Error('Claude: odpověď byla příliš dlouhá, zmenšete velikost dávky.')
    const text = msg.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('')
    return { results: parseOutput(text), inputTokens: msg.usage.input_tokens, outputTokens: msg.usage.output_tokens }
  } catch (error) {
    if (error instanceof Anthropic.AuthenticationError) throw new Error('Claude: neplatný API klíč.')
    if (error instanceof Anthropic.RateLimitError) throw new Error('Claude: překročen limit požadavků, zkuste to za chvíli.')
    if (error instanceof Anthropic.APIError) throw new Error(`Claude: chyba API ${error.status ?? ''} ${error.message}`)
    if (!opts.key && error instanceof Anthropic.AnthropicError)
      throw new Error('Claude: chybí API klíč. Zadejte ho v Nastavení, nebo nastavte ANTHROPIC_API_KEY či se přihlaste příkazem "ant auth login".')
    throw error
  }
}
