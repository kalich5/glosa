// Helpers for translate.wordpress.org that do not depend on Electron (because of tests).
import type { PoDocument, WporgFeedbackForm, WporgPart, WporgProjectRow, WporgSuggestion, WporgVariant } from '../shared/types'
import { __ } from '@shared/i18n'

export interface WporgProject {
  /** Project path in GlotPress, e.g. wp-plugins/akismet/stable */
  path: string
  /** Language code on translate.wordpress.org, e.g. cs */
  locale: string
}

/**
 * Project from what the user entered: a slug, or a link copied from translate.wordpress.org
 * (https://translate.wordpress.org/projects/wp-plugins/akismet/stable/cs/default/).
 */
export function parseProject(input: string, kind: 'plugin' | 'theme', track: 'stable' | 'dev', locale: string): WporgProject {
  const t = input.trim()
  const m = t.match(/projects\/(.+?)\/?(?:$|[?#])/)
  if (m) {
    const parts = m[1].split('/').filter(Boolean)
    // …/{project}/{language}/{set}: the language follows the project path, the set is usually "default".
    const di = parts.lastIndexOf('default')
    if (di >= 2) return { path: parts.slice(0, di - 1).join('/'), locale: parts[di - 1] }
    if (parts.length >= 1) return { path: parts.join('/'), locale }
  }
  const slug = t
    .toLowerCase()
    .replace(/^https?:\/\/wordpress\.org\/(plugins|themes)\//, '')
    .replace(/\/.*$/, '')
  if (!/^[a-z0-9][a-z0-9-]*$/.test(slug)) throw new Error(__('Enter a slug (e.g. contact-form-7) or a link from translate.wordpress.org.'))
  return { path: kind === 'theme' ? `wp-themes/${slug}` : `wp-plugins/${slug}/${track}`, locale }
}

const ATTR = (tag: string, name: string): string | undefined => {
  const m = tag.match(new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'))
  return m ? decode(m[2] ?? m[3] ?? m[4] ?? '') : undefined
}

export function decode(s: string): string {
  return s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&hellip;/g, '…')
    .replace(/&ndash;/g, '–')
    .replace(/&mdash;/g, '—')
    .replace(/&rsquo;/g, '’')
    .replace(/&amp;/g, '&')
}

export interface ImportForm {
  action: string
  fileField: string
  fields: [string, string][]
  /** Statuses the form allows (GlotPress shows "current" only to those who may approve). */
  statuses: string[]
}

/** Finds the import form (the one with a file field) and its default values. */
export function parseImportForm(html: string, pageUrl: string): ImportForm | null {
  const forms = html.match(/<form\b[\s\S]*?<\/form>/gi) ?? []
  for (const f of forms) {
    const file = f.match(/<input\b[^>]*type\s*=\s*["']?file[^>]*>/i)
    if (!file) continue
    const open = f.match(/<form\b[^>]*>/i)![0]
    const action = new URL(ATTR(open, 'action') || pageUrl, pageUrl).toString()
    const fields: [string, string][] = []
    const statuses: string[] = []
    for (const inp of f.match(/<input\b[^>]*>/gi) ?? []) {
      const type = (ATTR(inp, 'type') ?? 'text').toLowerCase()
      const name = ATTR(inp, 'name')
      if (!name || type === 'file' || type === 'submit' || type === 'button' || type === 'image') continue
      if ((type === 'checkbox' || type === 'radio') && !/\schecked\b/i.test(inp)) continue
      if (name === 'status') statuses.push(ATTR(inp, 'value') ?? '')
      fields.push([name, ATTR(inp, 'value') ?? (type === 'checkbox' ? 'on' : '')])
    }
    for (const sel of f.match(/<select\b[\s\S]*?<\/select>/gi) ?? []) {
      const name = ATTR(sel.match(/<select\b[^>]*>/i)![0], 'name')
      if (!name) continue
      const opts = sel.match(/<option\b[^>]*>/gi) ?? []
      const values = opts.map((o) => ATTR(o, 'value') ?? '')
      if (name === 'status') statuses.push(...values)
      let v = ATTR(opts.find((o) => /\sselected\b/i.test(o)) ?? opts[0] ?? '', 'value') ?? ''
      // The file format is set by us.
      if (/format/i.test(name) && values.includes('po')) v = 'po'
      fields.push([name, v])
    }
    return { action, fileField: ATTR(file[0], 'name') ?? 'import-file', fields, statuses }
  }
  return null
}

/** Text of the GlotPress message after an import (a green note or an error). */
export function parseNotice(html: string): { ok: boolean; text: string } | null {
  const strip = (s: string) =>
    decode(s.replace(/<[^>]+>/g, ' '))
      .replace(/\s+/g, ' ')
      .trim()
  // Permanent help (id="help-notice" etc.) is skipped; GlotPress messages have class="error"/"notice".
  const divs = [...html.matchAll(/<div\b([^>]*)>([\s\S]*?)<\/div>/gi)].filter(
    (m) => /class=["'][^"']*\b(error|notice)\b/i.test(m[1]) && !/id=["'][^"']*help/i.test(m[1]) && strip(m[2])
  )
  const err = divs.find((m) => /\berror\b|gp-error/i.test(m[1]))
  if (err) return { ok: false, text: strip(err[2]) }
  const ok = divs[0]
  if (ok) return { ok: true, text: strip(ok[2]) }
  return null
}

/** Multipart request body (form + file). */
export function multipart(fields: [string, string][], fileField: string, fileName: string, content: string): { body: Buffer; type: string } {
  const b = '----GlosaBoundary' + Math.random().toString(36).slice(2)
  const parts: Buffer[] = []
  for (const [n, v] of fields) parts.push(Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="${n}"\r\n\r\n${v}\r\n`))
  parts.push(Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="${fileField}"; filename="${fileName}"\r\nContent-Type: text/x-gettext-translation\r\n\r\n`))
  parts.push(Buffer.from(content, 'utf8'))
  parts.push(Buffer.from(`\r\n--${b}--\r\n`))
  return { body: Buffer.concat(parts), type: `multipart/form-data; boundary=${b}` }
}

/** Only finished strings: they do not need a review and have all forms filled in. */
export function finishedOnly(doc: PoDocument): PoDocument {
  return { ...doc, entries: doc.entries.filter((e) => e.msgid && !e.fuzzy && e.msgstr.length && e.msgstr.every((t) => t)) }
}

/** User name from the wordpress_logged_in cookie (value "name|expiration|token|signature"). */
export function userFromCookie(value: string): string | undefined {
  try {
    const v = decodeURIComponent(value)
    const u = v.split('|')[0]
    return u || undefined
  } catch {
    return undefined
  }
}

const plain = (s: string) => decode(s.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim()
const num = (s: string | undefined) => Number((s ?? '').replace(/[^\d]/g, '')) || 0
const hasClass = (tag: string, c: string) => (ATTR(tag, 'class') ?? '').split(/\s+/).includes(c)

/** List of projects of a language (/locale/cs/default/wp-plugins/?filter=…): cards, 24 per page. null = unknown page. */
export function parseListing(html: string): { rows: WporgProjectRow[]; more: boolean } | null {
  if (!/id="projects"/.test(html)) return null
  const rows: WporgProjectRow[] = []
  for (const card of html.split(/<div class="project project-/).slice(1)) {
    const link = card.match(/class="project-name"[\s\S]*?<a href="[^"]*\/(wp-(?:plugins|themes)\/[^"/]+)\/"[^>]*>([\s\S]*?)<\/a>/)
    if (!link) continue
    const val = (name: string) => card.match(new RegExp(`project-status-${name}">[\\s\\S]*?project-status-value">([^<]*)<`))?.[1]
    rows.push({ path: link[1], name: plain(link[2]), waiting: num(val('waiting')), untranslated: num(val('remaining')), percent: num(val('progress')) })
  }
  const page = num(html.match(/<span class="current">(\d+)<\/span>/)?.[1]) || 1
  return { rows, more: [...html.matchAll(/[?&;]page=(\d+)/g)].some((m) => +m[1] > page) }
}

/** Most popular plugins/themes (/locale/cs/default/stats/plugins/) sorted by the number of installations. */
export function parseStats(html: string): WporgProjectRow[] | null {
  const table = html.match(/<table id="stats-table"[\s\S]*?<\/table>/)?.[0]
  if (!table) return null
  const rows: WporgProjectRow[] = []
  for (const tr of table.split('<tr>').slice(1)) {
    const link = tr.match(/<a href="\/projects\/(wp-(?:plugins|themes)\/[^"/]+)\/"[^>]*>([\s\S]*?)<\/a>/)
    if (!link) continue
    const val = (title: string) => tr.match(new RegExp(`data-column-title="${title}" data-sort-value="([\\d.]+)"`))?.[1]
    rows.push({
      path: link[1],
      name: plain(link[2]),
      waiting: Number(val('Waiting') ?? 0),
      untranslated: Number(val('Untranslated') ?? 0),
      percent: Math.min(100, Math.floor(Number(val('Translated Percent') ?? 0)))
    })
  }
  return rows
}

/** Parts of a project (stable, dev, readme…) with string counts. */
export function parseParts(html: string): WporgPart[] | null {
  const table = html.match(/<table class="[^"]*locale-sub-projects[^"]*"[\s\S]*?<\/table>/)?.[0]
  if (!table) return null
  const parts: WporgPart[] = []
  for (const tr of table.split(/<tr\b/).slice(1)) {
    const link = tr.match(/class="set-name"[\s\S]*?<a href="\/projects\/([^"]+?)\/[^"/]+\/default\/"[^>]*>([\s\S]*?)<\/a>/)
    if (!link) continue
    const val = (c: string) => num(plain(tr.match(new RegExp(`class="stats ${c}">([\\s\\S]*?)</td>`))?.[1] ?? ''))
    parts.push({ path: link[1], name: plain(link[2]), untranslated: val('untranslated'), fuzzy: val('fuzzy'), waiting: val('waiting') })
  }
  return parts
}

/** Waiting suggestions from a translation page. GlotPress puts the codes for approving and rejecting there only for those with permission. */
export function parseSuggestions(html: string): WporgSuggestion[] | null {
  if (!html.includes('$gp_editor_options')) return null
  const out: WporgSuggestion[] = []
  for (const row of html.split(/(?=<tr\b[^>]*\bid="editor-)/).slice(1)) {
    const open = row.match(/^<tr\b[^>]*>/)![0]
    const id = open.match(/\bid="editor-(\d+)-(\d+)"/)
    if (!id) continue
    const src = [...row.matchAll(/<span\b[^>]*class="original-raw"[^>]*>([\s\S]*?)<\/span>/g)].map((m) => decode(m[1]))
    const msgstr = [...row.matchAll(/<textarea\b([^>]*)>([\s\S]*?)<\/textarea>/g)].filter((m) => m[1].includes(`name="translation[${id[1]}][]"`)).map((m) => decode(m[2]))
    if (!src.length || !msgstr.length) throw new Error(__('The WordPress.org suggestions page looks different from what Glosa knows.'))
    const buttons = row.match(/<button\b[^>]*>/g) ?? []
    const nonce = (c: string) => ATTR(buttons.find((b) => hasClass(b, c)) ?? '', 'data-nonce')
    const context = row.match(/<span class="context[^"]*"[^>]*>([\s\S]*?)<\/span>/)?.[1]
    const comment = row.match(/class="source-details__comment"[\s\S]*?<p>([\s\S]*?)<\/p>/)?.[1]
    const author = row.match(/Translated by:<\/dt>\s*<dd>([\s\S]*?)<\/dd>/)?.[1]
    out.push({
      id: id[2],
      originalId: id[1],
      msgctxt: context ? decode(context) : undefined,
      msgid: src[0],
      msgid_plural: src[1],
      msgstr,
      comment: comment ? plain(comment) : undefined,
      author: author ? plain(author) : undefined,
      warning: !hasClass(open, 'no-warnings'),
      approve: nonce('approve'),
      reject: nonce('reject')
    })
  }
  return out
}

/** Settings of the rejection form. Without a sign-in the page has them too, but with an empty code. */
export function parseFeedbackForm(html: string): WporgFeedbackForm | undefined {
  const json = html.match(/\$gp_comment_feedback_settings\s*=\s*(\{[\s\S]*?\});/)?.[1]
  if (!json) return undefined
  try {
    const s = JSON.parse(json) as { url?: string; nonce?: string; locale_slug?: string; comment_reasons?: Record<string, { name: string; explanation: string }> }
    if (!s.url || !s.nonce || !s.locale_slug || !s.comment_reasons) return undefined
    return { url: s.url, nonce: s.nonce, locale: s.locale_slug, reasons: Object.entries(s.comment_reasons).map(([id, r]) => ({ id, name: r.name, explanation: r.explanation })) }
  } catch {
    return undefined
  }
}

/** Consistency tool (/consistency/?search=…): translation variants from the most frequent one. Without results there is no table. */
export function parseConsistency(html: string): WporgVariant[] | null {
  const table = html.match(/<table class="[^"]*consistency-table[^"]*"[\s\S]*?<\/table>/)?.[0]
  if (!table) return /consistency-form/.test(html) ? [] : null
  const map = new Map<string, WporgVariant>()
  for (const tr of table.split(/<tr\b/).slice(1)) {
    const text = [...tr.matchAll(/<div class="string">([\s\S]*?)<\/div>/g)][1]?.[1]
    const project = tr.match(/Project:\s*<a [^>]*>([\s\S]*?)<\/a>/)?.[1]
    if (text === undefined || project === undefined) continue
    const key = decode(text.replace(/<[^>]+>/g, ''))
    const v = map.get(key) ?? { text: key, count: 0, core: false, examples: [] }
    v.count++
    const name = plain(project)
    if (/^WordPress\b/.test(name)) v.core = true
    const url = tr.match(/<a href="(\/projects\/[^"]+)">Source<\/a>/)?.[1]
    if (url && v.examples.length < 3) v.examples.push({ project: name, url: decode(url) })
    map.set(key, v)
  }
  return [...map.values()].sort((a, b) => b.count - a.count)
}
