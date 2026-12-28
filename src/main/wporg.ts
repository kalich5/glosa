// translate.wordpress.org: přihlášení, otevření překladu projektu a odeslání návrhů.
import { BrowserWindow, session } from 'electron'
import type { PoDocument, PoEntry, WporgHistoryItem, WporgList, WporgPart, WporgProjectRow, WporgResult, WporgStatus, WporgSuggestion, WporgVariant } from '../shared/types'
import { findLocale } from '../shared/locales'
import { poFromText, poText, stampHeaders } from '../core/po'
import { parsePoFile, serializePoFile } from '../core/pofile'
import { CORE_PARTS } from '../core/resources'
import { remember } from './wporgHistory'
import { finishedOnly, multipart, parseConsistency, parseImportForm, parseListing, parseNotice, parseParts, parseProject, parseStats, parseSuggestions, userFromCookie } from './wporgForm'
import { __ } from '@shared/i18n'

// GLOSA_WPORG_URL jen pro testy.
const BASE = () => process.env.GLOSA_WPORG_URL || 'https://translate.wordpress.org'
const LOGIN = 'https://login.wordpress.org/?redirect_to=https%3A%2F%2Ftranslate.wordpress.org%2F'
export const WPORG_HEADER = 'X-Glosa-Wporg'
const ses = () => session.fromPartition('persist:wporg')

export async function wporgStatus(): Promise<WporgStatus> {
  const cookies = await ses().cookies.get({ url: BASE() })
  const c = cookies.find((x) => x.name.startsWith('wordpress_logged_in'))
  return c ? { loggedIn: true, user: userFromCookie(c.value) } : { loggedIn: false }
}

/** Okno s přihlášením na WordPress.org; heslo zadáváte přímo na jejich stránce, Glosa ho nevidí. */
export function wporgLogin(parent: BrowserWindow | null): Promise<WporgStatus> {
  return new Promise((resolve) => {
    const w = new BrowserWindow({
      parent: parent ?? undefined,
      modal: !!parent,
      width: 520,
      height: 720,
      title: __('Sign in to WordPress.org'),
      autoHideMenuBar: true,
      webPreferences: { partition: 'persist:wporg', contextIsolation: true, sandbox: true }
    })
    const check = async () => {
      const st = await wporgStatus()
      if (st.loggedIn && /translate\.wordpress\.org/.test(w.webContents.getURL())) w.close()
    }
    w.webContents.on('did-navigate', check)
    w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    w.on('closed', () => wporgStatus().then(resolve))
    w.loadURL(LOGIN)
  })
}

export async function wporgLogout(): Promise<WporgStatus> {
  await ses().clearStorageData()
  return { loggedIn: false }
}

const get = (url: string) => ses().fetch(url, { credentials: 'include', redirect: 'follow' })

/** Aktuální překlad projektu jako text .po (i s nepřeloženými řetězci). */
async function exportPo(path: string, locale: string): Promise<string> {
  const r = await get(`${BASE()}/projects/${path}/${locale}/default/export-translations/?format=po`)
  if (r.status === 404) throw new Error(__('The project “%1$s” in the language “%2$s” is not on translate.wordpress.org.', path, locale))
  if (!r.ok) throw new Error(__('translate.wordpress.org returned error %s.', r.status))
  const text = await r.text()
  if (!/msgid\s+"/.test(text)) throw new Error(__('The response is not a .po file (the project may have no strings).'))
  return text
}

const key = (e: { msgctxt?: string; msgid: string }) => (e.msgctxt ?? '') + '\u0004' + e.msgid

/** Jádro WordPressu: podprojekty spojené do jednoho souboru, každý řetězec jen jednou. */
async function coreText(locale: string): Promise<string> {
  const [first, ...rest] = (await Promise.all(CORE_PARTS.map((p) => exportPo(p, locale)))).map(parsePoFile)
  const seen = new Set(first.entries.map(key))
  for (const f of rest)
    for (const e of f.entries)
      if (!seen.has(key(e))) {
        seen.add(key(e))
        first.entries.push(e)
      }
  return serializePoFile(first)
}

export async function wporgOpen(input: string, kind: 'plugin' | 'theme' | 'core', track: 'stable' | 'dev', locale: string): Promise<PoDocument> {
  const p = kind === 'core' ? { path: CORE_PARTS.join(','), locale } : parseProject(input, kind, track, locale)
  const text = kind === 'core' ? await coreText(locale) : await exportPo(p.path, p.locale)
  const wp = findLocale(p.locale)?.wp ?? p.locale
  const name = `${kind === 'core' ? 'wordpress' : (p.path.split('/')[1] ?? p.path)}-${wp}.po`
  const doc = poFromText(text, null, name, findLocale(p.locale) ? 3 : 2)
  doc.headers[WPORG_HEADER] = `${p.path}|${p.locale}`
  doc.headers['Language'] ||= wp
  return doc
}

export function projectOf(doc: PoDocument): { path: string; locale: string } | null {
  const v = doc.headers[WPORG_HEADER]
  if (!v) return null
  const [path, locale] = v.split('|')
  return path && locale ? { path, locale } : null
}

async function importForm(path: string, locale: string) {
  const pageUrl = `${BASE()}/projects/${path}/${locale}/default/import-translations/`
  const page = await get(pageUrl)
  if (page.status === 404) throw new Error(__('The project “%1$s” in the language “%2$s” is not on translate.wordpress.org.', path, locale))
  const html = await page.text()
  if (page.url && !page.url.includes('/import-translations')) throw new Error(__('WordPress.org did not allow the import – your sign-in has probably expired. Sign in again.'))
  const form = parseImportForm(html, page.url || pageUrl)
  if (!form) throw new Error(__('There is no form on the import page. You may not have access to the project, or the WordPress.org page has changed.'))
  return { form, pageUrl }
}

/** Smí přihlášený uživatel u projektu ukládat rovnou schválené překlady (editor překladu)? */
export async function wporgCanApprove(project: { path: string; locale: string }): Promise<boolean> {
  if (!(await wporgStatus()).loggedIn) return false
  const first = project.path.split(',')[0].trim()
  if (!first) return false
  try {
    return (await importForm(first, project.locale)).form.statuses.includes('current')
  } catch {
    return false
  }
}

/**
 * Nahraje hotové řetězce (import-translations): jako návrhy, nebo s approve rovnou schválené,
 * pokud to WordPress.org přihlášenému dovolí. Víc projektů (jádro: „wp/dev,wp/dev/admin,…“)
 * dostane každý jen své řetězce.
 */
export async function wporgSubmit(doc: PoDocument, project?: { path: string; locale: string }, approve = false): Promise<WporgResult> {
  const p = project ?? projectOf(doc)
  if (!p) throw new Error(__('Glosa does not know which WordPress.org project the file belongs to.'))
  const st = await wporgStatus()
  if (!st.loggedIn) throw new Error(__('You are not signed in to WordPress.org.'))
  const done = finishedOnly(doc)
  if (!done.entries.length) throw new Error(__('The file has no finished strings to submit.'))
  const parts = p.path.split(',').map((s) => s.trim()).filter(Boolean)
  const url = `${BASE()}/projects/${parts[0]}/${p.locale}/default/${approve ? '' : '?filters[status]=waiting'}`
  const log = (message: string, items: WporgHistoryItem[], sent?: number) => remember({ action: 'submit', path: p.path, locale: p.locale, user: st.user, message, items, sent })
  if (parts.length === 1) {
    // Do historie patří jen to, co se proti webu mění; bez staženého stavu aspoň počet.
    const before = await exportPo(parts[0], p.locale).then(parsePoFile, () => null)
    const r = await importPart(parts[0], p.locale, done, approve)
    if (before) log(r.message, changed(done.entries, before.entries, r.status))
    else log(r.message, [], done.entries.length)
    return { sent: done.entries.length, message: r.message, url }
  }

  const sent = new Set<string>()
  const msgs: string[] = []
  const items: WporgHistoryItem[] = []
  for (const part of parts) {
    const before = parsePoFile(await exportPo(part, p.locale)).entries
    const keys = new Set(before.map(key))
    const mine = done.entries.filter((e) => keys.has(key(e)))
    if (!mine.length) continue
    try {
      const r = await importPart(part, p.locale, { ...done, entries: mine }, approve)
      msgs.push(`${part}: ${r.message}`)
      items.push(...changed(mine, before, r.status))
      for (const e of mine) sent.add(key(e))
    } catch (e) {
      // Část už mohla odejít: chybu ukážeme i s tím, co prošlo.
      if (!sent.size) throw e
      msgs.push(__('%1$s: ERROR – %2$s', part, (e as Error).message))
    }
  }
  if (!msgs.length) throw new Error(__('No finished string belongs to a project on WordPress.org.'))
  log(msgs.join(' · '), items)
  return { sent: sent.size, message: msgs.join(' · '), url }
}

/** Řetězce, které na webu ještě takto přeložené nejsou. */
function changed(entries: PoEntry[], before: { msgctxt?: string; msgid: string; msgstr: string[] }[], status: 'current' | 'waiting'): WporgHistoryItem[] {
  const old = new Map(before.map((e) => [key(e), e.msgstr.join('\u0000')]))
  return entries
    .filter((e) => old.get(key(e)) !== e.msgstr.join('\u0000'))
    .map((e) => ({ msgctxt: e.msgctxt, msgid: e.msgid, msgid_plural: e.msgid_plural, msgstr: e.msgstr, status }))
}

async function importPart(path: string, locale: string, done: PoDocument, approve: boolean): Promise<{ message: string; status: 'current' | 'waiting' }> {
  const p = { path, locale }
  const { form, pageUrl } = await importForm(path, locale)
  // GlotPress má u editorů předvybrané „current“; bez výslovné volby posíláme jen návrhy.
  const want = approve && form.statuses.includes('current') ? 'current' : 'waiting'
  for (const f of form.fields) if (f[0] === 'status' && form.statuses.includes(want)) f[1] = want

  const headers = stampHeaders(done)
  delete headers[WPORG_HEADER]
  const { body, type } = multipart(form.fields, form.fileField, `glosa-${p.locale}.po`, poText(done, headers))
  const r = await ses().fetch(form.action, {
    method: 'POST',
    credentials: 'include',
    redirect: 'follow',
    headers: { 'Content-Type': type, Referer: pageUrl, Origin: new URL(pageUrl).origin },
    body: new Uint8Array(body)
  })
  const out = await r.text()
  const n = parseNotice(out)
  if (!r.ok && !n) throw new Error(__('translate.wordpress.org returned error %s.', r.status))
  if (n && !n.ok) throw new Error(n.text)
  return { message: n?.text ?? __('Submitted.'), status: want }
}

async function page(path: string): Promise<string> {
  const r = await get(BASE() + path)
  if (!r.ok) throw new Error(__('translate.wordpress.org returned error %s.', r.status))
  return r.text()
}

function known<T>(v: T | null): T {
  if (v === null) throw new Error(__('The translate.wordpress.org page looks different from what Glosa knows.'))
  return v
}

const FILTERS = { waiting: 'strings-waiting-and-fuzzy-asc', remaining: 'strings-remaining-asc', most: 'strings-remaining', percent: 'percent-completed' }

/** Přehled pluginů nebo motivů jazyka. Veřejná data, přihlášení není potřeba. */
export async function wporgProjects(list: WporgList, kind: 'plugins' | 'themes', locale: string, n: number, search: string): Promise<{ rows: WporgProjectRow[]; more: boolean }> {
  if (list === 'top') return { rows: known(parseStats(await page(`/locale/${locale}/default/stats/${kind}/`))), more: false }
  const q = new URLSearchParams({ filter: FILTERS[list] })
  if (search) q.set('s', search)
  if (n > 1) q.set('page', String(n))
  return known(parseListing(await page(`/locale/${locale}/default/wp-${kind}/?${q}`)))
}

const PATH = /^[a-z0-9._-]+(\/[a-z0-9._-]+)*$/i
const safe = (path: string) => {
  if (!PATH.test(path)) throw new Error(__('Invalid project path “%s”.', path))
  return path
}

export const wporgParts = async (path: string, locale: string): Promise<WporgPart[]> => known(parseParts(await page(`/locale/${locale}/default/${safe(path)}/`)))

/** Čekající návrhy části projektu, po stránkách webu. */
export async function wporgSuggestions(path: string, locale: string, n: number): Promise<{ items: WporgSuggestion[]; more: boolean }> {
  const html = await page(`/projects/${safe(path)}/${locale}/default/?filters%5Bstatus%5D=waiting${n > 1 ? `&page=${n}` : ''}`)
  return { items: known(parseSuggestions(html)), more: [...html.matchAll(/[?&;]page=(\d+)/g)].some((m) => +m[1] > n) }
}

/** Schválí nebo odmítne jeden návrh, stejně jako tlačítka na webu (autor návrhu zůstane zachovaný). */
export async function wporgReview(path: string, locale: string, item: WporgSuggestion, status: 'current' | 'rejected'): Promise<void> {
  if (status !== 'current' && status !== 'rejected') throw new Error(__('Unknown suggestion status.'))
  const id = item.id
  const nonce = status === 'current' ? item.approve : item.reject
  if (!nonce) throw new Error(__('You do not have permission for this change on WordPress.org.'))
  const base = `${BASE()}/projects/${safe(path)}/${locale}/default/`
  const r = await ses().fetch(base + '-set-status/', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8', 'X-Requested-With': 'XMLHttpRequest', Referer: base, Origin: new URL(base).origin },
    body: new URLSearchParams({ translation_id: id, status, _gp_route_nonce: nonce }).toString()
  })
  const out = await r.text()
  // GlotPress vrací řádek překladu s novým stavem; cokoli jiného (např. přihlašovací stránka) není potvrzení.
  if (r.ok && new RegExp(`<tr\\b[^>]*\\bstatus-${status}\\b[^>]*-${Number(id)}"`).test(out)) {
    const { msgctxt, msgid, msgid_plural, msgstr, author } = item
    remember({ action: 'review', path, locale, user: (await wporgStatus()).user, items: [{ msgctxt, msgid, msgid_plural, msgstr, author, status }] })
    return
  }
  const msg = out.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200)
  throw new Error(r.ok ? __('WordPress.org did not confirm the change. Load the suggestions again and check your sign-in.') : __('WordPress.org rejected the change (%1$s)%2$s. Try loading the suggestions again.', r.status, msg ? `: ${msg}` : ''))
}

/** Jak se přesně tento originál překládá napříč projekty WordPress.org (web vrací nejvýš asi 500 výskytů). */
export async function wporgConsistency(text: string, locale: string): Promise<WporgVariant[]> {
  const q = new URLSearchParams({ search: text, set: `${locale}/default`, search_case_sensitive: '1' })
  return known(parseConsistency(await page(`/consistency/?${q}`)))
}
