// Spojení aplikace s vlastním serverem Glosa: požadavky, synchronizace místní kopie a offline fronta.
import { net } from 'electron'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { ClientEvent, DeviceInfo, LogEntry, ServerSettings, ServerStatus, UsageSummary } from '@shared/api'
import { OPENAI_URL } from '@shared/aiServices'
import { SERVER_SETTING_KEYS } from '@shared/api'
import type { DeeplGlossaryInfo, GlossaryTerm, MtEngine, ServerConnTest, ServerState, Settings, SyncResult, TranslateItem, TranslateResponse } from '@shared/types'
import * as res from '../core/resources'
import * as gl from '../core/glossary'
import { dataDir } from '../core/paths'
import { getLocalSettings, getSecret, setServerOverlay } from './settings'
import { __, uiLocale } from '@shared/i18n'

export interface Conn {
  serverUrl: string
  serverLanUrl: string
  deviceKey?: string
  cfId?: string
  cfSecret?: string
}

interface Outbox {
  events: ClientEvent[]
  contributions: { id: string; domain: string; locale: string; units: res.TmUnit[] }[]
  settings: Partial<ServerSettings> | null
  /** Upravené vlastní glosáře podle jazyka, které čekají na odeslání. */
  ownGlossary?: Record<string, GlossaryTerm[]>
}

interface Cache {
  lastSync: string | null
  status: ServerStatus | null
}

const trimUrl = (u: string) => u.trim().replace(/\/+$/, '')

export function savedConn(): Conn {
  const s = getLocalSettings()
  return {
    serverUrl: trimUrl(s.serverUrl),
    serverLanUrl: trimUrl(s.serverLanUrl),
    deviceKey: getSecret('deviceKey'),
    cfId: getSecret('cfAccessClientId'),
    cfSecret: getSecret('cfAccessClientSecret')
  }
}

// ---------- Místní soubory (ve složce místní kopie) ----------

const cacheFile = () => join(dataDir(), 'server.json')
const outboxFile = () => join(dataDir(), 'outbox.json')

function readJson<T>(f: string, fallback: T): T {
  try {
    return existsSync(f) ? { ...fallback, ...JSON.parse(readFileSync(f, 'utf8')) } : fallback
  } catch {
    return fallback
  }
}

const readCache = () => readJson<Cache>(cacheFile(), { lastSync: null, status: null })
const writeCache = (c: Cache) => writeFileSync(cacheFile(), JSON.stringify(c))
const readOutbox = () => readJson<Outbox>(outboxFile(), { events: [], contributions: [], settings: null })
const writeOutbox = (o: Outbox) => writeFileSync(outboxFile(), JSON.stringify(o))

/** Přenese nastavení a dostupnost překladačů ze serveru do nastavení aplikace. */
function applyOverlay(): void {
  const st = readCache().status
  const pending = readOutbox().settings
  if (!st) return setServerOverlay(pending ? { ...pending } : null)
  setServerOverlay({
    ...st.settings,
    ...(pending ?? {}),
    deeplKeySet: st.engines.deepl,
    anthropicKeySet: st.engines.claude,
    openaiKeySet: st.engines.openai,
    openaiUrl: st.engines.openaiUrl ?? OPENAI_URL,
    serverOllama: st.engines.ollama?.enabled ?? false,
    claudeSubscription: st.engines.claudeVia === 'subscription'
  })
}

// ---------- Stav spojení ----------

let state: ServerState = { mode: 'local', online: false, lastSync: null, pending: 0 }
let listener: ((s: ServerState) => void) | null = null

export function onState(cb: (s: ServerState) => void): void {
  listener = cb
}

function pendingCount(): number {
  const o = readOutbox()
  return o.events.length + o.contributions.length + (o.settings ? 1 : 0) + Object.keys(o.ownGlossary ?? {}).length
}

function setState(p: Partial<ServerState>): void {
  state = { ...state, ...p, mode: getLocalSettings().mode, lastSync: readCache().lastSync, pending: pendingCount() }
  listener?.(state)
}

export function currentState(): ServerState {
  if (getLocalSettings().mode !== 'server') return { mode: 'local', online: false, lastSync: null, pending: 0 }
  return { ...state, mode: 'server', lastSync: readCache().lastSync, pending: pendingCount() }
}

// ---------- HTTP ----------

export class ServerError extends Error {
  constructor(
    message: string,
    public status = 0,
    public offline = false
  ) {
    super(message)
  }
}

type Base = { url: string; lan: boolean }
let lanOkUntil = 0
let lanUrlChecked = ''

/** Zkusí adresu v domácí síti (krátký limit); když neodpoví, jde se přes Cloudflare. */
async function pickBase(c: Conn): Promise<Base> {
  if (c.serverLanUrl) {
    if (lanUrlChecked === c.serverLanUrl && Date.now() < lanOkUntil) return { url: c.serverLanUrl, lan: true }
    try {
      const r = await net.fetch(c.serverLanUrl + '/api/health', { signal: AbortSignal.timeout(1500) })
      if (r.ok) {
        lanUrlChecked = c.serverLanUrl
        lanOkUntil = Date.now() + 5 * 60000
        return { url: c.serverLanUrl, lan: true }
      }
    } catch {
      /* domácí síť není dostupná */
    }
  }
  if (!c.serverUrl) throw new ServerError(c.serverLanUrl ? __('The server is not responding in the home network and no public address is set.') : __('The server address is not set (Settings → Connection).'), 0, true)
  return { url: c.serverUrl, lan: false }
}

function headersFor(c: Conn, b: Base): Record<string, string> {
  if (!c.deviceKey) throw new ServerError(__('The device key is missing (Settings → Connection).'))
  const h: Record<string, string> = { Authorization: `Bearer ${c.deviceKey}`, 'Accept-Language': uiLocale() }
  if (!b.lan && c.cfId && c.cfSecret) {
    h['CF-Access-Client-Id'] = c.cfId
    h['CF-Access-Client-Secret'] = c.cfSecret
  }
  return h
}

async function errorOf(r: Response, b: Base): Promise<ServerError> {
  if (r.status === 401) return new ServerError(__('The server rejected the device key – it is invalid or revoked.'), 401)
  if (r.status === 403 || (r.status >= 300 && r.status < 400) || r.type === 'opaqueredirect')
    return new ServerError(
      b.lan ? __('The server denied access (403).') : __('Cloudflare Access denied access – check the Client ID and Client Secret of the service token.'),
      403
    )
  let msg = __('The server returned HTTP error %s.', r.status)
  try {
    const j = (await r.json()) as { error?: string }
    if (j.error) msg = j.error
  } catch {
    /* odpověď není JSON (např. stránka Cloudflare) */
  }
  if (r.status === 502 || r.status === 503 || r.status === 530) return new ServerError(__('The server is unavailable (the tunnel is running, but the Glosa app is not responding).'), r.status, true)
  return new ServerError(msg, r.status)
}

async function raw(c: Conn, path: string, init: { method?: string; body?: unknown; timeout?: number } = {}): Promise<{ r: Response; b: Base }> {
  const b = await pickBase(c)
  const headers = headersFor(c, b)
  if (init.body !== undefined) headers['content-type'] = 'application/json'
  let r: Response
  try {
    r = await net.fetch(b.url + path, {
      method: init.method ?? 'GET',
      headers,
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      redirect: 'manual',
      signal: init.timeout === 0 ? undefined : AbortSignal.timeout(init.timeout ?? 30000)
    })
  } catch (e) {
    if (b.lan) lanOkUntil = 0
    const via = b.lan ? __('home network') : 'Cloudflare'
    throw new ServerError(e instanceof Error && e.name === 'TimeoutError' ? __('The server did not respond in time (%s).', via) : __('The server is not available (%s).', via), 0, true)
  }
  if (!r.ok) throw await errorOf(r, b)
  return { r, b }
}

async function call<T>(path: string, init: { method?: string; body?: unknown; timeout?: number } = {}, c = savedConn()): Promise<T> {
  try {
    const { r, b } = await raw(c, path, init)
    const out = (await r.json()) as T
    if (state.online !== true || state.via !== (b.lan ? 'lan' : 'tunnel')) setState({ online: true, via: b.lan ? 'lan' : 'tunnel', error: undefined })
    return out
  } catch (e) {
    if (e instanceof ServerError && e.offline) setState({ online: false, error: e.message })
    throw e
  }
}

// ---------- Veřejné operace ----------

export async function test(t: ServerConnTest): Promise<{ via: 'tunnel' | 'lan'; device: string; version: string; lanError?: string }> {
  const saved = savedConn()
  const c: Conn = {
    serverUrl: trimUrl(t.serverUrl),
    serverLanUrl: trimUrl(t.serverLanUrl),
    deviceKey: t.deviceKey?.trim() || saved.deviceKey,
    cfId: t.cfAccessClientId?.trim() || saved.cfId,
    cfSecret: t.cfAccessClientSecret?.trim() || saved.cfSecret
  }
  lanOkUntil = 0
  let lanError: string | undefined
  // Obě cesty ověříme zvlášť, ať je hned vidět, která nefunguje.
  if (c.serverLanUrl && c.serverUrl) {
    try {
      await raw({ ...c, serverUrl: '' }, '/api/status', { timeout: 5000 })
    } catch (e) {
      lanError = e instanceof Error ? e.message : String(e)
    }
    lanOkUntil = 0
    if (lanError) c.serverLanUrl = ''
  }
  const { r, b } = await raw(c, '/api/status', { timeout: 20000 })
  const st = (await r.json()) as ServerStatus
  return { via: b.lan ? 'lan' : 'tunnel', device: st.device.name, version: st.version, lanError }
}

export async function status(fresh = false): Promise<ServerStatus> {
  const st = await call<ServerStatus>('/api/status' + (fresh ? '?fresh=1' : ''))
  writeCache({ ...readCache(), status: st })
  applyOverlay()
  return st
}

export const logs = (limit = 100, type?: string) => call<LogEntry[]>(`/api/logs?limit=${limit}${type ? '&type=' + encodeURIComponent(type) : ''}`)
/** Záloha serveru jako text JSON (nastavení, glosáře, paměť). */
export async function backup(): Promise<string> {
  const { r } = await raw(savedConn(), '/api/backup', { timeout: 300000 })
  return r.text()
}

/** Obnoví server ze zálohy a stáhne nová data do místní kopie. */
export async function restoreBackup(data: unknown): Promise<{ glossaries: number; tm: number }> {
  const out = await call<{ glossaries: number; tm: number }>('/api/backup/restore', { method: 'POST', body: data, timeout: 300000 })
  await sync()
  return out
}

export const usage = (month?: string) => call<UsageSummary>('/api/usage' + (month ? '?month=' + month : ''))
export const devices = () => call<DeviceInfo[]>('/api/devices')
export const revoke = async (id: number) => void (await call(`/api/devices/${id}`, { method: 'DELETE' }))
export const ollamaModels = () => call<string[]>('/api/ollama/models')
export const deeplUsage = async () => {
  const u = await call<{ count: number; limit: number } | null>('/api/deepl/usage')
  if (!u) throw new Error(__('The DeepL key is not set on the server (DEEPL_API_KEY in .env).'))
  return u
}

export const deeplGlossary = (upload: boolean) =>
  call<DeeplGlossaryInfo>('/api/deepl/glossary', upload ? { method: 'POST', timeout: 60000 } : {})

/** Změny v glosáři a paměti jdou na server; místní kopie se pak srovná synchronizací. */
export async function refreshGlossary(locale: string): Promise<void> {
  await call('/api/glossary/refresh', { method: 'POST', body: { locale }, timeout: 120000 })
  await sync()
}

export async function downloadPluginGlossary(slug: string, locale: string): Promise<void> {
  await call('/api/glossary/plugin', { method: 'POST', body: { slug, locale }, timeout: 120000 })
  await sync()
}

export async function importGlossary(name: string, kind: 'tbx' | 'csv', locale: string, terms: GlossaryTerm[]): Promise<void> {
  await call('/api/glossary/sources', { method: 'POST', body: { name, kind, locale, terms }, timeout: 300000 })
  await sync()
}

export async function removeGlossary(id: string): Promise<void> {
  await call(`/api/glossary/sources/${encodeURIComponent(id)}`, { method: 'DELETE' })
  await sync()
}

/** Vlastní glosář: uloží se hned do místní kopie, na server odejde přes frontu (funguje i offline). */
export function saveOwnGlossary(locale: string, terms: GlossaryTerm[]): void {
  gl.setOwnTerms(locale, terms)
  const o = readOutbox()
  o.ownGlossary = { ...(o.ownGlossary ?? {}), [locale]: gl.ownTerms(locale) }
  writeOutbox(o)
  flush().catch(() => undefined)
}

export async function downloadTm(kind: 'core' | 'plugin' | 'theme', locale: string, slug?: string): Promise<void> {
  await call('/api/tm/download', { method: 'POST', body: { kind, slug, locale }, timeout: 300000 })
  await sync()
}

export async function uploadTm(label: string, locale: string, units: res.TmUnit[]): Promise<void> {
  await call('/api/tm/sources', { method: 'POST', body: { label, locale, units }, timeout: 120000 })
  await sync()
}

export async function removeTm(id: string): Promise<void> {
  await call(`/api/tm/sources/${encodeURIComponent(id)}`, { method: 'DELETE' })
  await sync()
}

/** Nastavení překladačů pošle na server; offline je uloží do fronty a ukáže hned. */
export async function saveServerSettings(patch: Partial<Settings>): Promise<void> {
  const p: Partial<ServerSettings> = {}
  const cur = readCache().status?.settings
  // Posíláme jen to, co se opravdu změnilo (dialog posílá celé nastavení).
  for (const k of SERVER_SETTING_KEYS) if (k in patch && (!cur || cur[k] !== patch[k])) (p as Record<string, unknown>)[k] = patch[k]
  if (!Object.keys(p).length) return
  const o = readOutbox()
  o.settings = { ...(o.settings ?? {}), ...p }
  writeOutbox(o)
  applyOverlay()
  await flush().catch(() => undefined)
}

/** Zapíše událost (uložení, export) – odejde hned, nebo až bude server dostupný. */
export function logEvent(e: Omit<ClientEvent, 'ts'>): void {
  const o = readOutbox()
  o.events.push({ ...e, ts: new Date().toISOString() })
  if (o.events.length > 2000) o.events.splice(0, o.events.length - 2000)
  writeOutbox(o)
  flush().catch(() => undefined)
}

/** Hotové překlady z uloženého souboru pro paměť překladů na serveru. */
export function contribute(domain: string, locale: string, units: res.TmUnit[]): void {
  if (!units.length) return
  // Hned i do místní kopie, ať jsou návrhy k dispozici i bez serveru.
  res.contribute(domain, locale, units)
  const o = readOutbox()
  o.contributions = o.contributions.filter((x) => !(x.domain === domain && x.locale === locale))
  o.contributions.push({ id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, domain, locale, units })
  writeOutbox(o)
  flush().catch(() => undefined)
}

let flushing: Promise<void> | null = null
let again = false

/** Odešle offline frontu. Když během odesílání přibude něco nového, proběhne znovu. */
export function flush(): Promise<void> {
  if (getLocalSettings().mode !== 'server') return Promise.resolve()
  if (flushing) {
    again = true
    return flushing
  }
  flushing = (async () => {
    try {
      do {
        again = false
        await flushOnce()
      } while (again)
    } finally {
      flushing = null
      setState({})
    }
  })()
  return flushing
}

async function flushOnce(): Promise<void> {
  let o = readOutbox()
  for (const [locale, terms] of Object.entries(o.ownGlossary ?? {})) {
    await call('/api/glossary/own', { method: 'PUT', body: { locale, terms }, timeout: 120000 })
    o = readOutbox()
    // Mezitím mohla přijít další úprava – smažeme jen tu odeslanou.
    if (o.ownGlossary && JSON.stringify(o.ownGlossary[locale]) === JSON.stringify(terms)) delete o.ownGlossary[locale]
    writeOutbox(o)
  }
  if (o.settings) {
    const sent = o.settings
    const s = await call<ServerSettings>('/api/settings', { method: 'PUT', body: sent })
    o = readOutbox()
    if (JSON.stringify(o.settings) === JSON.stringify(sent)) o.settings = null
    const cache = readCache()
    if (cache.status) cache.status.settings = s
    writeCache(cache)
    writeOutbox(o)
    applyOverlay()
  }
  while (readOutbox().contributions.length) {
    const c = readOutbox().contributions[0]
    await call('/api/tm/contribute', { method: 'POST', body: { domain: c.domain, locale: c.locale, units: c.units }, timeout: 120000 })
    o = readOutbox()
    o.contributions = o.contributions.filter((x) => x.id !== c.id)
    writeOutbox(o)
  }
  const ev = readOutbox().events
  if (ev.length) {
    await call('/api/events', { method: 'POST', body: ev.slice(0, 1000) })
    o = readOutbox()
    o.events = o.events.slice(Math.min(ev.length, 1000))
    writeOutbox(o)
  }
}

let syncing: Promise<SyncResult> | null = null

/** Stáhne ze serveru změněný glosář a paměť překladů do místní kopie. */
export function sync(): Promise<SyncResult> {
  syncing ??= (async () => {
    try {
      await flush().catch((e) => {
        if (e instanceof ServerError && e.offline) throw e
      })
      const m = await call<res.SyncManifest>('/api/sync/manifest')
      const out: SyncResult = { glossary: false, tmUpdated: 0, tmRemoved: 0, status: res.status() }
      const pendingOwn = new Set(Object.keys(readOutbox().ownGlossary ?? {}).map(gl.ownId))
      const gDates = gl.localGlossaryDates()
      for (const g of m.glossaries) {
        if (gDates.get(g.id) === g.updatedAt || pendingOwn.has(g.id)) continue
        const { r } = await raw(savedConn(), `/api/sync/glossary/${encodeURIComponent(g.id)}`, { timeout: 300000 })
        gl.writeRawGlossarySource(await r.text())
        out.glossary = true
      }
      const gKeep = new Set(m.glossaries.map((g) => g.id))
      for (const id of gDates.keys()) {
        if (gKeep.has(id) || pendingOwn.has(id)) continue
        gl.dropRawGlossarySource(id)
        out.glossary = true
      }
      const dates = res.localSourceDates()
      for (const s of m.tm) {
        if (dates.get(s.id) === s.updatedAt) continue
        const { r } = await raw(savedConn(), `/api/sync/tm/${encodeURIComponent(s.id)}`, { timeout: 300000 })
        res.writeRawSource(await r.text())
        out.tmUpdated++
      }
      const keep = new Set(m.tm.map((s) => s.id))
      // Vlastní příspěvky, které ještě čekají na odeslání, nemažeme.
      const waiting = new Set(readOutbox().contributions.map((c) => c.domain))
      for (const id of dates.keys()) {
        if (keep.has(id) || (id.startsWith('own-') && waiting.size)) continue
        res.dropRawSource(id)
        out.tmRemoved++
      }
      if (out.glossary) res.loadGlossary()
      if (out.tmUpdated || out.tmRemoved) res.loadTm()
      const st = await call<ServerStatus>('/api/status')
      writeCache({ lastSync: new Date().toISOString(), status: st })
      applyOverlay()
      setState({ online: true, error: undefined })
      out.status = res.status()
      return out
    } finally {
      syncing = null
    }
  })()
  return syncing
}

/** Po přepnutí režimu nebo při startu: načte místní kopii a nastavení serveru. */
export function activate(): void {
  applyOverlay()
  setState({ online: false })
}

// ---------- Překlad přes server ----------

export async function translate(
  engine: MtEngine,
  items: TranslateItem[],
  nplurals: number,
  pluralForms: string,
  lang?: string,
  file?: string,
  project?: string
): Promise<TranslateResponse> {
  // Nejdřív odešleme čekající změny nastavení (např. právě vybraný model).
  await flush().catch(() => undefined)
  const ctrl = new AbortController()
  let r: Response
  try {
    ;({ r } = await raw(savedConn(), '/api/translate', { method: 'POST', body: { engine, items, nplurals, pluralForms, lang, file, project }, timeout: 0 }))
  } catch (e) {
    if (e instanceof ServerError && e.offline) {
      setState({ online: false, error: e.message })
      throw new ServerError(__('%s AI translation is not available now; the glossary and memory work from the local copy.', e.message), 0, true)
    }
    throw e
  }
  if (!r.body) throw new ServerError(__('The server sent no response.'))
  // Server posílá každých 10 s „ping“; když nepřijde nic 60 s, spojení je mrtvé.
  let idle: NodeJS.Timeout | undefined
  const arm = () => {
    clearTimeout(idle)
    idle = setTimeout(() => ctrl.abort(), 60000)
  }
  const reader = r.body.getReader()
  ctrl.signal.addEventListener('abort', () => reader.cancel().catch(() => undefined))
  const dec = new TextDecoder()
  let buf = ''
  arm()
  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      arm()
      buf += dec.decode(value, { stream: true })
      let nl: number
      while ((nl = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, nl).trim()
        buf = buf.slice(nl + 1)
        if (!line) continue
        const msg = JSON.parse(line) as { t: string; data?: TranslateResponse; message?: string }
        if (msg.t === 'result' && msg.data) return msg.data
        if (msg.t === 'error') throw new ServerError(msg.message ?? __('The translation on the server failed.'))
      }
    }
  } catch (e) {
    if (ctrl.signal.aborted) throw new ServerError(__('The connection to the server was lost during the translation.'), 0, true)
    throw e
  } finally {
    clearTimeout(idle)
  }
  throw new ServerError(__('The connection to the server was lost during the translation.'), 0, true)
}
