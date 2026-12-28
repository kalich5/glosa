// Own reading/writing of PO files that keeps the order of strings, header comments and obsolete (#~) entries.

export interface RawEntry {
  translator: string[]
  extracted: string[]
  reference: string[]
  flags: string[]
  previous: string[] // "#| ..." lines without the prefix
  msgctxt?: string
  msgid: string
  msgid_plural?: string
  msgstr: string[]
}

export interface PoFile {
  headerComments: string[] // comment lines above the header (including "#")
  headerFlags: string[]
  headers: [string, string][]
  entries: RawEntry[]
  obsolete: string // obsolete entries are kept verbatim
}

const UNESC: Record<string, string> = { n: '\n', t: '\t', r: '\r', '"': '"', '\\': '\\', a: '\x07', b: '\b', f: '\f', v: '\v' }

function unquote(s: string): string {
  const m = s.trim().match(/^"(.*)"$/)
  if (!m) return ''
  return m[1].replace(/\\(.)/g, (_, c: string) => UNESC[c] ?? c)
}

function quote(s: string): string {
  return '"' + s.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\t/g, '\\t').replace(/\r/g, '\\r').replace(/\n/g, '\\n') + '"'
}

/** A string with \n is split into several lines (same as Poedit and GlotPress). */
export function field(keyword: string, value: string): string {
  const parts = value.split(/(?<=\n)/)
  if (parts.length <= 1 || (parts.length === 2 && parts[1] === '')) return `${keyword} ${quote(value)}`
  return [`${keyword} ""`, ...parts.filter((p) => p !== '').map(quote)].join('\n')
}

const emptyEntry = (): RawEntry => ({ translator: [], extracted: [], reference: [], flags: [], previous: [], msgid: '', msgstr: [] })

export function parsePoFile(text: string): PoFile {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/)
  const entries: RawEntry[] = []
  const obsolete: string[] = []
  let cur = emptyEntry()
  let hasMsgid = false
  let hasStr = false
  let inObsolete = false
  let comments: string[] = [] // of the entry being read; they may turn out to belong to an obsolete one
  let last: { key: 'msgctxt' | 'msgid' | 'msgid_plural' | 'msgstr'; idx: number } | null = null

  const flush = () => {
    if (hasMsgid) entries.push(cur)
    cur = emptyEntry()
    comments = []
    hasMsgid = false
    hasStr = false
    last = null
  }

  for (const line of lines) {
    const t = line.trim()
    if (t === '') {
      if (hasMsgid) flush()
      if (inObsolete && obsolete[obsolete.length - 1] !== '') obsolete.push('')
      continue
    }
    if (t.startsWith('#~')) {
      if (hasMsgid) flush()
      inObsolete = true
      obsolete.push(...comments)
      cur = emptyEntry()
      comments = []
      obsolete.push(line)
      continue
    }
    inObsolete = false
    if (t.startsWith('#')) {
      if (hasStr) flush()
      comments.push(line)
      if (t.startsWith('#,')) cur.flags.push(...t.slice(2).split(',').map((f) => f.trim()).filter(Boolean))
      else if (t.startsWith('#.')) cur.extracted.push(t.slice(2).trim())
      else if (t.startsWith('#:')) cur.reference.push(t.slice(2).trim())
      else if (t.startsWith('#|')) cur.previous.push(t.slice(2).trim())
      else cur.translator.push(t.replace(/^# ?/, ''))
      continue
    }
    const m = t.match(/^(msgctxt|msgid_plural|msgid|msgstr)(?:\[(\d+)\])?\s+(".*")$/)
    if (m) {
      const key = m[1] as 'msgctxt' | 'msgid' | 'msgid_plural' | 'msgstr'
      if ((key === 'msgctxt' || key === 'msgid') && hasStr) flush()
      const val = unquote(m[3])
      if (key === 'msgstr') {
        const idx = m[2] ? Number(m[2]) : 0
        cur.msgstr[idx] = val
        hasStr = true
        last = { key, idx }
      } else {
        cur[key] = val
        if (key === 'msgid') hasMsgid = true
        last = { key, idx: 0 }
      }
      continue
    }
    if (t.startsWith('"') && last) {
      const val = unquote(t)
      if (last.key === 'msgstr') cur.msgstr[last.idx] += val
      else cur[last.key] = (cur[last.key] ?? '') + val
    }
  }
  flush()

  // Header = the first entry with an empty msgid and no context.
  let headerComments: string[] = []
  let headerFlags: string[] = []
  let headers: [string, string][] = []
  const hi = entries.findIndex((e) => e.msgid === '' && e.msgctxt === undefined)
  if (hi >= 0) {
    const h = entries.splice(hi, 1)[0]
    headerComments = [...h.translator.map((c) => (c ? `# ${c}` : '#')), ...h.extracted.map((c) => `#. ${c}`)]
    headerFlags = h.flags
    headers = (h.msgstr[0] ?? '')
      .split('\n')
      .filter((l) => l.includes(':'))
      .map((l) => {
        const i = l.indexOf(':')
        return [l.slice(0, i).trim(), l.slice(i + 1).trim()] as [string, string]
      })
  }
  for (const e of entries) for (let i = 0; i < e.msgstr.length; i++) e.msgstr[i] ??= ''
  return { headerComments, headerFlags, headers, entries, obsolete: obsolete.join('\n') }
}

export function serializePoFile(f: PoFile): string {
  const out: string[] = []
  const head: string[] = [...f.headerComments]
  if (f.headerFlags.length) head.push(`#, ${f.headerFlags.join(', ')}`)
  head.push('msgid ""')
  head.push('msgstr ""')
  for (const [k, v] of f.headers) head.push(quote(`${k}: ${v}\n`))
  out.push(head.join('\n'))

  for (const e of f.entries) out.push(entryText(e))
  if (f.obsolete.trim()) out.push(f.obsolete.trim())
  return out.join('\n\n') + '\n'
}

export function entryText(e: RawEntry): string {
  const b: string[] = []
  for (const c of e.translator) b.push(c ? `# ${c}` : '#')
  for (const c of e.extracted) b.push(`#. ${c}`)
  for (const c of e.reference) b.push(`#: ${c}`)
  if (e.flags.length) b.push(`#, ${e.flags.join(', ')}`)
  for (const c of e.previous) b.push(`#| ${c}`)
  if (e.msgctxt !== undefined) b.push(field('msgctxt', e.msgctxt))
  b.push(field('msgid', e.msgid))
  if (e.msgid_plural !== undefined) {
    b.push(field('msgid_plural', e.msgid_plural))
    e.msgstr.forEach((s, i) => b.push(field(`msgstr[${i}]`, s)))
  } else b.push(field('msgstr', e.msgstr[0] ?? ''))
  return b.join('\n')
}
