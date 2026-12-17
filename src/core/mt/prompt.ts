import type { GlossaryHit, TmMatch, TranslateItem } from '@shared/types'

export interface LlmContext {
  languageName: string
  locale: string
  stylePrompt: string
  pluralForms: string
  nplurals: number
}

export interface EnrichedItem extends TranslateItem {
  glossary: GlossaryHit[]
  tm: TmMatch[]
}

export function systemPrompt(ctx: LlmContext): string {
  return `Jsi profesionální překladatel softwaru. Cílový jazyk: ${ctx.languageName} (locale "${ctx.locale}").

${ctx.stylePrompt}

Množná čísla: cílový jazyk má ${ctx.nplurals} tvarů podle pravidla "${ctx.pluralForms}". U položek se "source_plural" vrať v poli "forms" přesně ${ctx.nplurals} tvarů ve správném pořadí indexů. U ostatních položek vrať v "forms" právě jeden prvek.

Každá položka může obsahovat:
- "context": kontext (msgctxt) – pomáhá rozlišit význam,
- "note": poznámku pro překladatele od vývojáře,
- "glossary": závazné termíny (anglicky → přeloženo); skloňuj je podle potřeby, ale drž se jich,
- "similar": podobné již přeložené řetězce z paměti překladů pro sjednocení stylu.

Vrať překlad každé položky s jejím "id". Nic nevynechávej a nepřidávej vysvětlení.`
}

export function userPayload(items: EnrichedItem[]): string {
  const payload = items.map((it) => {
    const o: Record<string, unknown> = { id: it.id, source: it.msgid }
    if (it.msgid_plural) o.source_plural = it.msgid_plural
    if (it.msgctxt) o.context = it.msgctxt
    if (it.comment) o.note = it.comment
    if (it.glossary.length) o.glossary = it.glossary.slice(0, 12).map((g) => `${g.source} → ${g.target}${g.pos ? ` (${g.pos})` : ''}`)
    if (it.tm.length) o.similar = it.tm.slice(0, 2).map((m) => ({ source: m.source, translation: m.target[0] }))
    return o
  })
  return `Přelož tyto řetězce:\n\n${JSON.stringify(payload, null, 1)}`
}

export const OUTPUT_SCHEMA = {
  type: 'object',
  properties: {
    translations: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'integer' },
          forms: { type: 'array', items: { type: 'string' } }
        },
        required: ['id', 'forms'],
        additionalProperties: false
      }
    }
  },
  required: ['translations'],
  additionalProperties: false
} as const

export function parseOutput(text: string): { id: number; forms: string[] }[] {
  const data = JSON.parse(text) as { translations: { id: number; forms: string[] }[] }
  return data.translations
}
