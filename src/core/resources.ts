import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { ResourceStatus, TmMatch, TmSource } from '@shared/types'
import { glossaryManifest, glossarySources, glossaryTotals } from './glossary'
import { dataDir } from './paths'
import { poToPairs } from './po'
import { __ } from '@shared/i18n'

// GLOSA_WPORG_URL is only for tests.
const WPORG = process.env.GLOSA_WPORG_URL || 'https://translate.wordpress.org'

// ---------- Glossary (see glossary.ts) ----------

export { downloadGlossary, glossaryFor, loadGlossary, parseCsv } from './glossary'

// ---------- Translation memory (TM) ----------

export interface TmUnit {
  c?: string // kontext
  s: string // zdroj
  p?: string // plural of the source
  t: string[] // translation
}

interface TmFile {
  id: string
  label: string
  locale?: string // GlotPress code (cs); older files without a code = cs
  updatedAt: string
  units: TmUnit[]
}

const sources = new Map<string, TmFile>()
type Ref = { unit: TmUnit; origin: string; locale: string }
const exact = new Map<string, Ref[]>()
const tokenIndex = new Map<string, Ref[]>()

function tmDir(): string {
  const d = join(dataDir(), 'tm')
  mkdirSync(d, { recursive: true })
  return d
}

function fileFor(id: string): string {
  return join(tmDir(), id.replace(/[^a-z0-9_.-]+/gi, '_') + '.json')
}

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ')
const tokens = (s: string) =>
  Array.from(new Set(norm(s).match(/[\p{L}\p{N}]{3,}/gu) ?? []))

function rebuildIndex(): void {
  exact.clear()
  tokenIndex.clear()
  for (const src of sources.values()) {
    for (const unit of src.units) {
      const ref: Ref = { unit, origin: src.label, locale: src.locale ?? 'cs' }
      const k = norm(unit.s)
      if (!exact.has(k)) exact.set(k, [])
      exact.get(k)!.push(ref)
      for (const tok of tokens(unit.s)) {
        let list = tokenIndex.get(tok)
        if (!list) tokenIndex.set(tok, (list = []))
        list.push(ref)
      }
    }
  }
}

export function loadTm(): void {
  sources.clear()
  for (const f of readdirSync(tmDir())) {
    if (!f.endsWith('.json')) continue
    try {
      const d: TmFile = JSON.parse(readFileSync(join(tmDir(), f), 'utf8'))
      sources.set(d.id, d)
    } catch {
      /* skip a damaged file */
    }
  }
  rebuildIndex()
}

function storeSource(id: string, label: string, units: TmUnit[], locale: string): void {
  if (locale !== 'cs') {
    id += `-${locale}`
    label += ` (${locale})`
  }
  const d: TmFile = { id, label, locale, updatedAt: new Date().toISOString(), units }
  writeFileSync(fileFor(id), JSON.stringify(d))
  sources.set(id, d)
  rebuildIndex()
}

async function fetchPo(path: string): Promise<string | null> {
  const res = await fetch(`${WPORG}/projects/${path}/export-translations/?format=po`)
  if (res.status === 404) return null
  if (!res.ok) throw new Error(__('Downloading %1$s failed (HTTP %2$s).', path, res.status))
  return res.text()
}

/** Subprojects of the WordPress core on translate.wordpress.org. */
export const CORE_PARTS = ['wp/dev', 'wp/dev/admin', 'wp/dev/admin/network', 'wp/dev/cc']

export async function downloadTm(kind: 'core' | 'plugin' | 'theme', locale: string, slug?: string): Promise<void> {
  const loc = encodeURIComponent(locale)
  if (kind === 'core') {
    const units: TmUnit[] = []
    for (const sub of CORE_PARTS) {
      const text = await fetchPo(`${sub}/${loc}/default`)
      if (text) units.push(...toUnits(text))
    }
    if (!units.length) throw new Error(__('Could not download the WordPress core translations.'))
    storeSource('wp-core', __('WordPress (core)'), units, locale)
    return
  }
  const s = (slug ?? '').trim().toLowerCase()
  if (!/^[a-z0-9-]+$/.test(s)) throw new Error(__('Enter a valid slug (e.g. woocommerce).'))
  let text: string | null = null
  if (kind === 'plugin') {
    text = (await fetchPo(`wp-plugins/${s}/stable/${loc}/default`)) ?? (await fetchPo(`wp-plugins/${s}/dev/${loc}/default`))
  } else {
    text = await fetchPo(`wp-themes/${s}/${loc}/default`)
  }
  if (!text) throw new Error(__('The project “%s” was not found on translate.wordpress.org.', s))
  const units = toUnits(text)
  storeSource(`${kind}-${s}`, `${kind === 'plugin' ? __('Plugin') : __('Theme')}: ${s}`, units, locale)
}

export function toUnits(text: string | Buffer): TmUnit[] {
  return poToPairs(text).map((p) => ({ c: p.ctx, s: p.src, p: p.plural, t: p.tgt }))
}

export function importTmFile(path: string, label: string, locale: string): void {
  const units = toUnits(readFileSync(path))
  storeSource(`file-${label}`, __('File: %s', label), units, locale)
}

export function removeTmSource(id: string): void {
  sources.delete(id)
  rmSync(fileFor(id), { force: true })
  rebuildIndex()
}

export function status(): ResourceStatus {
  const tmSources: TmSource[] = [...sources.values()].map((s) => ({
    id: s.id,
    label: s.label,
    count: s.units.length,
    updatedAt: s.updatedAt
  }))
  const g = glossaryTotals()
  return { glossaryCount: g.count, glossaryUpdatedAt: g.updatedAt, glossarySources: glossarySources(), tmSources }
}

/** Similarity of two strings 0–1 (Levenshtein, limited to a reasonable length). */
export function similarity(a: string, b: string): number {
  if (a === b) return 1
  if (Math.abs(a.length - b.length) / Math.max(a.length, b.length) > 0.5) return 0
  const la = a.length
  const lb = b.length
  if (la > 600 || lb > 600) return 0
  let prev = new Array(lb + 1).fill(0).map((_, i) => i)
  for (let i = 1; i <= la; i++) {
    const cur = [i]
    for (let j = 1; j <= lb; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    }
    prev = cur
  }
  return 1 - prev[lb] / Math.max(la, lb)
}

export function tmFor(msgid: string, msgctxt?: string, limit = 6, locale = 'cs'): TmMatch[] {
  const key = norm(msgid)
  const results: TmMatch[] = []
  const seen = new Set<string>()
  const push = (unit: TmUnit, origin: string, score: number) => {
    const sig = unit.s + '\u0000' + unit.t.join('\u0001')
    if (seen.has(sig)) return
    seen.add(sig)
    results.push({ source: unit.s, target: unit.t, context: unit.c, origin, score })
  }
  for (const r of exact.get(key) ?? []) {
    if (r.locale !== locale) continue
    // A match including context and letter case = 100 %, otherwise 99 %.
    const perfect = r.unit.s === msgid && (r.unit.c ?? '') === (msgctxt ?? '')
    push(r.unit, r.origin, perfect ? 100 : 99)
  }
  // Fuzzy: candidates by shared words.
  const toks = tokens(msgid)
  if (toks.length) {
    const counts = new Map<Ref, number>()
    for (const tok of toks) {
      const list = tokenIndex.get(tok)
      if (!list || list.length > 5000) continue // ignore words that are too common
      for (const r of list) if (r.locale === locale) counts.set(r, (counts.get(r) ?? 0) + 1)
    }
    const cands = [...counts.entries()]
      .filter(([, n]) => n >= Math.max(1, Math.ceil(toks.length * 0.4)))
      .sort((a, b) => b[1] - a[1])
      .slice(0, 300)
    const scored = cands
      .map(([r]) => ({ r, s: similarity(key, norm(r.unit.s)) }))
      .filter((x) => x.s >= 0.6)
      .sort((a, b) => b.s - a.s)
    for (const { r, s } of scored) push(r.unit, r.origin, Math.min(98, Math.round(s * 100)))
  }
  return results.sort((a, b) => b.score - a.score).slice(0, limit)
}

// ---------- Own translations and synchronization with the server ----------

const unitKey = (u: TmUnit) => (u.c ?? '') + '\u0004' + u.s

/**
 * Stores finished translations of a saved file in the source "Custom: project".
 * Existing strings are overwritten by the newer translation, the others stay.
 */
export function contribute(domain: string, locale: string, units: TmUnit[]): number {
  const safe = domain.toLowerCase().replace(/[^a-z0-9_.-]+/g, '-').slice(0, 80) || 'projekt'
  const id = `own-${safe}` + (locale !== 'cs' ? `-${locale}` : '')
  const prev = sources.get(id)
  const merged = new Map((prev?.units ?? []).map((u) => [unitKey(u), u]))
  for (const u of units) if (u.s && u.t.every((t) => t)) merged.set(unitKey(u), u)
  storeSource(`own-${safe}`, __('Custom: %s', domain), [...merged.values()], locale)
  return merged.size
}

/** Stores a source exactly under the given id (an import from the server or an uploaded file). */
export function storeUnits(id: string, label: string, locale: string, units: TmUnit[]): void {
  storeSource(id, label, units, locale)
}

export interface SyncManifest {
  glossaries: { id: string; label: string; updatedAt: string; count: number }[]
  tm: { id: string; label: string; updatedAt: string; count: number }[]
}

export function manifest(): SyncManifest {
  return {
    glossaries: glossaryManifest(),
    tm: [...sources.values()].map((s) => ({ id: s.id, label: s.label, updatedAt: s.updatedAt, count: s.units.length }))
  }
}

export function rawSource(id: string): string | null {
  const f = fileFor(id)
  return sources.has(id) && existsSync(f) ? readFileSync(f, 'utf8') : null
}

/** Writes a copy of data from the server (without rebuilding the index – call loadTm/loadGlossary afterwards). */
export function writeRawSource(text: string): void {
  const d: TmFile = JSON.parse(text)
  writeFileSync(fileFor(d.id), text)
}

export function dropRawSource(id: string): void {
  rmSync(fileFor(id), { force: true })
}

export function localSourceDates(): Map<string, string> {
  return new Map([...sources.values()].map((s) => [s.id, s.updatedAt]))
}
