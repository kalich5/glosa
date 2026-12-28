// Glossaries: WordPress.org, custom (editable), imported TBX (e.g. Microsoft terminology) and CSV.
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { NOT_TRANSLATED } from '@shared/qa'
import type { GlossaryHit, GlossarySourceInfo, GlossaryTerm } from '@shared/types'
import { BUILTIN_TERMS } from './builtinTerms'
import { dataDir } from './paths'
import { __ } from '@shared/i18n'

// GLOSA_WPORG_URL is only for tests.
const WPORG = process.env.GLOSA_WPORG_URL || 'https://translate.wordpress.org'

export interface GlossaryFile {
  id: string
  label: string
  /** GlotPress code (cs, de, pt-br) */
  locale: string
  updatedAt: string
  /** Whether the quality check watches these terms. */
  check: boolean
  /** The custom glossary can be edited in the app. */
  editable: boolean
  /** Project glossary of a plugin: applies only to files with this text domain (slug). */
  project?: string
  terms: GlossaryTerm[]
}

const sources = new Map<string, GlossaryFile>()

type Entry = { term: GlossaryTerm; src: GlossaryFile; prio: number }
let index = new Map<string, Entry[]>()

function dir(): string {
  const d = join(dataDir(), 'glossaries')
  mkdirSync(d, { recursive: true })
  return d
}

const safeId = (id: string) => id.replace(/[^a-z0-9_.-]+/gi, '_')
const fileFor = (id: string) => join(dir(), safeId(id) + '.json')
const slug = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\.[a-z0-9]+$/, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60) || 'glosar'

export const wporgId = (locale: string) => `wporg-${locale}`
export const ownId = (locale: string) => `own-${locale}`
export const pluginId = (slug: string, locale: string) => `plugin-${slug}-${locale}`

// ---------- Index for fast lookup (even tens of thousands of terms) ----------

const WORD = /[\p{L}\p{N}]+/gu
const firstWord = (s: string) => (s.toLowerCase().match(WORD) ?? [''])[0]
/** Word variants without common English endings, so that "posts" finds the term "post". */
function variants(w: string): string[] {
  const out = [w]
  for (const suf of ['ing', 'es', 'ed', 's', 'd']) if (w.length > suf.length + 2 && w.endsWith(suf)) out.push(w.slice(0, -suf.length))
  if (w.endsWith('ies') && w.length > 4) out.push(w.slice(0, -3) + 'y')
  if (w.endsWith('ing') && w.length > 5) out.push(w.slice(0, -3) + 'e')
  return out
}

/** Built-in terms are part of both the app and the server, so they are not stored, synchronized or backed up. */
const BUILTIN: GlossaryFile[] = Object.entries(BUILTIN_TERMS).map(([locale, terms]) => ({
  id: `builtin-${locale}`,
  // Evaluated when read, so it follows the current UI language.
  get label() {
    return __('Glosa terminology (%s)', locale)
  },
  locale,
  updatedAt: '',
  check: true,
  editable: false,
  terms
}))

// Custom > project glossary of the plugin > built-in terms > WordPress.org > CSV > TBX.
const BUILTIN_PRIO = 2
const HINT = 5
const prioOf = (s: GlossaryFile) => (s.editable ? 0 : s.project ? 1 : s.id.startsWith('builtin-') ? BUILTIN_PRIO : s.id.startsWith('wporg-') ? 3 : s.check ? 4 : HINT)

function rebuild(): void {
  index = new Map()
  for (const src of [...BUILTIN, ...sources.values()]) {
    const prio = prioOf(src)
    for (const term of src.terms) {
      const k = firstWord(term.source)
      let list = index.get(k)
      if (!list) index.set(k, (list = []))
      list.push({ term, src, prio })
    }
  }
}

const termRegexCache = new Map<string, RegExp>()
function termRegex(term: string): RegExp {
  let re = termRegexCache.get(term)
  if (!re) {
    const esc = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    // Tolerates common English endings (s, es, ed, ing).
    re = new RegExp(`(?<![\\p{L}\\p{N}])${esc}(?:s|es|ed|d|ing)?(?![\\p{L}\\p{N}])`, 'iu')
    if (termRegexCache.size > 50000) termRegexCache.clear()
    termRegexCache.set(term, re)
  }
  return re
}

export function glossaryFor(text: string, locale = 'cs', project?: string): GlossaryHit[] {
  if (!text) return []
  const words = new Set<string>()
  for (const w of text.toLowerCase().match(WORD) ?? []) for (const v of variants(w)) words.add(v)
  const cands: Entry[] = [...(index.get('') ?? [])]
  for (const w of words) cands.push(...(index.get(w) ?? []))
  // The same term in several glossaries: the one with a higher priority first (custom, plugin glossary, …).
  cands.sort((a, b) => a.prio - b.prio)
  const hits: (GlossaryHit & { prio: number })[] = []
  const seen = new Set<string>()
  for (const { term, src, prio } of cands) {
    if (src.locale !== locale || (src.project && src.project !== project)) continue
    const sig = term.source.toLowerCase() + '\u0000' + term.target
    if (seen.has(sig)) continue
    const m = text.match(termRegex(term.source))
    if (!m) continue
    seen.add(sig)
    hits.push({ ...term, matched: m[0], origin: src.label, check: src.check, prio })
  }
  // A built-in term replaces a different translation from WordPress.org and CSV (AI would get both otherwise)
  // and itself gives way to the custom glossary and the plugin glossary.
  const has = (h: { source: string }, ok: (prio: number) => boolean) => hits.some((x) => ok(x.prio) && x.source.toLowerCase() === h.source.toLowerCase())
  const valid = hits.filter((h) => (h.prio === BUILTIN_PRIO ? !has(h, (p) => p < BUILTIN_PRIO) : h.prio < BUILTIN_PRIO || h.prio === HINT || !has(h, (p) => p === BUILTIN_PRIO)))
  // Longer terms first (e.g. "custom field" before "field"), then custom, WordPress.org, others.
  return valid
    .sort((a, b) => b.source.length - a.source.length || a.prio - b.prio)
    .slice(0, 40)
    .map(({ prio: _p, ...h }) => h)
}

// ---------- Loading and saving ----------

function store(g: GlossaryFile): void {
  writeFileSync(fileFor(g.id), JSON.stringify(g))
  sources.set(g.id, g)
  rebuild()
}

export function loadGlossary(): void {
  sources.clear()
  // Converts the old single glossary (versions 0.1–0.2) to the WordPress.org source.
  const old = join(dataDir(), 'glossary.json')
  if (existsSync(old)) {
    try {
      const d = JSON.parse(readFileSync(old, 'utf8')) as { updatedAt: string; terms: GlossaryTerm[] }
      const g: GlossaryFile = { id: wporgId('cs'), label: 'WordPress.org (cs)', locale: 'cs', updatedAt: d.updatedAt, check: true, editable: false, terms: d.terms }
      writeFileSync(fileFor(g.id), JSON.stringify(g))
      renameSync(old, old + '.bak')
    } catch {
      /* ignore a damaged file */
    }
  }
  for (const f of readdirSync(dir())) {
    if (!f.endsWith('.json')) continue
    try {
      const g = JSON.parse(readFileSync(join(dir(), f), 'utf8')) as GlossaryFile
      if (g.id && Array.isArray(g.terms)) sources.set(g.id, g)
    } catch {
      /* skip a damaged file */
    }
  }
  rebuild()
}

export function glossarySources(): GlossarySourceInfo[] {
  return [...BUILTIN, ...sources.values()]
    .sort((a, b) => prioOf(a) - prioOf(b) || a.label.localeCompare(b.label))
    .map(({ terms, ...g }) => ({ ...g, count: terms.length }))
}

export function glossaryTotals(locale?: string): { count: number; updatedAt: string | null } {
  let count = 0
  let updatedAt: string | null = null
  for (const g of sources.values()) {
    if (locale && g.locale !== locale) continue
    count += g.terms.length
    if (g.id.startsWith('wporg-') && (!updatedAt || g.updatedAt > updatedAt)) updatedAt = g.updatedAt
  }
  return { count, updatedAt }
}

export function removeGlossarySource(id: string): void {
  sources.delete(id)
  rmSync(fileFor(id), { force: true })
  rebuild()
}

/** Saves a glossary under the given id (an import or a copy from the server). */
export function storeGlossary(g: Omit<GlossaryFile, 'updatedAt'> & { updatedAt?: string }): GlossaryFile {
  const full: GlossaryFile = { ...g, updatedAt: g.updatedAt ?? new Date().toISOString() }
  store(full)
  return full
}

// ---------- WordPress.org ----------

/** Simple CSV parser (quotes, doubled quotes, new lines inside a field). */
export function parseCsv(text: string, sep = ','): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let q = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (q) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"'
          i++
        } else q = false
      } else field += c
    } else if (c === '"' && field === '') q = true
    else if (c === sep) {
      row.push(field)
      field = ''
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else field += c
  }
  if (field || row.length) {
    row.push(field)
    rows.push(row)
  }
  return rows.filter((r) => r.some((f) => f.trim()))
}

export async function downloadGlossary(locale: string): Promise<void> {
  const res = await fetch(`${WPORG}/locale/${encodeURIComponent(locale)}/default/glossary/-export/`)
  if (!res.ok) throw new Error(__('Could not download the glossary for “%1$s” (HTTP %2$s).', locale, res.status))
  const terms = csvTerms(await res.text())
  if (!terms.length) throw new Error(__('The glossary for “%s” is empty.', locale))
  storeGlossary({ id: wporgId(locale), label: `WordPress.org (${locale})`, locale, check: true, editable: false, terms })
}

export const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,99}$/

/** Project glossary of a plugin from translate.wordpress.org (not every plugin has one in every language). */
export async function downloadPluginGlossary(slug: string, locale: string): Promise<GlossaryFile> {
  if (!SLUG_RE.test(slug)) throw new Error(__('Enter a plugin slug, e.g. woocommerce.'))
  for (const track of ['stable', 'dev']) {
    const res = await fetch(`${WPORG}/projects/wp-plugins/${slug}/${track}/${encodeURIComponent(locale)}/default/glossary/-export/`)
    if (res.status === 404) continue
    if (!res.ok) throw new Error(__('Could not download the glossary of the plugin “%1$s” (HTTP %2$s).', slug, res.status))
    const terms = csvTerms(await res.text())
    if (!terms.length) break
    return storeGlossary({ id: pluginId(slug, locale), label: __('Plugin %1$s (%2$s)', slug, locale), locale, project: slug, check: true, editable: false, terms })
  }
  throw new Error(__('The plugin “%1$s” has no glossary for the language %2$s on translate.wordpress.org.', slug, locale))
}

// ---------- TBX and CSV import ----------

const HEADER_RE = /^(en|en[-_]\w+|source|zdroj|term|termín|original|originál|english)$/i

/** CSV/TSV: source, translation, [part of speech], [description]. A header row is skipped. */
export function csvTerms(text: string): GlossaryTerm[] {
  const first = text.split(/\r?\n/, 1)[0] ?? ''
  const sep = first.includes('\t') ? '\t' : first.split(';').length > first.split(',').length ? ';' : ','
  const rows = parseCsv(text.replace(/^\uFEFF/, ''), sep)
  if (rows[0] && HEADER_RE.test(rows[0][0]?.trim() ?? '')) rows.shift()
  return rows
    .filter((r) => r[0]?.trim() && r[1]?.trim())
    .map((r) => ({
      source: r[0].trim(),
      target: r[1].trim(),
      ...(r[2]?.trim() ? { pos: r[2].trim() } : {}),
      ...(r[3]?.trim() ? { description: r[3].trim() } : {})
    }))
}

const ENT: Record<string, string> = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'", nbsp: '\u00a0' }
const decode = (s: string) =>
  s
    .replace(/<[^>]+>/g, '')
    .replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e: string) =>
      e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : (ENT[e] ?? m)
    )
    .replace(/\s+/g, ' ')
    .trim()

const langOf = (attrs: string) => (attrs.match(/xml:lang\s*=\s*["']([^"']+)["']/i)?.[1] ?? '').toLowerCase().replace('_', '-')

/** Does the TBX language (cs-CZ) match the GlotPress code (cs, pt-br)? */
function langMatches(tbxLang: string, gp: string): boolean {
  const g = gp.toLowerCase()
  if (tbxLang === g) return true
  if (g.includes('-')) return tbxLang === g || tbxLang.startsWith(g + '-')
  return tbxLang === g || tbxLang.startsWith(g + '-')
}

/** TBX (TBX-Basic, MultiTerm, terminologie Microsoftu; TBX v2 i v3). */
export function tbxTerms(xml: string, locale: string): { terms: GlossaryTerm[]; langs: string[] } {
  const terms: GlossaryTerm[] = []
  const langs = new Set<string>()
  const entryRe = /<(termEntry|conceptEntry)\b[^>]*>([\s\S]*?)<\/\1>/g
  const langRe = /<(langSet|langSec)\b([^>]*)>([\s\S]*?)<\/\1>/g
  const termRe = /<term\b[^>]*>([\s\S]*?)<\/term>/g
  for (const e of xml.matchAll(entryRe)) {
    const body = e[2]
    let src: string[] = []
    let tgt: string[] = []
    let pos: string | undefined
    let def: string | undefined
    for (const ls of body.matchAll(langRe)) {
      const lang = langOf(ls[2])
      langs.add(lang)
      const words = [...ls[3].matchAll(termRe)].map((m) => decode(m[1])).filter(Boolean)
      if (lang.startsWith('en')) {
        src = src.concat(words)
        pos ??= ls[3].match(/<termNote[^>]*type=["']partOfSpeech["'][^>]*>([\s\S]*?)<\/termNote>/i)?.[1]?.trim()
        def ??= ls[3].match(/<descrip[^>]*type=["']definition["'][^>]*>([\s\S]*?)<\/descrip>/i)?.[1]
      } else if (langMatches(lang, locale)) tgt = tgt.concat(words)
    }
    def ??= body.match(/<descrip[^>]*type=["']definition["'][^>]*>([\s\S]*?)<\/descrip>/i)?.[1]
    if (!src.length || !tgt.length) continue
    const target = [...new Set(tgt)].join(', ')
    for (const s of new Set(src))
      terms.push({ source: s, target, ...(pos ? { pos: decode(pos) } : {}), ...(def ? { description: decode(def).slice(0, 300) } : {}) })
  }
  return { terms, langs: [...langs] }
}

/** Reads a glossary file (.tbx/.xml or .csv/.tsv) and returns the terms for the given language. */
export function parseGlossaryFile(name: string, data: string, locale: string): { kind: 'tbx' | 'csv'; terms: GlossaryTerm[] } {
  const isXml = /\.(tbx|xml)$/i.test(name) || /^\s*(<\?xml|<martif|<tbx)/i.test(data.slice(0, 500))
  if (isXml) {
    const { terms, langs } = tbxTerms(data, locale)
    if (!terms.length) {
      const list = langs.filter((l) => !l.startsWith('en')).slice(0, 8)
      throw new Error(__('The file has no terms for the language “%1$s”%2$s.', locale, list.length ? __(' (it contains: %s)', list.join(', ')) : ''))
    }
    return { kind: 'tbx', terms }
  }
  const terms = csvTerms(data)
  if (!terms.length) throw new Error(__('The file has no terms (expected columns: source, translation, part of speech, description).'))
  return { kind: 'csv', terms }
}

export function importGlossary(name: string, kind: 'tbx' | 'csv', locale: string, terms: GlossaryTerm[]): GlossaryFile {
  const base = name.replace(/\.[a-z0-9]+$/i, '')
  return storeGlossary({
    id: `${kind}-${slug(base)}-${locale}`,
    label: `${base} (${locale})`,
    locale,
    // Large terminologies (Microsoft) only give hints; only smaller custom CSV files are checked.
    check: kind === 'csv',
    editable: false,
    terms
  })
}

// ---------- Custom glossary ----------

export function ownTerms(locale: string): GlossaryTerm[] {
  return sources.get(ownId(locale))?.terms ?? []
}

export function setOwnTerms(locale: string, terms: GlossaryTerm[]): GlossaryFile {
  const clean = new Map<string, GlossaryTerm>()
  for (const t of terms) {
    const source = t.source?.trim()
    const target = t.target?.trim()
    if (!source || !target) continue
    clean.set(source.toLowerCase() + '\u0000' + (t.pos ?? ''), {
      source,
      target,
      ...(t.pos?.trim() ? { pos: t.pos.trim() } : {}),
      ...(t.description?.trim() ? { description: t.description.trim() } : {})
    })
  }
  return storeGlossary({ id: ownId(locale), label: __('Custom glossary (%s)', locale), locale, check: true, editable: true, terms: [...clean.values()] })
}

export function termsToCsv(terms: GlossaryTerm[]): string {
  const q = (s = '') => (/[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s)
  return ['en,translation,pos,description', ...terms.map((t) => [t.source, t.target, t.pos, t.description].map(q).join(','))].join('\r\n') + '\r\n'
}

/**
 * Terms for the DeepL glossary: custom and built-in (+ optionally WordPress.org). DeepL wants every
 * source only once and without tabs and new lines; it takes the first of several translation variants.
 */
export function deeplEntries(locale: string, includeWporg: boolean): [string, string][] {
  const out = new Map<string, [string, string]>()
  const add = (terms: GlossaryTerm[]) => {
    for (const t of terms) {
      const s = t.source.replace(/\s+/g, ' ').trim()
      const target = t.target.split(/\s*[,;/]\s*/)[0]?.replace(/\s+/g, ' ').trim()
      if (!s || !target || NOT_TRANSLATED.test(target) || out.has(s.toLowerCase())) continue
      out.set(s.toLowerCase(), [s, target])
    }
  }
  add(ownTerms(locale))
  // DeepL cannot tell the meanings apart, so only terms with a single translation.
  add((BUILTIN_TERMS[locale] ?? []).filter((t) => !t.target.includes(' / ')))
  if (includeWporg) add(sources.get(wporgId(locale))?.terms ?? [])
  return [...out.values()].sort((a, b) => a[0].localeCompare(b[0]))
}

// ---------- Synchronization with the server ----------

export function glossaryManifest(): { id: string; label: string; updatedAt: string; count: number }[] {
  return [...sources.values()].map((g) => ({ id: g.id, label: g.label, updatedAt: g.updatedAt, count: g.terms.length }))
}

export function rawGlossarySource(id: string): string | null {
  const f = fileFor(id)
  return sources.has(id) && existsSync(f) ? readFileSync(f, 'utf8') : null
}

/** Writes a copy of a glossary from the server (the index is refreshed only by loadGlossary). */
export function writeRawGlossarySource(text: string): void {
  const g = JSON.parse(text) as GlossaryFile
  writeFileSync(fileFor(g.id), text)
}

export function dropRawGlossarySource(id: string): void {
  rmSync(fileFor(id), { force: true })
}

export function localGlossaryDates(): Map<string, string> {
  return new Map([...sources.values()].map((g) => [g.id, g.updatedAt]))
}
