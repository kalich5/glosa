import { readFile, writeFile } from 'node:fs/promises'
import { basename } from 'node:path'
import { po, mo } from 'gettext-parser'
import type { PoDocument, PoEntry } from '@shared/types'
import { toMo } from './export'
import { type PoFile, type RawEntry, parsePoFile, serializePoFile } from './pofile'

/** Parts of the file that the UI does not edit (header comments, obsolete entries). */
const originals = new Map<string, PoFile>()

export function parseNplurals(headers: Record<string, string>, fallback = 3): number {
  const m = headers['Plural-Forms']?.match(/nplurals\s*=\s*(\d+)/)
  return m ? Number(m[1]) : fallback
}

/** Loads a compiled .mo file (without comments and references – .mo does not contain them). */
export async function loadMo(path: string, defaultNplurals: number): Promise<PoDocument> {
  const data = mo.parse(await readFile(path), 'utf-8')
  const headers = { ...data.headers }
  const nplurals = parseNplurals(headers, defaultNplurals)
  const entries: PoEntry[] = []
  for (const ctx of Object.keys(data.translations)) {
    for (const key of Object.keys(data.translations[ctx])) {
      if (!key) continue
      const t = data.translations[ctx][key]
      const n = t.msgid_plural ? nplurals : 1
      const msgstr = (t.msgstr ?? []).slice(0, n)
      while (msgstr.length < n) msgstr.push('')
      entries.push({ id: entries.length, msgctxt: t.msgctxt || undefined, msgid: t.msgid, msgid_plural: t.msgid_plural || undefined, msgstr, fuzzy: false, flags: [] })
    }
  }
  return { path, fileName: basename(path), isTemplate: false, headers, nplurals, entries }
}

export async function loadAny(path: string, defaultNplurals: number): Promise<PoDocument> {
  return /\.mo$/i.test(path) ? loadMo(path, defaultNplurals) : loadPo(path, defaultNplurals)
}

export async function loadPo(path: string, defaultNplurals: number): Promise<PoDocument> {
  return poFromText(new TextDecoder('utf-8').decode(await readFile(path)), path, basename(path), defaultNplurals)
}

/** Document from the text of a .po file (path = null for files downloaded from the internet). */
export function poFromText(text: string, path: string | null, fileName: string, defaultNplurals: number): PoDocument {
  const file = parsePoFile(text)
  if (path) originals.set(path, file)
  const headers = Object.fromEntries(file.headers)
  const nplurals = parseNplurals(headers, defaultNplurals)
  const entries: PoEntry[] = file.entries.map((r, id) => {
    const n = r.msgid_plural !== undefined ? nplurals : 1
    const msgstr = r.msgstr.slice(0, n)
    while (msgstr.length < n) msgstr.push('')
    return {
      id,
      msgctxt: r.msgctxt,
      msgid: r.msgid,
      msgid_plural: r.msgid_plural,
      msgstr,
      fuzzy: r.flags.includes('fuzzy'),
      flags: r.flags.filter((f) => f !== 'fuzzy'),
      translatorComment: r.translator.join('\n') || undefined,
      extractedComment: r.extracted.join('\n') || undefined,
      reference: r.reference.join(' ') || undefined,
      previous: r.previous.join('\n') || undefined
    }
  })
  return {
    path,
    fileName,
    isTemplate: fileName.toLowerCase().endsWith('.pot'),
    headers,
    nplurals,
    entries
  }
}

function toRaw(e: PoEntry, orig?: RawEntry): RawEntry {
  return {
    translator: e.translatorComment ? e.translatorComment.split('\n') : [],
    extracted: orig?.extracted ?? (e.extractedComment ? e.extractedComment.split('\n') : []),
    reference: orig?.reference ?? (e.reference ? e.reference.split(' ') : []),
    flags: [...(e.fuzzy ? ['fuzzy'] : []), ...e.flags],
    // The previous source (#|) makes sense only for fuzzy entries.
    previous: e.fuzzy ? (orig?.previous ?? e.previous?.split('\n') ?? []) : [],
    msgctxt: e.msgctxt,
    msgid: e.msgid,
    msgid_plural: e.msgid_plural,
    msgstr: e.msgstr
  }
}

export function stampHeaders(doc: PoDocument): Record<string, string> {
  const headers = { ...doc.headers }
  headers['PO-Revision-Date'] = poDate(new Date())
  headers['X-Generator'] = 'Glosa'
  headers['Content-Type'] ||= 'text/plain; charset=UTF-8'
  headers['Content-Transfer-Encoding'] ||= '8bit'
  headers['MIME-Version'] ||= '1.0'
  return headers
}

/** Text of the .po file – keeps the header comments and obsolete entries of the original file. */
export function poText(doc: PoDocument, headers: Record<string, string>): string {
  const orig = doc.path ? originals.get(doc.path) : undefined
  const file: PoFile = {
    headerComments: orig?.headerComments ?? [],
    // A .pot template has "#, fuzzy" in the header – it is removed from a finished translation.
    headerFlags: (orig?.headerFlags ?? []).filter((f) => !(doc.isTemplate && f === 'fuzzy')),
    headers: Object.entries(headers),
    entries: doc.entries.map((e) => {
      // After an update from a template (or a change on the disk) the entries do not match the file any more.
      const o = doc.merged ? undefined : orig?.entries[e.id]
      return toRaw(e, o?.msgid === e.msgid && o.msgctxt === e.msgctxt ? o : undefined)
    }),
    obsolete: [orig?.obsolete, doc.merged?.obsolete].filter(Boolean).join('\n\n')
  }
  return serializePoFile(file)
}

export async function savePo(doc: PoDocument, targetPath: string, compileMo: boolean): Promise<void> {
  const headers = stampHeaders(doc)
  const text = poText(doc, headers)
  await writeFile(targetPath, text, 'utf8')
  originals.set(targetPath, parsePoFile(text))
  if (compileMo) await writeFile(targetPath.replace(/\.po$/i, '.mo'), toMo({ ...doc, headers }))
}

function poDate(d: Date): string {
  const pad = (n: number) => String(Math.abs(n)).padStart(2, '0')
  const off = -d.getTimezoneOffset()
  const sign = off >= 0 ? '+' : '-'
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}${sign}${pad(Math.floor(Math.abs(off) / 60))}${pad(Math.abs(off) % 60)}`
}

/** Loads any .po file as a list of source→translation pairs (for the translation memory). */
export function poToPairs(buf: Buffer | string): { ctx?: string; src: string; plural?: string; tgt: string[] }[] {
  const data = po.parse(buf, { defaultCharset: 'utf-8' })
  const out: { ctx?: string; src: string; plural?: string; tgt: string[] }[] = []
  for (const ctx of Object.keys(data.translations)) {
    for (const key of Object.keys(data.translations[ctx])) {
      if (!key) continue
      const t = data.translations[ctx][key]
      if ((t.comments?.flag ?? '').includes('fuzzy')) continue
      if (!t.msgstr?.some((s) => s)) continue
      out.push({ ctx: ctx || undefined, src: t.msgid, plural: t.msgid_plural || undefined, tgt: t.msgstr })
    }
  }
  return out
}
