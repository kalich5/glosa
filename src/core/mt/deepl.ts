import type { TranslateItem, TranslateResult } from '@shared/types'
import { protect, restore } from './placeholders'
import { __ } from '@shared/i18n'

export class DeeplError extends Error {
  constructor(
    message: string,
    public status: number
  ) {
    super(message)
  }
}

// GLOSA_DEEPL_URL is only for tests.
const endpointBase = (key: string) => process.env.GLOSA_DEEPL_URL || (key.endsWith(':fx') ? 'https://api-free.deepl.com' : 'https://api.deepl.com')

export async function deeplUsage(key: string): Promise<{ count: number; limit: number }> {
  const res = await fetch(`${endpointBase(key)}/v2/usage`, { headers: { Authorization: `DeepL-Auth-Key ${key}` } })
  if (res.status === 403) throw new Error(__('DeepL: invalid API key.'))
  if (!res.ok) throw new Error(__('DeepL: HTTP error %s', res.status))
  const d = (await res.json()) as { character_count: number; character_limit: number }
  return { count: d.character_count, limit: d.character_limit }
}

export async function deeplTranslate(
  items: TranslateItem[],
  nplurals: number,
  opts: { key: string; target: string; formality: string; glossaryId?: string }
): Promise<{ results: TranslateResult[]; chars: number }> {
  const endpoint = `${endpointBase(opts.key)}/v2/translate`
  const target = opts.target

  // Every item is split into singular (+ plural) and translated in one request.
  const texts: { xml: string; tokens: string[] }[] = []
  for (const it of items) {
    texts.push(protect(it.msgid))
    if (it.msgid_plural) texts.push(protect(it.msgid_plural))
  }
  const body: Record<string, unknown> = {
    text: texts.map((t) => t.xml),
    source_lang: 'EN',
    target_lang: target,
    tag_handling: 'xml',
    ignore_tags: ['x'],
    preserve_formatting: true
  }
  if (opts.formality !== 'default') body.formality = opts.formality
  if (opts.glossaryId) body.glossary_id = opts.glossaryId
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { Authorization: `DeepL-Auth-Key ${opts.key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  })
  if (res.status === 403) throw new Error(__('DeepL: invalid API key.'))
  if (res.status === 456) throw new Error(__('DeepL: the monthly character limit is used up.'))
  if (!res.ok) throw new DeeplError(__('DeepL: HTTP error %1$s %2$s', res.status, await res.text()), res.status)
  const data = (await res.json()) as { translations: { text: string }[] }
  const out: TranslateResult[] = []
  let k = 0
  for (const it of items) {
    const sing = restore(data.translations[k].text, texts[k].tokens)
    k++
    if (it.msgid_plural) {
      const plur = restore(data.translations[k].text, texts[k].tokens)
      k++
      // DeepL does not know plural forms: form 1 = singular, the others = plural. A translator has to check them.
      out.push({ id: it.id, forms: Array.from({ length: nplurals }, (_, i) => (i === 0 ? sing : plur)) })
    } else out.push({ id: it.id, forms: [sing] })
  }
  // DeepL charges the characters of the source text (without our tags).
  const chars = items.reduce((a, it) => a + it.msgid.length + (it.msgid_plural?.length ?? 0), 0)
  return { results: out, chars }
}
