// Pomocné funkce pro translate.wordpress.org bez závislosti na Electronu (kvůli testům).
import type { PoDocument } from '../shared/types'

export interface WporgProject {
  /** Cesta projektu v GlotPressu, např. wp-plugins/akismet/stable */
  path: string
  /** Kód jazyka na translate.wordpress.org, např. cs */
  locale: string
}

/**
 * Projekt z toho, co uživatel zadal: slug, nebo odkaz zkopírovaný z translate.wordpress.org
 * (https://translate.wordpress.org/projects/wp-plugins/akismet/stable/cs/default/).
 */
export function parseProject(input: string, kind: 'plugin' | 'theme', track: 'stable' | 'dev', locale: string): WporgProject {
  const t = input.trim()
  const m = t.match(/projects\/(.+?)\/?(?:$|[?#])/)
  if (m) {
    const parts = m[1].split('/').filter(Boolean)
    // …/{projekt}/{jazyk}/{sada}: jazyk je za cestou projektu, sada bývá "default".
    const di = parts.lastIndexOf('default')
    if (di >= 2) return { path: parts.slice(0, di - 1).join('/'), locale: parts[di - 1] }
    if (parts.length >= 1) return { path: parts.join('/'), locale }
  }
  const slug = t
    .toLowerCase()
    .replace(/^https?:\/\/wordpress\.org\/(plugins|themes)\//, '')
    .replace(/\/.*$/, '')
  if (!/^[a-z0-9][a-z0-9-]*$/.test(slug)) throw new Error('Zadejte slug (např. contact-form-7) nebo odkaz z translate.wordpress.org.')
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
    .replace(/&amp;/g, '&')
}

export interface ImportForm {
  action: string
  fileField: string
  fields: [string, string][]
  /** Stavy, které formulář dovolí (GlotPress ukáže „current“ jen tomu, kdo smí schvalovat). */
  statuses: string[]
}

/** Najde formulář pro import (ten se souborovým polem) a jeho výchozí hodnoty. */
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
      // Formát souboru určíme sami.
      if (/format/i.test(name) && values.includes('po')) v = 'po'
      fields.push([name, v])
    }
    return { action, fileField: ATTR(file[0], 'name') ?? 'import-file', fields, statuses }
  }
  return null
}

/** Text hlášky GlotPressu po importu (zelená poznámka nebo chyba). */
export function parseNotice(html: string): { ok: boolean; text: string } | null {
  const strip = (s: string) =>
    decode(s.replace(/<[^>]+>/g, ' '))
      .replace(/\s+/g, ' ')
      .trim()
  // Stálé nápovědy (id="help-notice" apod.) přeskočíme; hlášky GlotPressu jsou class="error"/"notice".
  const divs = [...html.matchAll(/<div\b([^>]*)>([\s\S]*?)<\/div>/gi)].filter(
    (m) => /class=["'][^"']*\b(error|notice)\b/i.test(m[1]) && !/id=["'][^"']*help/i.test(m[1]) && strip(m[2])
  )
  const err = divs.find((m) => /\berror\b|gp-error/i.test(m[1]))
  if (err) return { ok: false, text: strip(err[2]) }
  const ok = divs[0]
  if (ok) return { ok: true, text: strip(ok[2]) }
  return null
}

/** Multipart tělo požadavku (formulář + soubor). */
export function multipart(fields: [string, string][], fileField: string, fileName: string, content: string): { body: Buffer; type: string } {
  const b = '----GlosaBoundary' + Math.random().toString(36).slice(2)
  const parts: Buffer[] = []
  for (const [n, v] of fields) parts.push(Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="${n}"\r\n\r\n${v}\r\n`))
  parts.push(Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="${fileField}"; filename="${fileName}"\r\nContent-Type: text/x-gettext-translation\r\n\r\n`))
  parts.push(Buffer.from(content, 'utf8'))
  parts.push(Buffer.from(`\r\n--${b}--\r\n`))
  return { body: Buffer.concat(parts), type: `multipart/form-data; boundary=${b}` }
}

/** Jen hotové řetězce: nejsou ke kontrole a mají vyplněné všechny tvary. */
export function finishedOnly(doc: PoDocument): PoDocument {
  return { ...doc, entries: doc.entries.filter((e) => e.msgid && !e.fuzzy && e.msgstr.length && e.msgstr.every((t) => t)) }
}

/** Uživatelské jméno z cookie wordpress_logged_in (hodnota „jméno|platnost|token|podpis“). */
export function userFromCookie(value: string): string | undefined {
  try {
    const v = decodeURIComponent(value)
    const u = v.split('|')[0]
    return u || undefined
  } catch {
    return undefined
  }
}
