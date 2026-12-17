// translate.wordpress.org: přihlášení, otevření překladu projektu a odeslání návrhů.
import { BrowserWindow, session } from 'electron'
import type { PoDocument, WporgResult, WporgStatus } from '../shared/types'
import { findLocale } from '../shared/locales'
import { poFromText, poText, stampHeaders } from '../core/po'
import { parsePoFile, serializePoFile } from '../core/pofile'
import { CORE_PARTS } from '../core/resources'
import { finishedOnly, multipart, parseImportForm, parseNotice, parseProject, userFromCookie } from './wporgForm'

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
      title: 'Přihlášení k WordPress.org',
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
  if (r.status === 404) throw new Error(`Projekt „${path}“ v jazyce „${locale}“ na translate.wordpress.org není.`)
  if (!r.ok) throw new Error(`translate.wordpress.org vrátil chybu ${r.status}.`)
  const text = await r.text()
  if (!/msgid\s+"/.test(text)) throw new Error('Odpověď není soubor .po (projekt možná nemá žádné řetězce).')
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
  if (page.status === 404) throw new Error(`Projekt „${path}“ v jazyce „${locale}“ na translate.wordpress.org není.`)
  const html = await page.text()
  if (page.url && !page.url.includes('/import-translations')) throw new Error('WordPress.org import nepovolil – přihlášení nejspíš vypršelo. Přihlaste se znovu.')
  const form = parseImportForm(html, page.url || pageUrl)
  if (!form) throw new Error('Na stránce pro import jsem nenašel formulář. Možná nemáte k projektu přístup, nebo se změnila stránka WordPress.org.')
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
  if (!p) throw new Error('Nevím, ke kterému projektu na WordPress.org soubor patří.')
  const st = await wporgStatus()
  if (!st.loggedIn) throw new Error('Nejste přihlášeni k WordPress.org.')
  const done = finishedOnly(doc)
  if (!done.entries.length) throw new Error('Soubor nemá žádné hotové řetězce k odeslání.')
  const parts = p.path.split(',').map((s) => s.trim()).filter(Boolean)
  const url = `${BASE()}/projects/${parts[0]}/${p.locale}/default/${approve ? '' : '?filters[status]=waiting'}`
  if (parts.length === 1) return { sent: done.entries.length, message: await importPart(parts[0], p.locale, done, approve), url }

  const sent = new Set<string>()
  const msgs: string[] = []
  for (const part of parts) {
    const keys = new Set(parsePoFile(await exportPo(part, p.locale)).entries.map(key))
    const mine = done.entries.filter((e) => keys.has(key(e)))
    if (!mine.length) continue
    try {
      msgs.push(`${part}: ${await importPart(part, p.locale, { ...done, entries: mine }, approve)}`)
      for (const e of mine) sent.add(key(e))
    } catch (e) {
      // Část už mohla odejít: chybu ukážeme i s tím, co prošlo.
      if (!sent.size) throw e
      msgs.push(`${part}: CHYBA – ${(e as Error).message}`)
    }
  }
  if (!msgs.length) throw new Error('Žádný hotový řetězec nepatří do projektů na WordPress.org.')
  return { sent: sent.size, message: msgs.join(' · '), url }
}

async function importPart(path: string, locale: string, done: PoDocument, approve: boolean): Promise<string> {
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
  if (!r.ok && !n) throw new Error(`translate.wordpress.org vrátil chybu ${r.status}.`)
  if (n && !n.ok) throw new Error(n.text)
  return n?.text ?? 'Odesláno.'
}
