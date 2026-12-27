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

// Obecná rozhodnutí editora překladu pro češtinu; termíny jsou v builtinTerms.ts.
const CS_RULES = `Pravidla pro češtinu (mají přednost před glosářem):
- Uživateli vykej. „Please“ nepřekládej („Please enter…“ → „Zadejte…“), slovo „prosím“ nepoužívej.
- Má-li termín v glosáři víc možností oddělených „/“, vyber tu, která odpovídá významu v dané větě.
- Theme je šablona i uvnitř pluginů. Slovo „motiv“ použij jen pro tmavý nebo světlý režim barev.
- Tag je štítek u příspěvků, produktů a kontaktů, jinak (HTML, měření, šablony) značka. Category je rubrika u příspěvků, kategorie u produktů.
- Slug je „název v URL“, když je součástí adresy, jinak „identifikátor“. Plan je u předplatného a ceníku „tarif“.
- Name je u osoby „Jméno“, u věci „Název“. State je v adrese „Stát“ nebo „Kraj“, u záznamu „Stav“.
- Názvy pluginů, produktů, tarifů a protokolů, hodnoty z kódu, názvy polí API a hodnoty CSS nepřekládej.
- Neskloňuj, co se dosazuje za %s: dej to za dvojtečku nebo do závorky („Nastavení (%s) bylo uloženo.“, „Nové: %s“).
- Číslo v řetězci bez množného čísla napiš tak, aby věta platila pro každé číslo („%s days“ → „Počet dní: %s“).
- Vyhýbej se tvarům podle rodu uživatele i zápisu „(a)“. Samostatný stav bez předmětu dej do středního rodu (Cancelled → Zrušeno).
- Piš české uvozovky „…“, desetinnou čárku, mezeru před % (20 %) a měnu za číslem (19 $). Částky ani měnu nepřepočítávej.`

export function systemPrompt(ctx: LlmContext): string {
  return `Jsi profesionální překladatel softwaru. Cílový jazyk: ${ctx.languageName} (locale "${ctx.locale}").

${ctx.locale.startsWith('cs') ? CS_RULES + '\n\n' : ''}${ctx.stylePrompt}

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
