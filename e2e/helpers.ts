// Starts Glosa, the server and mocks of external services (DeepL, translate.wordpress.org) for E2E tests.
import { _electron, expect, type ElectronApplication, type Page } from '@playwright/test'
import { execFileSync, spawn, type ChildProcess } from 'node:child_process'
import { copyFileSync, existsSync, mkdtempSync, writeFileSync } from 'node:fs'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const ROOT = resolve(__dirname, '..')
export const tmp = () => mkdtempSync(join(tmpdir(), 'glosa-e2e-'))

/** Copies a test file to a temporary folder so that the test can change it. */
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

/** Small HTTP server; the handler returns [status, body] or undefined (404). */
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

/** DeepL mock: "translation" = the prefix [cs] before the source text (the <x> tags stay). */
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

/** Mock of translate.wordpress.org: glossary and export of project translations. */
export const wporgMock = () =>
  mock((path) => {
    if (path.startsWith('/locale/cs/default/glossary/-export/'))
      return [200, 'en,cs,pos,description\nplugin,plugin,noun,\nsettings,nastavení,noun,\ndashboard,nástěnka,noun,\n']
    // The glossary of the plugin "ukazka" exists only for the development version (stable returns 404 like the real web).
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

/** Starts the built app (out/) with its own data folder; optionally opens a file right away. */
export async function launch(opts: { file?: string; env?: Record<string, string>; userData?: string; language?: string } = {}): Promise<App> {
  const userData = opts.userData ?? tmp()
  // The tests read Czech texts; the language of the computer must not matter.
  const settings = join(userData, 'settings.json')
  if (!existsSync(settings)) writeFileSync(settings, JSON.stringify({ uiLanguage: opts.language ?? 'cs' }))
  const app = await _electron.launch({
    // Without an own path, Playwright adds --password-store=basic on Linux and keys could not be stored.
    ...(process.platform === 'linux' ? { executablePath: require('electron') as string } : {}),
    cwd: ROOT,
    args: ['out/main/index.js', ...(opts.file ? [opts.file] : [])],
    env: { ...(process.env as Record<string, string>), GLOSA_USER_DATA: userData, ...opts.env }
  })
  // Native dialogs would block the test: closing with unsaved changes is confirmed right away.
  await app.evaluate(({ dialog }) => {
    dialog.showMessageBoxSync = () => 0
  })
  const page = await app.firstWindow()
  // The window must not take focus: real key presses (the user typing elsewhere) would reach the test otherwise.
  // Fixed size as on GitHub Actions (a smaller window reveals overlapping layout).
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

/** Settings → My server: address and device key, save. */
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
  /** Stops the server and waits for the process to end (the port is released). */
  stop: () => Promise<void>
  /** Starts the server again on the same port with the same data. */
  start: () => Promise<void>
  /** GET on the server API with the device key. */
  api: <T>(path: string) => Promise<T>
}

/** Starts the built server (out/server/server.js) without Cloudflare Access and creates a device key. */
export async function startServer(env: Record<string, string>): Promise<Server> {
  const dataDir = tmp()
  const base = { ...(process.env as Record<string, string>), GLOSA_DATA_DIR: dataDir, GLOSA_HOST: '127.0.0.1', CF_ACCESS_TEAM_DOMAIN: '', CF_ACCESS_AUD: '', ...env }
  const script = join(ROOT, 'out/server/server.js')
  const out = execFileSync(process.execPath, [script, 'device', 'add', 'E2E'], { env: base, encoding: 'utf8' })
  const deviceKey = out.match(/glosa_\S+/)?.[0]
  if (!deviceKey) throw new Error('The server did not print the device key:\n' + out)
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
