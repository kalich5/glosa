// Automatické aktualizace z GitHub Releases.
// Instalační verze (NSIS): stáhne aktualizaci na pozadí a nabídne restart.
// Na Linuxu se stejně aktualizuje AppImage.
// Přenosná verze (portable), balíček .deb a macOS (bez podpisu to systém nedovolí) se samy neaktualizují: jen oznámí novou verzi s odkazem.
import { app, BrowserWindow, net } from 'electron'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { UpdateState } from '../shared/types'
import { __ } from '@shared/i18n'

const manual =
  !!process.env.PORTABLE_EXECUTABLE_DIR || process.platform === 'darwin' || (process.platform === 'linux' && app.isPackaged && !process.env.APPIMAGE)
let state: UpdateState = { status: 'disabled', current: app.getVersion(), portable: manual }
let win: BrowserWindow | null = null
let feed = ''
let started = false
let timers: ReturnType<typeof setTimeout>[] = []

function set(p: Partial<UpdateState>): void {
  state = { ...state, ...p }
  win?.webContents.send('update-state', state)
}

/** owner/repo z pole "repository" v package.json (doplní ho sestavení na GitHubu). */
export function repoOf(pkg: { repository?: string | { url?: string } }): string | null {
  const r = typeof pkg.repository === 'string' ? pkg.repository : pkg.repository?.url
  const m = r?.match(/(?:github:|github\.com[/:])([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/) ?? r?.match(/^([\w.-]+)\/([\w.-]+)$/)
  return m ? `${m[1]}/${m[2]}` : null
}

/** Porovná verze „1.2.3“: kladné číslo = a je novější. */
export function cmpVersion(a: string, b: string): number {
  const pa = a.replace(/^v/, '').split(/[.-]/).map((x) => parseInt(x) || 0)
  const pb = b.replace(/^v/, '').split(/[.-]/).map((x) => parseInt(x) || 0)
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) - (pb[i] ?? 0)
  return 0
}

export function updateState(): UpdateState {
  return state
}

export function initUpdater(w: BrowserWindow, auto: boolean): void {
  win = w
  if (started) return
  started = true
  let repo: string | null = null
  try {
    repo = process.env.GLOSA_UPDATE_REPO || repoOf(JSON.parse(readFileSync(join(app.getAppPath(), 'package.json'), 'utf8')))
  } catch {
    repo = null
  }
  feed = process.env.GLOSA_UPDATE_URL || (repo ? `https://github.com/${repo}/releases/latest/download` : '')
  if (!feed) return set({ status: 'disabled', message: __('Updates are not set up: the app was not built from a GitHub repository.') })
  if (!app.isPackaged && !process.env.GLOSA_UPDATE_URL) return set({ status: 'disabled', message: __('Updates work only in the built app.') })
  set({ status: 'idle', message: undefined, url: repo ? `https://github.com/${repo}/releases/latest` : feed })
  setAutoCheck(auto)
}

/** Kontrola po startu a pak každých 6 hodin; vypnutá = Glosa se GitHubu sama neptá (jen po kliknutí). */
export function setAutoCheck(on: boolean): void {
  for (const t of timers) clearTimeout(t)
  timers = []
  if (!on || state.status === 'disabled') return
  timers.push(setTimeout(() => checkUpdates().catch(() => undefined), 8000))
  timers.push(setInterval(() => checkUpdates().catch(() => undefined), 6 * 3600_000))
}

/** Ruční aktualizace: jen přečte verzi z latest.yml (vydání je pro všechny systémy společné) a porovná ji. */
async function checkPortable(): Promise<void> {
  const r = await net.fetch(`${feed}/latest.yml`, { cache: 'no-store' })
  if (r.status === 404) return set({ status: 'none', message: __('There is no release on GitHub yet.') })
  if (!r.ok) throw new Error(__('GitHub returned error %s.', r.status))
  const v = (await r.text()).match(/^version:\s*['"]?([^'"\s]+)/m)?.[1]
  if (!v) throw new Error(__('The latest.yml file contains no version.'))
  set(cmpVersion(v, state.current) > 0 ? { status: 'available', version: v } : { status: 'none', version: v })
}

let updater: typeof import('electron-updater').autoUpdater | null = null
async function getUpdater() {
  if (updater) return updater
  const { autoUpdater } = await import('electron-updater')
  autoUpdater.setFeedURL({ provider: 'generic', url: feed })
  autoUpdater.autoDownload = true
  autoUpdater.autoInstallOnAppQuit = true
  // Jen pro testy nesestavené aplikace (GLOSA_UPDATE_URL).
  if (!app.isPackaged) autoUpdater.forceDevUpdateConfig = true
  autoUpdater.on('checking-for-update', () => set({ status: 'checking', message: undefined }))
  autoUpdater.on('update-not-available', (i) => set({ status: 'none', version: i.version }))
  autoUpdater.on('update-available', (i) => set({ status: 'downloading', version: i.version, percent: 0 }))
  autoUpdater.on('download-progress', (p) => set({ status: 'downloading', percent: Math.round(p.percent) }))
  autoUpdater.on('update-downloaded', (i) => set({ status: 'ready', version: i.version }))
  autoUpdater.on('error', (e) => set({ status: 'error', message: friendly(e) }))
  updater = autoUpdater
  return autoUpdater
}

function friendly(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e)
  if (/404/.test(m)) return __('There is no release on GitHub yet (or the repository is private).')
  if (/ENOTFOUND|ECONNREFUSED|ERR_INTERNET_DISCONNECTED|ERR_NAME_NOT_RESOLVED/.test(m)) return __('You are not connected to the internet.')
  return m.split('\n')[0].slice(0, 300)
}

export async function checkUpdates(): Promise<UpdateState> {
  if (state.status === 'disabled' || state.status === 'checking' || state.status === 'downloading' || state.status === 'ready') return state
  set({ status: 'checking', message: undefined, checkedAt: new Date().toISOString() })
  try {
    if (state.portable) await checkPortable()
    else await (await getUpdater()).checkForUpdates()
  } catch (e) {
    set({ status: 'error', message: friendly(e) })
  }
  return state
}

export async function installUpdate(): Promise<void> {
  if (state.status !== 'ready' || !updater) return
  // Okno se zavře bez dotazu na neuložené změny – na ty se ptá renderer předem.
  setImmediate(() => updater!.quitAndInstall(false, true))
}
