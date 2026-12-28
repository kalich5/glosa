// Spuštění Glosy, serveru a napodobenin externích služeb (DeepL, translate.wordpress.org) pro E2E testy.
import { _electron, expect, type ElectronApplication, type Page } from '@playwright/test'
import { execFileSync, spawn, type ChildProcess } from 'node:child_process'
import { copyFileSync, existsSync, mkdtempSync, writeFileSync } from 'node:fs'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const ROOT = resolve(__dirname, '..')
export const tmp = () => mkdtempSync(join(tmpdir(), 'glosa-e2e-'))

/** Zkopíruje testovací soubor do dočasné složky, aby ho test mohl měnit. */
export function fixture(name: string): string {
  const p = join(tmp(), name)
  copyFileSync(join(__dirname, 'fixtures', name), p)
  return p
}

export interface Mock {
  url: string
  requests: { method: string; path: string; body: string }[]
  close: () => Promise<void>
}

/** Malý HTTP server; handler vrací [status, tělo] nebo undefined (404). */
export async function mock(handler: (path: string, body: string) => [number, string | object] | undefined): Promise<Mock> {
  const requests: Mock['requests'] = []
  const srv = createServer((req: IncomingMessage, res: ServerResponse) => {
    let body = ''
    req.on('data', (c) => (body += c))
    req.on('end', () => {
      const path = req.url ?? '/'
      requests.push({ method: req.method ?? 'GET', path, body })
      const [status, out] = handler(path, body) ?? [404, 'not found']
      res.writeHead(status, { 'Content-Type': typeof out === 'string' ? 'text/plain; charset=utf-8' : 'application/json' })
      res.end(typeof out === 'string' ? out : JSON.stringify(out))
    })
  })
  await new Promise<void>((r) => srv.listen(0, '127.0.0.1', r))
  return {
    url: `http://127.0.0.1:${(srv.address() as AddressInfo).port}`,
    requests,
    close: () => new Promise((r) => srv.close(() => r()))
  }
}

/** Napodobenina DeepL: „překlad“ = předpona [cs] před původním textem (značky <x> zůstanou). */
export const deeplMock = () =>
  mock((path, body) => {
    if (path.startsWith('/v2/usage')) return [200, { character_count: 1200, character_limit: 500000 }]
    if (path.startsWith('/v2/translate')) {
      const { text } = JSON.parse(body) as { text: string[] }
      return [200, { translations: text.map((t) => ({ detected_source_language: 'EN', text: `[cs] ${t}` })) }]
    }
    if (path.startsWith('/v2/glossaries')) return [200, { glossary_id: 'g-test', entry_count: 0 }]
    return undefined
  })

/** Napodobenina translate.wordpress.org: glosář a export překladů projektu. */
export const wporgMock = () =>
  mock((path) => {
    if (path.startsWith('/locale/cs/default/glossary/-export/'))
      return [200, 'en,cs,pos,description\nplugin,plugin,noun,\nsettings,nastavení,noun,\ndashboard,nástěnka,noun,\n']
    // Glosář pluginu „ukazka“ je jen u vývojové verze (stable vrací 404 jako u skutečného webu).
    if (path === '/projects/wp-plugins/ukazka/dev/cs/default/glossary/-export/') return [200, 'en,cs,pos,description\ndashboard,přehled,noun,\n']
    if (path.includes('/export-translations/'))
      return [200, 'msgid ""\nmsgstr ""\n"Content-Type: text/plain; charset=UTF-8\\n"\n\nmsgid "Save Changes"\nmsgstr "Uložit změny"\n']
    return undefined
  })

export interface App {
  app: ElectronApplication
  page: Page
  userData: string
}

/** Spustí sestavenou aplikaci (out/) s vlastní datovou složkou; volitelně rovnou otevře soubor. */
export async function launch(opts: { file?: string; env?: Record<string, string>; userData?: string; language?: string } = {}): Promise<App> {
  const userData = opts.userData ?? tmp()
  // The tests read Czech texts; the language of the computer must not matter.
  const settings = join(userData, 'settings.json')
  if (!existsSync(settings)) writeFileSync(settings, JSON.stringify({ uiLanguage: opts.language ?? 'cs' }))
  const app = await _electron.launch({
    // Bez vlastní cesty přidá Playwright na Linuxu --password-store=basic a klíče by nešlo uložit.
    ...(process.platform === 'linux' ? { executablePath: require('electron') as string } : {}),
    cwd: ROOT,
    args: ['out/main/index.js', ...(opts.file ? [opts.file] : [])],
    env: { ...(process.env as Record<string, string>), GLOSA_USER_DATA: userData, ...opts.env }
  })
  // Nativní dialogy by test zablokovaly: zavření s neuloženými změnami rovnou potvrdíme.
  await app.evaluate(({ dialog }) => {
    dialog.showMessageBoxSync = () => 0
  })
  const page = await app.firstWindow()
  // Okno nesmí brát fokus: skutečné stisky kláves (uživatel píše jinde) by se jinak dostaly do testu.
  // Pevná velikost jako na GitHub Actions (menší okno odhalí překrývání rozvržení).
  await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows()[0]
    if (process.platform === 'win32') w?.setFocusable(false)
    w?.setSize(1024, 768)
  })
  await page.waitForLoadState('domcontentloaded')
  return { app, page, userData }
}

export async function openSettings(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Nastavení' }).click()
  await expect(page.getByRole('dialog', { name: 'Nastavení' })).toBeVisible()
}

/** Nastavení → Můj server: adresa a klíč zařízení, uložit. */
export async function connectServer(page: Page, server: Server): Promise<void> {
  await openSettings(page)
  await page.getByRole('radio', { name: /Můj server/ }).click()
  await page.getByLabel('Adresa serveru (Cloudflare)').fill(server.url)
  await page.getByLabel('Klíč zařízení').fill(server.deviceKey)
  await page.getByRole('button', { name: 'Uložit nastavení' }).click()
  await expect(page.getByRole('button', { name: 'Můj server' })).toHaveAttribute('title', /Server je dostupný/)
}

export interface Server {
  url: string
  deviceKey: string
  dataDir: string
  /** Zastaví server a počká na konec procesu (port se uvolní). */
  stop: () => Promise<void>
  /** Znovu spustí server na stejném portu se stejnými daty. */
  start: () => Promise<void>
  /** GET na API serveru s klíčem zařízení. */
  api: <T>(path: string) => Promise<T>
}

/** Spustí sestavený server (out/server/server.js) bez Cloudflare Access a vytvoří klíč zařízení. */
export async function startServer(env: Record<string, string>): Promise<Server> {
  const dataDir = tmp()
  const base = { ...(process.env as Record<string, string>), GLOSA_DATA_DIR: dataDir, GLOSA_HOST: '127.0.0.1', CF_ACCESS_TEAM_DOMAIN: '', CF_ACCESS_AUD: '', ...env }
  const script = join(ROOT, 'out/server/server.js')
  const out = execFileSync(process.execPath, [script, 'device', 'add', 'E2E'], { env: base, encoding: 'utf8' })
  const deviceKey = out.match(/glosa_\S+/)?.[0]
  if (!deviceKey) throw new Error('Server nevypsal klíč zařízení:\n' + out)
  const port = 20000 + Math.floor(Math.random() * 20000)
  const url = `http://127.0.0.1:${port}`
  let proc: ChildProcess | undefined
  const start = async () => {
    const p = spawn(process.execPath, [script], { env: { ...base, GLOSA_PORT: String(port) }, stdio: 'pipe' })
    proc = p
    let log = ''
    p.stdout?.on('data', (d) => (log += d))
    p.stderr?.on('data', (d) => (log += d))
    for (let i = 0; ; i++) {
      const ok = await fetch(url + '/api/health').then((r) => r.ok, () => false)
      if (ok) break
      if (i > 50 || p.exitCode !== null) throw new Error('Server se nespustil:\n' + log)
      await new Promise((r) => setTimeout(r, 100))
    }
  }
  const stop = async () => {
    const p = proc
    if (!p || p.exitCode !== null) return
    await new Promise<void>((r) => {
      p.once('exit', () => r())
      p.kill()
    })
  }
  const api = async <T,>(path: string) => (await (await fetch(url + path, { headers: { Authorization: `Bearer ${deviceKey}` } })).json()) as T
  await start()
  return { url, deviceKey, dataDir, stop, start, api }
}
