import Anthropic from '@anthropic-ai/sdk'
import type { TranslateResult } from '@shared/types'
import { type EnrichedItem, type LlmContext, outputSchema, parseOutput, systemPrompt, userPayload } from './prompt'
import { __ } from '@shared/i18n'

export async function claudeTranslate(
  items: EnrichedItem[],
  ctx: LlmContext,
  opts: { key?: string; model: string; effort: 'low' | 'medium' | 'high' }
): Promise<{ results: TranslateResult[]; inputTokens: number; outputTokens: number }> {
  // Without a key the SDK itself uses ANTHROPIC_API_KEY or the sign-in from `ant auth login`.
  try {
    const client = opts.key ? new Anthropic({ apiKey: opts.key }) : new Anthropic()
    const stream = client.beta.messages.stream({
      model: opts.model,
      max_tokens: 32000,
      // When a request is refused, the API automatically tries a fallback model.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: opts.effort, format: { type: 'json_schema', schema: outputSchema(ctx) } },
      system: systemPrompt(ctx),
      messages: [{ role: 'user', content: userPayload(items, ctx) }]
    })
    const msg = await stream.finalMessage()
    if (msg.stop_reason === 'refusal') throw new Error(__('Claude refused to translate this request.'))
    if (msg.stop_reason === 'max_tokens') throw new Error(__('Claude: the response was too long, use a smaller batch size.'))
    const text = msg.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('')
    return { results: parseOutput(text), inputTokens: msg.usage.input_tokens, outputTokens: msg.usage.output_tokens }
  } catch (error) {
    if (error instanceof Anthropic.AuthenticationError) throw new Error(__('Claude: invalid API key.'))
    if (error instanceof Anthropic.RateLimitError) throw new Error(__('Claude: request limit exceeded, try again in a moment.'))
    if (error instanceof Anthropic.APIError) throw new Error(__('Claude: API error %1$s %2$s', error.status ?? '', error.message))
    if (!opts.key && error instanceof Anthropic.AnthropicError)
      throw new Error(__('Claude: the API key is missing. Enter it in Settings, or set ANTHROPIC_API_KEY, or sign in with “ant auth login”.'))
    throw error
  }
}
