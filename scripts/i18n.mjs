// Collects UI texts from the source into src/shared/i18n/*.po and compiles the .po files to JSON for the app.
//   node scripts/i18n.mjs          update the catalogs
//   node scripts/i18n.mjs --check  fail when something is out of date, untranslated or has broken placeholders
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import gettext from 'gettext-parser'
import { findLocale, npluralsOf } from '../src/shared/locales.ts'

const root = join(import.meta.dirname, '..')
const dir = join(root, 'src/shared/i18n')
const check = process.argv.includes('--check')
const problems = []

const read = (f) => readFileSync(f, 'utf8').replace(/\r\n/g, '\n')
const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : /\.tsx?$/.test(e.name) ? [join(d, e.name)] : []))
const unquote = (s) => s.replace(/\\n/g, '\n').replace(/\\(.)/g, '$1')
const STR = "'((?:\\\\.|[^'\\\\])*)'"
const CALLS = [
  { re: new RegExp(`(?<![\\w$.])(?:__|N_|rich)\\(\\s*${STR}`, 'g'), pick: (m) => ({ msgid: unquote(m[1]) }) },
  { re: new RegExp(`(?<![\\w$.])_x\\(\\s*${STR}\\s*,\\s*${STR}`, 'g'), pick: (m) => ({ msgid: unquote(m[1]), msgctxt: unquote(m[2]) }) },
  { re: new RegExp(`(?<![\\w$.])_n\\(\\s*${STR}\\s*,\\s*${STR}`, 'g'), pick: (m) => ({ msgid: unquote(m[1]), msgid_plural: unquote(m[2]) }) }
]

const texts = new Map()
for (const file of walk(join(root, 'src'))) {
  const code = read(file)
  if (file.startsWith(dir)) continue
  for (const { re, pick } of CALLS)
    for (const m of code.matchAll(re)) {
      const e = pick(m)
      const key = (e.msgctxt ? e.msgctxt + '\u0004' : '') + e.msgid
      const ref = file.slice(root.length + 1).replaceAll('\\', '/')
      const old = texts.get(key)
      if (old) old.refs.add(ref)
      else texts.set(key, { ...e, refs: new Set([ref]) })
    }
}

const signature = (s) => (s.match(/%%[sd]|%(?:\d+\$)?s|<\/?\d+>/g) ?? []).sort().join(' ')

for (const file of readdirSync(dir).filter((f) => f.endsWith('.po'))) {
  const lang = file.slice(0, -3)
  const locale = findLocale(lang)
  const before = read(join(dir, file))
  const old = gettext.po.parse(before).translations
  const forms = npluralsOf(locale.plural)
  const translations = { '': {} }
  const json = {}
  for (const [key, e] of [...texts].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const ctx = e.msgctxt ?? ''
    const count = e.msgid_plural ? forms : 1
    const msgstr = old[ctx]?.[e.msgid]?.msgstr ?? []
    const full = Array.from({ length: count }, (_, i) => msgstr[i] ?? '')
    translations[ctx] ??= {}
    translations[ctx][e.msgid] = { msgctxt: e.msgctxt, msgid: e.msgid, msgid_plural: e.msgid_plural, msgstr: full, comments: { reference: [...e.refs].sort().join('\n') } }
    if (full.some((s) => !s)) problems.push(`${lang}: untranslated "${e.msgid}"`)
    else {
      json[key] = e.msgid_plural ? full : full[0]
      for (const s of full) if (signature(s) !== signature(e.msgid)) problems.push(`${lang}: placeholders differ in "${e.msgid}" → "${s}"`)
      if (/^\s/.test(e.msgid) !== /^\s/.test(full[0]) || /\s$/.test(e.msgid) !== /\s$/.test(full[0])) problems.push(`${lang}: spaces differ in "${e.msgid}"`)
    }
  }
  const headers = { 'Project-Id-Version': 'Glosa', 'MIME-Version': '1.0', 'Content-Type': 'text/plain; charset=UTF-8', 'Content-Transfer-Encoding': '8bit', Language: locale.wp, 'Plural-Forms': locale.plural, 'X-Domain': 'glosa' }
  const outputs = [
    [file, gettext.po.compile({ charset: 'utf-8', headers, translations }, { foldLength: 0 }).toString('utf8') + '\n'],
    [`${lang}.json`, JSON.stringify(json, null, 1) + '\n']
  ]
  for (const [name, text] of outputs) {
    let now = ''
    try {
      now = read(join(dir, name))
    } catch {
      /* a new language has no JSON yet */
    }
    if (now === text) continue
    if (check) problems.push(`${name} is out of date, run: npm run i18n`)
    else writeFileSync(join(dir, name), text)
  }
}

for (const p of problems) console.error(p)
console.log(`${texts.size} texts, ${problems.length} problems`)
if (check && problems.length) process.exit(1)
