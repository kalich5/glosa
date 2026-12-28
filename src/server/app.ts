import { AsyncLocalStorage } from 'node:async_hooks'
import { Hono } from 'hono'
import type { ClientEvent, ServerSettings, ServerStatus } from '@shared/api'
import { SERVER_SETTING_KEYS } from '@shared/api'
import type { DeeplUsage, GlossaryTerm, MtEngine, TranslateItem } from '@shared/types'
import { DEFAULT_STYLE } from '@shared/defaults'
import { upgradeSettings } from '../core/legacySettings'
import * as res from '../core/resources'
import * as gl from '../core/glossary'
import { deeplGlossaryInfo, modelOf, translate, type EngineConfig } from '../core/translate'
import { deeplUsage } from '../core/mt/deepl'
import { ollamaModels } from '../core/mt/ollama'
import { auth, type AppEnv } from './auth'
import { config } from './config'
import * as db from './db'
import { __, matchLanguage, setLanguageSource } from '@shared/i18n'

export const VERSION = '0.4.1'

const DEFAULTS: ServerSettings = {
  locale: 'cs',
  targetLanguageName: 'Czech',
  stylePrompt: DEFAULT_STYLE,
  deeplFormality: 'default',
  deeplGlossary: true,
  deeplGlossaryWporg: false,
  claudeModel: 'claude-opus-5-5',
  claudeEffort: 'low',
  openaiModel: 'gpt-5',
  ollamaModel: '',
  tmThreshold: 100
}

export function serverSettings(): ServerSettings {
  const stored = db.getSettingValues()
  const out = { ...DEFAULTS }
  for (const k of SERVER_SETTING_KEYS) if (k in stored) (out as Record<string, unknown>)[k] = stored[k]
  return upgradeSettings(out)
}

function engineConfig(): EngineConfig {
  const s = serverSettings()
  return {
    ...s,
    claudeUseSystemAuth: false,
    ollamaUrl: config.ollamaUrl,
    deeplKey: config.deeplKey,
    anthropicKey: config.anthropicKey,
    openaiKey: config.openaiKey,
    openaiUrl: config.openaiUrl,
    claudeCodeToken: config.claudeCodeToken,
    claudeBin: config.claudeBin
  }
}

class BadRequest extends Error {}
const LOCALE_RE = /^[a-z]{2,3}(?:-[a-z0-9]{2,8})?$/
const SLUG_RE = /^[a-z0-9-]{1,100}$/
const ENGINES: MtEngine[] = ['deepl', 'claude', 'openai', 'ollama']

function checkTerms(u: unknown): GlossaryTerm[] {
  if (!Array.isArray(u) || u.length > 300000) throw new BadRequest(__('Invalid glossary data.'))
  const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.slice(0, 2000) : undefined)
  return u.map((x) => {
    const o = x as Record<string, unknown>
    const source = str(o?.source)
    const target = str(o?.target)
    if (!source || !target) throw new BadRequest(__('Invalid glossary term.'))
    const pos = str(o.pos)
    const description = str(o.description)
    return { source, target, ...(pos ? { pos } : {}), ...(description ? { description } : {}) }
  })
}

function checkUnits(u: unknown): res.TmUnit[] {
  if (!Array.isArray(u) || u.length > 200000) throw new BadRequest(__('Invalid translation memory data.'))
  return u.map((x) => {
    const o = x as Record<string, unknown>
    if (typeof o?.s !== 'string' || !Array.isArray(o.t) || !o.t.every((t) => typeof t === 'string')) throw new BadRequest(__('Invalid translation memory item.'))
    return {
      s: o.s,
      t: o.t as string[],
      ...(typeof o.c === 'string' ? { c: o.c } : {}),
      ...(typeof o.p === 'string' ? { p: o.p } : {})
    }
  })
}

// Short cache, so that not every look at the status asks DeepL and Ollama.
let deeplCache: { at: number; v: DeeplUsage | null } = { at: 0, v: null }
async function cachedDeepl(force = false): Promise<DeeplUsage | null> {
  if (!config.deeplKey) return null
  if (!force && Date.now() - deeplCache.at < 60000) return deeplCache.v
  try {
    deeplCache = { at: Date.now(), v: await deeplUsage(config.deeplKey) }
  } catch {
    deeplCache = { at: Date.now(), v: null }
  }
  return deeplCache.v
}

async function ollamaState(): Promise<ServerStatus['engines']['ollama']> {
  const model = serverSettings().ollamaModel
  if (!config.ollamaUrl) return { enabled: false, ok: false, model, models: [] }
  try {
    const models = await Promise.race([
      ollamaModels(config.ollamaUrl),
      new Promise<never>((_, rej) => setTimeout(() => rej(new Error(__('Ollama is not responding.'))), 2500))
    ])
    return { enabled: true, ok: !!model && models.includes(model), model, models }
  } catch (e) {
    return { enabled: true, ok: false, model, models: [], error: e instanceof Error ? e.message : String(e) }
  }
}

/** Several devices use the server at once, so the language belongs to the request, not to the process. */
const requestLanguage = new AsyncLocalStorage<string>()
setLanguageSource(() => requestLanguage.getStore() ?? 'en')

export function createApp() {
  const app = new Hono<AppEnv>()

  app.use('*', (c, next) => requestLanguage.run(matchLanguage((c.req.header('accept-language') ?? '').split(',')), next))

  app.onError((err, c) => {
    if (err instanceof BadRequest) return c.json({ error: err.message }, 400)
    if (err instanceof SyntaxError) return c.json({ error: __('Invalid JSON.') }, 400)
    console.error(err)
    db.logEvent({ type: 'error', deviceId: c.get('device')?.id, ok: false, message: err.message })
    return c.json({ error: err.message || __('Server error.') }, 500)
  })

  app.get('/api/health', (c) => c.json({ ok: true, version: VERSION }))

  app.use('/api/*', auth)

  app.get('/api/status', async (c) => {
    const st: ServerStatus = {
      version: VERSION,
      device: c.get('device'),
      via: c.env?.via ?? 'tunnel',
      engines: {
        deepl: !!config.deeplKey,
        claude: !!(config.claudeCodeToken || config.anthropicKey),
        claudeVia: config.claudeCodeToken ? 'subscription' : config.anthropicKey ? 'api' : null,
        openai: !!config.openaiKey,
        openaiUrl: config.openaiUrl,
        ollama: await ollamaState()
      },
      deepl: await cachedDeepl(c.req.query('fresh') === '1'),
      monthUsd: db.usage().rows.reduce((a, r) => a + r.costUsd, 0),
      settings: serverSettings()
    }
    return c.json(st)
  })

  // ---------- Settings ----------

  app.get('/api/settings', (c) => c.json(serverSettings()))
  const checkSettings = (body: Record<string, unknown>) => {
    const patch: Record<string, unknown> = {}
    for (const k of SERVER_SETTING_KEYS) {
      if (!(k in body)) continue
      const v = body[k]
      if (typeof v !== typeof DEFAULTS[k]) throw new BadRequest(__('Invalid value of %s.', k))
      if (typeof v === 'string' && v.length > 20000) throw new BadRequest(__('The value of %s is too long.', k))
      patch[k] = v
    }
    if (patch.locale && !LOCALE_RE.test(String(patch.locale))) throw new BadRequest(__('Invalid language code.'))
    return patch
  }
  app.put('/api/settings', async (c) => {
    const patch = checkSettings((await c.req.json()) as Record<string, unknown>)
    db.setSettingValues(patch)
    db.logEvent({ type: 'settings', deviceId: c.get('device').id, message: Object.keys(patch).join(', ') })
    return c.json(serverSettings())
  })

  // ---------- Backup ----------
  // Settings, glossaries and the translation memory in one JSON. Device keys and the log are not included:
  // restoring could bring back revoked keys otherwise.

  app.get('/api/backup', (c) => {
    const m = res.manifest()
    const g = m.glossaries.map((x) => gl.rawGlossarySource(x.id)).filter((t): t is string => !!t)
    const t = m.tm.map((x) => res.rawSource(x.id)).filter((t): t is string => !!t)
    const head = JSON.stringify({ glosa: 'backup', version: 1, server: VERSION, createdAt: new Date().toISOString(), settings: db.getSettingValues() })
    db.logEvent({ type: 'settings', deviceId: c.get('device').id, message: __('Backup downloaded: %1$s glossaries, %2$s memory sources', g.length, t.length) })
    return c.body(`${head.slice(0, -1)},"glossaries":[${g.join(',')}],"tm":[${t.join(',')}]}`, 200, { 'content-type': 'application/json' })
  })

  app.post('/api/backup/restore', async (c) => {
    const b = (await c.req.json()) as { glosa?: unknown; settings?: unknown; glossaries?: unknown; tm?: unknown }
    const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x)
    if (!isObj(b) || b.glosa !== 'backup' || !isObj(b.settings) || !Array.isArray(b.glossaries) || !Array.isArray(b.tm))
      throw new BadRequest(__('The file is not a Glosa backup.'))
    const valid = (list: unknown[], key: 'terms' | 'units') =>
      list.every((x) => isObj(x) && typeof x.id === 'string' && /^[a-z0-9_.-]{1,200}$/i.test(x.id) && Array.isArray(x[key]))
    if (!valid(b.glossaries, 'terms') || !valid(b.tm, 'units')) throw new BadRequest(__('The backup is damaged (the glossary or memory has an invalid form).'))
    const settings = checkSettings(b.settings)
    // Restoring replaces the current data: what is not in the backup disappears.
    const m = res.manifest()
    for (const x of m.glossaries) gl.dropRawGlossarySource(x.id)
    for (const x of m.tm) res.dropRawSource(x.id)
    for (const x of b.glossaries) gl.writeRawGlossarySource(JSON.stringify(x))
    for (const x of b.tm) res.writeRawSource(JSON.stringify(x))
    db.setSettingValues(settings)
    res.loadGlossary()
    res.loadTm()
    db.logEvent({ type: 'settings', deviceId: c.get('device').id, message: __('Restored from a backup: %1$s glossaries, %2$s memory sources', b.glossaries.length, b.tm.length) })
    return c.json({ glossaries: b.glossaries.length, tm: b.tm.length })
  })

  // ---------- Synchronization of data to the apps ----------

  app.get('/api/sync/manifest', (c) => c.json(res.manifest()))
  app.get('/api/sync/glossary/:id', (c) => {
    const t = gl.rawGlossarySource(c.req.param('id'))
    return t ? c.body(t, 200, { 'content-type': 'application/json' }) : c.json({ error: __('The glossary was not found.') }, 404)
  })
  app.get('/api/sync/tm/:id', (c) => {
    const t = res.rawSource(c.req.param('id'))
    return t ? c.body(t, 200, { 'content-type': 'application/json' }) : c.json({ error: __('The source was not found.') }, 404)
  })

  // ---------- Management of the glossary and memory ----------

  app.post('/api/glossary/refresh', async (c) => {
    const b = (await c.req.json().catch(() => ({}))) as { locale?: string }
    const locale = b.locale ?? serverSettings().locale
    if (!LOCALE_RE.test(locale)) throw new BadRequest(__('Invalid language code.'))
    await res.downloadGlossary(locale)
    db.logEvent({ type: 'glossary', deviceId: c.get('device').id, message: __('WordPress.org glossary %1$s: %2$s terms', locale, gl.glossaryTotals(locale).count) })
    return c.json(res.manifest())
  })

  app.post('/api/glossary/plugin', async (c) => {
    const b = (await c.req.json().catch(() => ({}))) as { slug?: unknown; locale?: unknown }
    const slug = String(b.slug ?? '')
    const locale = String(b.locale ?? serverSettings().locale)
    if (!gl.SLUG_RE.test(slug) || !LOCALE_RE.test(locale)) throw new BadRequest(__('Invalid plugin slug or language code.'))
    const g = await gl.downloadPluginGlossary(slug, locale)
    db.logEvent({ type: 'glossary', deviceId: c.get('device').id, items: g.terms.length, message: __('Glossary downloaded: %s', g.label) })
    return c.json(res.manifest())
  })

  app.post('/api/glossary/sources', async (c) => {
    const b = (await c.req.json()) as { name?: unknown; kind?: unknown; locale?: unknown; terms?: unknown }
    const name = String(b.name ?? '').slice(0, 120).trim()
    const locale = String(b.locale ?? '')
    if (!name || !LOCALE_RE.test(locale) || (b.kind !== 'tbx' && b.kind !== 'csv')) throw new BadRequest(__('The name, kind or language of the glossary is missing.'))
    const terms = checkTerms(b.terms)
    const g = gl.importGlossary(name, b.kind, locale, terms)
    db.logEvent({ type: 'glossary', deviceId: c.get('device').id, items: terms.length, message: __('Glossary imported: %s', g.label) })
    return c.json(res.manifest())
  })

  app.put('/api/glossary/own', async (c) => {
    const b = (await c.req.json()) as { locale?: unknown; terms?: unknown }
    const locale = String(b.locale ?? '')
    if (!LOCALE_RE.test(locale)) throw new BadRequest(__('Invalid language code.'))
    const g = gl.setOwnTerms(locale, checkTerms(b.terms))
    db.logEvent({ type: 'glossary', deviceId: c.get('device').id, items: g.terms.length, message: __('Glossary edited: %s', g.label) })
    return c.json(res.manifest())
  })

  app.delete('/api/glossary/sources/:id', (c) => {
    const id = c.req.param('id')
    gl.removeGlossarySource(id)
    db.logEvent({ type: 'glossary', deviceId: c.get('device').id, message: __('Glossary removed: %s', id) })
    return c.json(res.manifest())
  })

  app.post('/api/tm/download', async (c) => {
    const b = (await c.req.json()) as { kind?: string; slug?: string; locale?: string }
    const kind = b.kind
    if (kind !== 'core' && kind !== 'plugin' && kind !== 'theme') throw new BadRequest(__('Invalid project kind.'))
    const locale = b.locale ?? serverSettings().locale
    if (!LOCALE_RE.test(locale)) throw new BadRequest(__('Invalid language code.'))
    if (kind !== 'core' && !SLUG_RE.test(String(b.slug ?? '').toLowerCase())) throw new BadRequest(__('Invalid slug.'))
    await res.downloadTm(kind, locale, b.slug)
    db.logEvent({ type: 'tm', deviceId: c.get('device').id, message: __('Downloaded from WordPress.org: %1$s (%2$s)', `${kind}${b.slug ? ' ' + b.slug : ''}`, locale) })
    return c.json(res.manifest())
  })

  app.post('/api/tm/sources', async (c) => {
    const b = (await c.req.json()) as { label?: unknown; locale?: unknown; units?: unknown }
    const label = String(b.label ?? '').slice(0, 120).trim()
    const locale = String(b.locale ?? 'cs')
    if (!label || !LOCALE_RE.test(locale)) throw new BadRequest(__('The name or language is missing.'))
    const units = checkUnits(b.units)
    res.storeUnits(`file-${label}`, __('File: %s', label), locale, units)
    db.logEvent({ type: 'tm', deviceId: c.get('device').id, items: units.length, message: __('File uploaded: %s', label) })
    return c.json(res.manifest())
  })

  app.post('/api/tm/contribute', async (c) => {
    const b = (await c.req.json()) as { domain?: unknown; locale?: unknown; units?: unknown }
    const domain = String(b.domain ?? '').slice(0, 80).trim()
    const locale = String(b.locale ?? 'cs')
    if (!domain || !LOCALE_RE.test(locale)) throw new BadRequest(__('The project or language is missing.'))
    const count = res.contribute(domain, locale, checkUnits(b.units))
    return c.json({ count })
  })

  app.delete('/api/tm/sources/:id', (c) => {
    const id = c.req.param('id')
    res.removeTmSource(id)
    db.logEvent({ type: 'tm', deviceId: c.get('device').id, message: __('Source removed: %s', id) })
    return c.json(res.manifest())
  })

  // ---------- Translation ----------

  app.get('/api/ollama/models', async (c) => {
    if (!config.ollamaUrl) throw new BadRequest(__('The local AI is not enabled on the server (OLLAMA_URL).'))
    return c.json(await ollamaModels(config.ollamaUrl))
  })
  app.get('/api/deepl/usage', async (c) => c.json(await cachedDeepl(true)))
  app.get('/api/deepl/glossary', async (c) => c.json(await deeplGlossaryInfo(engineConfig(), false)))
  app.post('/api/deepl/glossary', async (c) => {
    const info = await deeplGlossaryInfo(engineConfig(), true)
    db.logEvent({
      type: 'glossary',
      deviceId: c.get('device').id,
      ok: !info.state?.error,
      items: info.state?.count,
      message: info.state?.error ?? __('Glossary uploaded to DeepL')
    })
    return c.json(info)
  })

  /**
   * The response is sent as an NDJSON stream: headers at once and a "ping" every 10 s,
   * so that a long translation by the local AI does not hit the Cloudflare time limit (100 s).
   */
  app.post('/api/translate', async (c) => {
    const b = (await c.req.json()) as { engine?: MtEngine; items?: TranslateItem[]; nplurals?: number; pluralForms?: string; lang?: string; file?: string; project?: string }
    if (!b.engine || !ENGINES.includes(b.engine)) throw new BadRequest(__('Invalid translator.'))
    if (b.engine === 'ollama' && !config.ollamaUrl) throw new BadRequest(__('The local AI is not enabled on the server.'))
    if (!Array.isArray(b.items) || !b.items.length || b.items.length > 200) throw new BadRequest(__('Invalid items to translate.'))
    const items = b.items.map((it) => {
      if (typeof it?.msgid !== 'string' || typeof it.id !== 'number' || (it.current !== undefined && !(Array.isArray(it.current) && it.current.every((s) => typeof s === 'string')))) throw new BadRequest(__('Invalid item to translate.'))
      return it
    })
    const nplurals = Math.max(1, Math.min(6, Number(b.nplurals) || 1))
    const device = c.get('device')
    const cfg = engineConfig()
    const started = Date.now()
    const chars = items.reduce((a, i) => a + i.msgid.length + (i.msgid_plural?.length ?? 0), 0)
    const enc = new TextEncoder()
    const stream = new ReadableStream<Uint8Array>({
      async start(ctrl) {
        const send = (o: unknown) => ctrl.enqueue(enc.encode(JSON.stringify(o) + '\n'))
        send({ t: 'ping' })
        const timer = setInterval(() => send({ t: 'ping' }), 10000)
        try {
          const r = await translate(cfg, b.engine!, items, nplurals, String(b.pluralForms ?? ''), b.lang, typeof b.project === 'string' ? b.project : undefined)
          db.logEvent({
            type: 'translate',
            deviceId: device.id,
            engine: b.engine,
            model: modelOf(b.engine!, cfg),
            // Proofread strings are not translated ones, the monthly statistics must not count them.
            items: r.review ? 0 : items.length,
            message: r.review ? __('Proofread with AI') : undefined,
            chars: r.usage.chars ?? chars,
            inTokens: r.usage.inputTokens,
            outTokens: r.usage.outputTokens,
            costUsd: r.usage.costUsd,
            ms: Date.now() - started,
            file: b.file
          })
          if (b.engine === 'deepl') deeplCache.at = 0
          send({ t: 'result', data: r })
        } catch (e) {
          const message = e instanceof Error ? e.message : String(e)
          db.logEvent({ type: 'translate', deviceId: device.id, engine: b.engine, model: modelOf(b.engine!, cfg), items: items.length, ms: Date.now() - started, file: b.file, ok: false, message })
          send({ t: 'error', message })
        } finally {
          clearInterval(timer)
          ctrl.close()
        }
      }
    })
    return new Response(stream, { headers: { 'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-store', 'x-accel-buffering': 'no' } })
  })

  // ---------- Logs and spending ----------

  app.get('/api/logs', (c) => c.json(db.listEvents(Number(c.req.query('limit') ?? 100), c.req.query('type') || undefined)))
  app.get('/api/usage', (c) => {
    const m = c.req.query('month')
    if (m && !/^\d{4}-\d{2}$/.test(m)) throw new BadRequest(__('Invalid month.'))
    return c.json(db.usage(m || undefined))
  })
  app.post('/api/events', async (c) => {
    const list = (await c.req.json()) as ClientEvent[]
    if (!Array.isArray(list) || list.length > 1000) throw new BadRequest(__('Invalid events.'))
    for (const e of list) db.logClientEvent(c.get('device').id, e)
    return c.json({ ok: true })
  })

  app.get('/api/devices', (c) => c.json(db.listDevices()))
  app.delete('/api/devices/:id', (c) => {
    const id = Number(c.req.param('id'))
    if (id === c.get('device').id) throw new BadRequest(__('You cannot revoke this device from itself. Use another device or the server command line.'))
    return c.json({ ok: db.revokeDevice(id) })
  })

  app.notFound((c) => c.json({ error: __('Not found.') }, 404))
  return app
}
