import type { GlossaryHit, TmMatch, TranslateItem, TranslateResult } from '@shared/types'

export interface LlmContext {
  languageName: string
  locale: string
  stylePrompt: string
  pluralForms: string
  nplurals: number
  /** Proofreading of existing translations. */
  review?: boolean
}

export interface EnrichedItem extends TranslateItem {
  glossary: GlossaryHit[]
  tm: TmMatch[]
}

// Decisions of the translation editor for Czech; the terms are in builtinTerms.ts.
const CS_RULES = `Rules for Czech (they take precedence over the glossary):
- Address the user formally (vykání). Do not translate "Please" ("Please enter…" → „Zadejte…“) and never use the word „prosím“.
- Use the infinitive for buttons and menu items ("Save" → „Uložit“).
- If a glossary term has several options separated by "/", choose the one that fits the meaning in the sentence.
- Theme is „šablona“, also inside plugins. Use „motiv“ only for the dark or light color mode.
- Tag is „štítek“, also for HTML and themes. Category is „rubrika“, only product category is „kategorie produktů“.
- Slug is „název v URL“. Plan is „plán“.
- Name is „Jméno“ for a person and „Název“ for a thing. State is „Stát“ or „Kraj“ in an address and „Stav“ for a record.
- Do not translate names of plugins, products, plans and protocols, values from code, API field names and CSS values.
- Do not decline what is substituted for %s: put it after a colon or in brackets („Nastavení (%s) bylo uloženo.“, „Nové: %s“).
- Write a number in a string without plural forms so that the sentence works for every number ("%s days" → „Počet dní: %s“).
- Avoid forms that depend on the gender of the user, and the „(a)“ notation. Put a status without a subject in the neuter (Cancelled → Zrušeno).
- Use Czech quotation marks „…“, a decimal comma, a space before % (20 %) and the currency after the number (19 $). Do not convert amounts or currency.`

const REVIEW = `Your task is proofreading, not translating again. "translation" is an existing translation made by a person. Look for real mistakes: a wrong meaning, typos, grammar, a violated glossary or rule, a damaged placeholder. Do not change a correct translation just because it could be worded differently.

`

export function systemPrompt(ctx: LlmContext): string {
  return `You are a professional software translator. Target language: ${ctx.languageName} (locale "${ctx.locale}").

${ctx.locale.startsWith('cs') ? CS_RULES + '\n\n' : ''}${ctx.stylePrompt}

Plurals: the target language has ${ctx.nplurals} forms according to the rule "${ctx.pluralForms}". For items with "source_plural", return exactly ${ctx.nplurals} forms in the "forms" field, in the correct index order. For other items, return exactly one element in "forms".

${ctx.review ? REVIEW : ''}Each item may contain:
- "context": the context (msgctxt) – helps to tell the meaning,
- "note": a note from the developer to translators,
- "glossary": binding terms (English → translation); inflect them as needed, but use them,
- "similar": similar strings already translated, from the translation memory, to keep the style consistent.

${
    ctx.review
      ? 'Return only the items that need a correction, with their "id", all corrected "forms" and a "note" with a short reason. Leave out the items that are fine; if all are fine, return an empty list.'
      : 'Return the translation of every item with its "id". Do not leave anything out and do not add explanations.'
  }`
}

export function userPayload(items: EnrichedItem[], ctx: LlmContext): string {
  const payload = items.map((it) => {
    const o: Record<string, unknown> = { id: it.id, source: it.msgid }
    if (it.msgid_plural) o.source_plural = it.msgid_plural
    if (ctx.review) o.translation = it.current
    if (it.msgctxt) o.context = it.msgctxt
    if (it.comment) o.note = it.comment
    if (it.glossary.length) o.glossary = it.glossary.slice(0, 12).map((g) => `${g.source} → ${g.target}${g.pos ? ` (${g.pos})` : ''}`)
    if (it.tm.length) o.similar = it.tm.slice(0, 2).map((m) => ({ source: m.source, translation: m.target[0] }))
    return o
  })
  return `${ctx.review ? 'Proofread these translations' : 'Translate these strings'}:\n\n${JSON.stringify(payload, null, 1)}`
}

export const outputSchema = ({ review }: LlmContext) => ({
  type: 'object',
  properties: {
    translations: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'integer' },
          forms: { type: 'array', items: { type: 'string' } },
          ...(review ? { note: { type: 'string' } } : {})
        },
        required: ['id', 'forms', ...(review ? ['note'] : [])],
        additionalProperties: false
      }
    }
  },
  required: ['translations'],
  additionalProperties: false
})

export function parseOutput(text: string): TranslateResult[] {
  const data = JSON.parse(text) as { translations: TranslateResult[] }
  return data.translations
}
