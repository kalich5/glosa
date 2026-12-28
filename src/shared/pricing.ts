// Claude API pricing in USD per million tokens (input, output). Used only to estimate spending.
const CLAUDE_PRICES: [RegExp, number, number][] = [
  [/fable-5-2|mythos-5-2/, 8, 40],
  [/fable|mythos/, 10, 50],
  [/opus-5-5/, 4, 20],
  [/opus/, 5, 25],
  [/sonnet-4/, 3, 15],
  [/sonnet/, 2, 10],
  [/haiku-5-5/, 0.1, 0.5],
  [/haiku/, 1, 5]
]

export function claudePrice(model: string): { input: number; output: number } | null {
  const hit = CLAUDE_PRICES.find(([re]) => re.test(model))
  return hit ? { input: hit[1], output: hit[2] } : null
}

export function claudeCost(model: string, inputTokens: number, outputTokens: number): number | undefined {
  const p = claudePrice(model)
  return p ? (inputTokens * p.input + outputTokens * p.output) / 1_000_000 : undefined
}

/** Rough estimate of the batch price before it starts (Czech output is ~1.3× longer, prompt overhead per batch). */
export function estimateClaudeCost(model: string, sourceChars: number, batches: number): number | undefined {
  const inTok = sourceChars / 3.5 + batches * 900 + sourceChars / 3.5 // source + system prompt + glossary/examples
  const outTok = (sourceChars * 1.3) / 3 + batches * 50
  return claudeCost(model, inTok, outTok)
}
