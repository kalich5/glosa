// Exports to formats of various systems: MO, JSON (Jed – WordPress JavaScript), PHP (WordPress 6.5+), CSV.
import { mo } from 'gettext-parser'
import type { GetTextTranslations } from 'gettext-parser'
import type { PoDocument, PoEntry } from '@shared/types'

/** Compiled formats contain only finished translations (not fuzzy, not empty). */
const done = (e: PoEntry) => !e.fuzzy && e.msgstr.every((s) => s !== '')

export function toMo(doc: PoDocument): Buffer {
  const translations: GetTextTranslations['translations'] = { '': { '': { msgid: '', msgstr: [''] } } }
  for (const e of doc.entries.filter(done)) {
    const ctx = e.msgctxt ?? ''
    translations[ctx] ??= {}
    translations[ctx][e.msgid] = { msgctxt: e.msgctxt, msgid: e.msgid, msgid_plural: e.msgid_plural, msgstr: e.msgstr }
  }
  return mo.compile({ charset: 'utf-8', headers: doc.headers, translations })
}

const key = (e: PoEntry) => (e.msgctxt ? `${e.msgctxt}\u0004${e.msgid}` : e.msgid)

/** The Jed 1.x format that WordPress uses for JavaScript translations (wp_set_script_translations). */
export function toJed(doc: PoDocument, domain = 'messages'): string {
  const messages: Record<string, unknown> = {
    '': { domain, lang: doc.headers['Language'] ?? '', 'plural-forms': doc.headers['Plural-Forms'] ?? '' }
  }
  for (const e of doc.entries.filter(done)) messages[key(e)] = e.msgstr
  return JSON.stringify(
    {
      'translation-revision-date': doc.headers['PO-Revision-Date'] ?? '',
      generator: 'Glosa',
      domain,
      locale_data: { [domain]: messages }
    },
    null,
    0
  )
}

function phpStr(s: string): string {
  return (
    '"' +
    s.replace(/[\\"$\n\r\t\0\u0004]/g, (c) => ({ '\\': '\\\\', '"': '\\"', $: '\\$', '\n': '\\n', '\r': '\\r', '\t': '\\t', '\0': '\\0', '\u0004': '\\x04' })[c]!) +
    '"'
  )
}

/** The .l10n.php file – a faster translation format used by WordPress since version 6.5. */
export function toPhp(doc: PoDocument, domain?: string): string {
  const h = doc.headers
  const meta: [string, string][] = [
    ['project-id-version', h['Project-Id-Version'] ?? ''],
    ['po-revision-date', h['PO-Revision-Date'] ?? ''],
    ['language', h['Language'] ?? ''],
    ['plural-forms', h['Plural-Forms'] ?? ''],
    ['x-generator', 'Glosa'],
    ...(domain ? ([['domain', domain]] as [string, string][]) : [])
  ]
  const lines = ['<?php', 'return [']
  for (const [k, v] of meta) if (v) lines.push(`  ${phpStr(k)} => ${phpStr(v)},`)
  lines.push(`  "messages" => [`)
  for (const e of doc.entries.filter(done)) lines.push(`    ${phpStr(key(e))} => ${phpStr(e.msgstr.join('\0'))},`)
  lines.push('  ],', '];', '')
  return lines.join('\n')
}

function csvCell(s: string): string {
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

/** Table for Excel/Google Sheets (UTF-8 with BOM so that Excel shows accented letters correctly). */
export function toCsv(doc: PoDocument): string {
  const forms = Math.max(1, ...doc.entries.map((e) => e.msgstr.length))
  const head = ['context', 'source', 'source_plural', ...Array.from({ length: forms }, (_, i) => (forms > 1 ? `translation_${i}` : 'translation')), 'status', 'comment']
  const rows = doc.entries.map((e) => {
    const st = !e.msgstr.some((s) => s) ? 'untranslated' : e.fuzzy ? 'fuzzy' : 'translated'
    const tr = Array.from({ length: forms }, (_, i) => e.msgstr[i] ?? '')
    return [e.msgctxt ?? '', e.msgid, e.msgid_plural ?? '', ...tr, st, e.extractedComment ?? '']
  })
  return '﻿' + [head, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n'
}

/** Text domain from the header or from the file name (e.g. "akismet-cs_CZ.po" → "akismet"). */
export { guessDomain } from '@shared/locales'
