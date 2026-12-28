// Glosář v DeepL: vlastní termíny se nahrají jako glosář DeepL a použijí při každém překladu.
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { dataDir } from '../paths'
import { __ } from '@shared/i18n'

// GLOSA_DEEPL_URL jen pro testy.
const base = (key: string) => process.env.GLOSA_DEEPL_URL || (key.endsWith(':fx') ? 'https://api-free.deepl.com' : 'https://api.deepl.com')
const sha = (s: string) => createHash('sha256').update(s).digest('hex').slice(0, 24)

export interface DeeplGlossaryState {
  id?: string
  /** Otisk obsahu + klíče; při změně se glosář v DeepL vytvoří znovu. */
  hash: string
  count: number
  at: string
  error?: string
}

type StateFile = Record<string, DeeplGlossaryState>

const file = () => join(dataDir(), 'deepl-glossary.json')
function readState(): StateFile {
  try {
    return existsSync(file()) ? (JSON.parse(readFileSync(file(), 'utf8')) as StateFile) : {}
  } catch {
    return {}
  }
}
const writeState = (s: StateFile) => writeFileSync(file(), JSON.stringify(s, null, 1))

/** Jazyk glosáře v DeepL je bez varianty (PT-BR → pt). */
export const glossaryLang = (deeplTarget: string) => deeplTarget.split('-')[0].toLowerCase()

export function deeplGlossaryState(target: string): DeeplGlossaryState | null {
  return readState()[glossaryLang(target)] ?? null
}

async function del(key: string, id: string): Promise<void> {
  await fetch(`${base(key)}/v2/glossaries/${encodeURIComponent(id)}`, { method: 'DELETE', headers: { Authorization: `DeepL-Auth-Key ${key}` } }).catch(
    () => undefined
  )
}

/**
 * Zajistí, že v DeepL je aktuální glosář pro daný cílový jazyk. Vrací jeho id,
 * nebo undefined (žádné termíny, nebo DeepL glosář odmítl – pak se přeloží bez něj).
 */
export async function ensureDeeplGlossary(key: string, target: string, entries: [string, string][], force = false): Promise<DeeplGlossaryState> {
  const lang = glossaryLang(target)
  const tsv = entries.map(([s, t]) => `${s.replace(/[\t\r\n]+/g, ' ')}\t${t.replace(/[\t\r\n]+/g, ' ')}`).join('\n')
  const hash = sha(sha(key) + lang + tsv)
  const all = readState()
  const prev = all[lang]
  if (!force && prev && prev.hash === hash && (prev.id || prev.error || !entries.length)) return prev
  if (prev?.id) await del(key, prev.id)
  let next: DeeplGlossaryState = { hash, count: entries.length, at: new Date().toISOString() }
  if (entries.length) {
    const res = await fetch(`${base(key)}/v2/glossaries`, {
      method: 'POST',
      headers: { Authorization: `DeepL-Auth-Key ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: `Glosa (${lang})`, source_lang: 'en', target_lang: lang, entries: tsv, entries_format: 'tsv' })
    })
    if (res.ok) {
      const d = (await res.json()) as { glossary_id: string; entry_count?: number }
      next = { ...next, id: d.glossary_id, count: d.entry_count ?? entries.length }
    } else {
      let msg = `HTTP ${res.status}`
      try {
        const j = (await res.json()) as { message?: string; detail?: string }
        msg = j.message ? `${j.message}${j.detail ? ' – ' + j.detail : ''}` : msg
      } catch {
        /* odpověď není JSON */
      }
      if (res.status === 403) msg = __('invalid API key')
      next = { ...next, error: __('DeepL did not accept the glossary: %s', msg) }
    }
  }
  all[lang] = next
  writeState(all)
  return next
}

/** Po chybě „glosář nenalezen“ (např. smazaný v účtu DeepL) zapomeneme uložené id. */
export function forgetDeeplGlossary(target: string): void {
  const all = readState()
  delete all[glossaryLang(target)]
  writeState(all)
}
