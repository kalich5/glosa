import { AI_SERVICES, aiName, sameService } from '@shared/aiServices'
import { useEffect, useState } from 'react'
import type { DeeplUsage, ExportFormat, MtEngine, PoDocument, ResourceStatus, SecretUpdate, ServerState, Settings } from '@shared/types'
import { ServerTab } from './ServerTab'
import { GlossarySection, OwnGlossaryDialog } from './Glossaries'
import { UpdateSection } from './Updates'
import { api, dateTime, errMsg, files, num, ollamaOff, strings, usd } from '../util'
import { Icon } from '../icons'
import { __, N_, UI_LANGUAGES } from '@shared/i18n'
import { rich } from '../rich'

const EFFORT = { low: N_('low'), medium: N_('medium'), high: N_('high') } as const

export function Modal({
  title,
  eyebrow,
  sub,
  onClose,
  children,
  footer,
  wide,
  closeDisabled
}: {
  title: string
  eyebrow?: string
  sub?: React.ReactNode
  onClose: () => void
  children: React.ReactNode
  footer?: React.ReactNode
  wide?: boolean
  closeDisabled?: boolean
}) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === 'Escape' && !closeDisabled && onClose()
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [onClose, closeDisabled])
  return (
    <div className="modal-bg" onMouseDown={(e) => e.target === e.currentTarget && !closeDisabled && onClose()}>
      <div className={`modal ${wide ? 'wide' : ''}`} role="dialog" aria-label={title}>
        <div className="modal-head">
          <div className="ttl">
            {eyebrow && <div className="eyebrow">{eyebrow}</div>}
            <h2>{title}</h2>
            {sub && <div className="sub">{sub}</div>}
          </div>
          <button className="btn icon" aria-label={__('Close')} onClick={onClose} disabled={closeDisabled}>
            <Icon name="close" />
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  )
}

export const THEMES: [Settings['theme'], string][] = [
  ['system', N_('Follow the system')],
  ['light', N_('Light')],
  ['dark', N_('Dark')]
]
const THRESHOLDS: [number, string][] = [
  [100, '100 %'],
  [95, '95 %'],
  [90, '90 %'],
  [85, '85 %'],
  [0, N_('Off')]
]

// ---------------- Settings ----------------

export function SettingsDialog({
  settings,
  onClose,
  onSaved,
  dirty = false
}: {
  settings: Settings
  onClose: () => void
  onSaved: (s: Settings) => void
  dirty?: boolean
}) {
  const [s, setS] = useState(settings)
  const [sec, setSec] = useState<SecretUpdate>({})
  const [err, setErr] = useState('')
  const [deepl, setDeepl] = useState<DeeplUsage | string | null>(null)
  const [models, setModels] = useState<string[] | null>(null)
  const [modelsErr, setModelsErr] = useState('')
  const upd = (p: Partial<Settings>) => setS({ ...s, ...p })
  const server = s.mode === 'server'
  const service = AI_SERVICES.find((x) => x.url === s.openaiUrl)
  // Requests go to the server only after the "My server" mode is saved.
  const serverSaved = settings.mode === 'server'
  const [testing, setTesting] = useState(false)
  const [testRes, setTestRes] = useState<{ ok: boolean; text: string } | null>(null)

  const testConn = async () => {
    setTesting(true)
    setTestRes(null)
    try {
      const r = await api().serverTest({
        serverUrl: s.serverUrl,
        serverLanUrl: s.serverLanUrl,
        deviceKey: sec.deviceKey,
        cfAccessClientId: sec.cfAccessClientId,
        cfAccessClientSecret: sec.cfAccessClientSecret
      })
      setTestRes({
        ok: true,
        text:
          __('Connected %1$s · device “%2$s” · server %3$s', r.via === 'lan' ? __('over the home network') : __('over Cloudflare'), r.device, r.version) +
          (r.lanError ? __(' · home network does not work: %s', r.lanError) : '')
      })
    } catch (e) {
      setTestRes({ ok: false, text: errMsg(e) })
    } finally {
      setTesting(false)
    }
  }

  const onServer = (isSet: boolean, env: string) => (
    <div className="field">
      <span>{__('API key')}</span>
      <div>
        {isSet ? <span className="badge green">{__('Stored on the server')}</span> : <span className="badge gray">{__('Missing on the server')}</span>}{' '}
        <small>{isSet ? __('The key is only in the .env file on the server, it is never sent to the app.') : __('Add %s to the .env file on the server and restart the container.', env)}</small>
      </div>
    </div>
  )

  useEffect(() => {
    if (settings.deeplKeySet) api().deeplUsage().then(setDeepl, (e) => setDeepl(errMsg(e)))
  }, [settings.deeplKeySet])

  const loadModels = async () => {
    setModelsErr('')
    try {
      const m = await api().ollamaModels(s.ollamaUrl)
      setModels(m)
      if (!m.length) setModelsErr(__('Ollama is running, but no model is downloaded. See the instructions below.'))
      else if (!s.ollamaModel) upd({ ollamaModel: m[0] })
    } catch (e) {
      setModels(null)
      setModelsErr(errMsg(e))
    }
  }

  const keyField = (label: string, name: keyof SecretUpdate, isSet: boolean, help: string) => (
    <label className="field">
      <span>{label}</span>
      <div className="key-row">
        <input
          type="password"
          placeholder={isSet ? __('•••••••• (saved – enter a new one to change it)') : __('Not filled in')}
          value={sec[name] ?? ''}
          onChange={(e) => setSec({ ...sec, [name]: e.target.value })}
        />
        {isSet && (
          <button type="button" className="btn" onClick={() => setSec({ ...sec, [name]: '' })} title={__('Delete the saved key')}>
            {__('Delete')}
          </button>
        )}
      </div>
      <small>{help}</small>
    </label>
  )

  const save = async () => {
    try {
      const clean: SecretUpdate = {}
      for (const [k, v] of Object.entries(sec)) if (v !== undefined) clean[k as keyof SecretUpdate] = v
      onSaved(await api().saveSettings(s, clean))
      onClose()
    } catch (e) {
      setErr(errMsg(e))
    }
  }

  return (
    <Modal
      title={__('Settings')}
      wide
      onClose={onClose}
      footer={
        <>
          {err && <div className="error-box">{err}</div>}
          <span className="spacer" />
          <button className="btn" onClick={onClose}>
            {__('Cancel')}
          </button>
          <button className="btn primary" onClick={save}>
            {__('Save settings')}
          </button>
        </>
      }
    >
      <div className="settings-section first">
        <h3>{__('Connection')}</h3>
        <div className="seg" role="radiogroup" aria-label={__('Where the translators run')}>
          <button role="radio" aria-checked={!server} className={!server ? 'on' : ''} onClick={() => upd({ mode: 'local' })}>
            <b>{__('This computer only')}</b>
            <small>{__('Keys and data are here')}</small>
          </button>
          <button role="radio" aria-checked={server} className={server ? 'on' : ''} onClick={() => upd({ mode: 'server' })}>
            <b>{__('My server')}</b>
            <small>{__('Translators, glossary and logs on the server')}</small>
          </button>
        </div>
        {server && (
          <>
            <div className="grid2">
              <label className="field">
                <span>{__('Server address (Cloudflare)')}</span>
                <input placeholder="https://glosa.vase-domena.cz" value={s.serverUrl} onChange={(e) => upd({ serverUrl: e.target.value.trim() })} />
              </label>
              <label className="field">
                <span>{__('Address in the home network (optional)')}</span>
                <input placeholder="http://192.168.1.10:8788" value={s.serverLanUrl} onChange={(e) => upd({ serverLanUrl: e.target.value.trim() })} />
                <small>{__('Used directly at home, over Cloudflare elsewhere.')}</small>
              </label>
            </div>
            {keyField(__('Device key'), 'deviceKey', s.deviceKeySet, __('Create it on the server: docker compose exec glosa node server.js device add "Computer name"'))}
            <div className="grid2">
              {keyField('Cloudflare Access – Client ID', 'cfAccessClientId', s.cfAccessSet, __('From the service token (Zero Trust → Access → Service Auth).'))}
              {keyField('Cloudflare Access – Client Secret', 'cfAccessClientSecret', s.cfAccessSet, __('Shown only once, when the token is created.'))}
            </div>
            <div className="row">
              <button className="btn" disabled={testing || (!s.serverUrl && !s.serverLanUrl)} onClick={testConn}>
                {testing ? __('Testing…') : __('Test connection')}
              </button>
              {testRes && <span className={testRes.ok ? 'ok-text' : 'err-text'}>{testRes.text}</span>}
            </div>
            {!serverSaved && <small className="muted">{__('After saving, the app downloads the glossary and memory from the server, and translator settings will be saved there.')}</small>}
          </>
        )}
      </div>

      <div className="grid2">
        <label className="field">
          <span>{__('Language (code on translate.wordpress.org)')}</span>
          <input value={s.locale} onChange={(e) => upd({ locale: e.target.value.trim() })} />
          <small>{__('E.g. cs, sk, de, pt-br. Applies to the glossary and new translations.')}</small>
        </label>
        <label className="field">
          <span>{__('Language name for AI')}</span>
          <input value={s.targetLanguageName} onChange={(e) => upd({ targetLanguageName: e.target.value })} />
        </label>
      </div>

      {!(server && serverSaved && !s.serverOllama) && (
      <div className="settings-section">
        <h3>
          {__('Local AI (Ollama)')}{' '}<span className="badge green">{__('Free')}</span>
          {!server && <span className="muted" style={{ fontWeight: 400, fontSize: 13 }}>{__('optional – requires a powerful computer with a graphics card')}</span>}
        </h3>
        <div className="grid2">
          {server ? (
            <div className="field">
              <span>Ollama</span>
              <small>{rich('It runs on a computer with a graphics card; the server connects to it using the address <1>OLLAMA_URL</1> in the file <2>deploy/.env</2>.', [(c) => <code>{c}</code>, (c) => <code>{c}</code>])}</small>
            </div>
          ) : (
            <label className="field">
              <span>{__('Ollama address')}</span>
              <input value={s.ollamaUrl} onChange={(e) => upd({ ollamaUrl: e.target.value.trim() })} />
            </label>
          )}
          <label className="field">
            <span>{__('Model')}</span>
            <div className="key-row">
              {models && models.length > 0 ? (
                <select value={s.ollamaModel} onChange={(e) => upd({ ollamaModel: e.target.value })}>
                  {!models.includes(s.ollamaModel) && <option value={s.ollamaModel}>{s.ollamaModel || __('— select —')}</option>}
                  {models.map((m) => (
                    <option key={m}>{m}</option>
                  ))}
                </select>
              ) : (
                <input placeholder={__('e.g. gemma3:27b')} value={s.ollamaModel} onChange={(e) => upd({ ollamaModel: e.target.value.trim() })} />
              )}
              <button type="button" className="btn" onClick={loadModels} disabled={server !== serverSaved} title={server !== serverSaved ? __('Save the connection settings first') : undefined}>
                {__('Load models')}
              </button>
            </div>
          </label>
        </div>
        {modelsErr && <div className="error-box">{modelsErr}</div>}
        <label className="field">
          <span>{__('Batch size for the local AI (strings per request)')}</span>
          <input type="number" min={1} max={50} value={s.ollamaBatchSize} onChange={(e) => upd({ ollamaBatchSize: Math.max(1, Number(e.target.value) || 1) })} />
        </label>
        <details className="help">
          <summary>{__('How to set up the local AI')}</summary>
          {server ? (
            <ol>
              <li>
                {rich('On the computer with Ollama, download a model, e.g. <1>ollama pull gemma3:27b</1>. The server has the address of that computer in <2>OLLAMA_URL</2> (see deploy/README.md).', [(c) => <code>{c}</code>, (c) => <code>{c}</code>])}
              </li>
              <li>{__('Click “Load models” and select the downloaded model – the choice is saved on the server and applies to all your computers.')}</li>
            </ol>
          ) : (
          <ol>
            <li>{__('Download and install Ollama from ollama.com.')}</li>
            <li>
              {rich('Download a model on the command line, e.g. <1>ollama pull gemma3:27b</1>. With 128 GB of RAM you can run larger models too (e.g. <2>llama3.3:70b</2>); a larger model = better translations, but slower.', [(c) => <code>{c}</code>, (c) => <code>{c}</code>])}
            </li>
            <li>{__('Click “Load models” and select the downloaded model.')}</li>
          </ol>
          )}
        </details>
      </div>
      )}

      <div className="settings-section">
        <h3>
          DeepL <span className="badge green">Free</span>
        </h3>
        {server
          ? onServer(s.deeplKeySet, 'DEEPL_API_KEY')
          : keyField(__('DeepL API key'), 'deeplKey', s.deeplKeySet, __('A key ending with “:fx” is automatically used with the free API (500,000 characters per month).'))}
        {deepl &&
          (typeof deepl === 'string' ? (
            <div className="error-box">{deepl}</div>
          ) : (
            <div className="field">
              <div className="bar">
                <div className="g" style={{ width: `${Math.min(100, (deepl.count / deepl.limit) * 100)}%` }} />
              </div>
              <small>
                {rich('Used %1$s of %2$s characters this month · <1>%3$s</1> left', [(c) => <b>{c}</b>], num(deepl.count), num(deepl.limit), num(deepl.limit - deepl.count))}
              </small>
            </div>
          ))}
        <label className="field">
          <span>{__('Formality')}</span>
          <select value={s.deeplFormality} onChange={(e) => upd({ deeplFormality: e.target.value as Settings['deeplFormality'] })}>
            <option value="default">{__('Default')}</option>
            <option value="prefer_more">{__('Rather formal')}</option>
            <option value="prefer_less">{__('Rather informal')}</option>
          </select>
        </label>
        <label className="field check">
          <input type="checkbox" checked={s.deeplGlossary} onChange={(e) => upd({ deeplGlossary: e.target.checked })} />
          <span>{__('Use the custom glossary and built-in terminology in DeepL (they are uploaded to your DeepL account)')}</span>
        </label>
        {s.deeplGlossary && (
          <label className="field check">
            <input type="checkbox" checked={s.deeplGlossaryWporg} onChange={(e) => upd({ deeplGlossaryWporg: e.target.checked })} />
            <span>{__('Also add terms from the WordPress.org glossary (DeepL then always takes the first translation variant)')}</span>
          </label>
        )}
      </div>

      <div className="settings-section">
        <h3>
          Claude {server && s.claudeSubscription ? <span className="badge green">{__('Subscription')}</span> : <span className="badge amber">{__('Paid API')}</span>}
        </h3>
        {server ? (
          s.claudeSubscription ? (
            <div className="field">
              <span>{__('Sign-in')}</span>
              <div>
                <span className="badge green">{__('Subscription via Claude Code')}</span>{' '}
                <small>{__('The server uses the token from “claude setup-token”; translations count towards the limits of your Claude subscription.')}</small>
              </div>
            </div>
          ) : (
            onServer(s.anthropicKeySet, __('CLAUDE_CODE_OAUTH_TOKEN (subscription) or ANTHROPIC_API_KEY'))
          )
        ) : (
          <>
            {keyField(
              __('Anthropic API key'),
              'anthropicKey',
              s.anthropicKeySet,
              __('Get it at platform.claude.com → API Keys. The API is paid separately, the claude.ai subscription (Pro/Max) does not cover it.')
            )}
            <label className="field check">
              <input type="checkbox" checked={s.claudeUseSystemAuth} onChange={(e) => upd({ claudeUseSystemAuth: e.target.checked })} />
              <span>{__('Without a key, use the sign-in from the “ant auth login” command or the ANTHROPIC_API_KEY variable')}</span>
            </label>
          </>
        )}
        <div className="grid2">
          <label className="field">
            <span>{__('Model')}</span>
            <input value={s.claudeModel} onChange={(e) => upd({ claudeModel: e.target.value.trim() })} />
            <small>{__('The default is claude-opus-5-5; claude-sonnet-5-5 or claude-haiku-5-5 are cheaper.')}</small>
          </label>
          <label className="field">
            <span>{__('Effort')}</span>
            <select value={s.claudeEffort} onChange={(e) => upd({ claudeEffort: e.target.value as Settings['claudeEffort'] })}>
              <option value="low">{__('Low – fast and cheap')}</option>
              <option value="medium">{__('Medium')}</option>
              <option value="high">{__('High – most careful')}</option>
            </select>
          </label>
        </div>
      </div>

      {!(server && serverSaved && !s.openaiKeySet) && (
      <div className="settings-section">
        <h3>
          {__('OpenAI, Gemini and other AI')}{' '}<span className="badge amber">{__('Your own key')}</span>
        </h3>
        {!server && (
          <div className="grid2">
            <label className="field">
              <span>{__('Service')}</span>
              <select
                aria-label={__('Service')}
                value={service?.url ?? ''}
                onChange={(e) => {
                  upd({ openaiUrl: e.target.value, openaiModel: '' })
                  setSec({ ...sec, openaiKey: undefined })
                }}
              >
                {AI_SERVICES.map((x) => (
                  <option key={x.url} value={x.url}>
                    {x.name}
                  </option>
                ))}
                <option value="">{__('Other (custom address)')}</option>
              </select>
            </label>
            {!service && (
              <label className="field">
                <span>{__('Service address')}</span>
                <input placeholder={__('e.g. http://localhost:1234/v1')} value={s.openaiUrl} onChange={(e) => upd({ openaiUrl: e.target.value.trim() })} />
                <small>{__('A service with an OpenAI-like interface, such as LM Studio. If it does not need a key, enter anything.')}</small>
              </label>
            )}
          </div>
        )}
        <div className="grid2">
          {server
            ? onServer(s.openaiKeySet, 'OPENAI_API_KEY')
            : keyField(
                __('%s API key', aiName(s.openaiUrl)),
                'openaiKey',
                s.openaiKeySet && sameService(s.openaiUrl, settings.openaiUrl),
                service ? __('Get it at %s. The key is sent only to this service.', service.site) : __('The key is sent only to this address.')
              )}
          <label className="field">
            <span>{__('Model')}</span>
            <input aria-label={__('AI service model')} placeholder={__('exact model name')} value={s.openaiModel} onChange={(e) => upd({ openaiModel: e.target.value.trim() })} />
            <small>{__('You can find the model name in the documentation of the service.')}</small>
          </label>
        </div>
      </div>

      )}

      <div className="settings-section">
        <h3>{__('Translation style for AI')}</h3>
        <label className="field">
          <textarea rows={7} value={s.stylePrompt} onChange={(e) => upd({ stylePrompt: e.target.value })} />
          <small>{__('Your style rules (formal/informal address, typography, established phrases…).')}</small>
        </label>
      </div>

      <div className="settings-section">
        <h3>{__('Working with files')}</h3>
        <div className="grid2">
          <label className="field">
            <span>{__('Batch size for DeepL, Claude and other AI')}</span>
            <input type="number" min={1} max={100} value={s.batchSize} onChange={(e) => upd({ batchSize: Math.max(1, Number(e.target.value) || 1) })} />
          </label>
          <label className="field">
            <span>{__('Saving mode: use memory matches from')}</span>
            <select value={s.tmThreshold} onChange={(e) => upd({ tmThreshold: Number(e.target.value) })}>
              {THRESHOLDS.map(([v, l]) => (
                <option key={v} value={v}>
                  {__(l)}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="field check">
          <input type="checkbox" checked={s.compileMoOnSave} onChange={(e) => upd({ compileMoOnSave: e.target.checked })} />
          <span>{__('Also create a .mo file when saving')}</span>
        </label>
      </div>

      <div className="settings-section">
        <h3>{__('Appearance')}</h3>
        <div className="seg three" role="radiogroup" aria-label={__('Appearance')}>
          {THEMES.map(([v, l]) => (
            <button key={v} type="button" role="radio" aria-checked={s.theme === v} className={s.theme === v ? 'on' : ''} onClick={() => upd({ theme: v })}>
              {__(l)}
            </button>
          ))}
        </div>
        <label className="field">
          <span>{__('Interface language')}</span>
          <select value={s.uiLanguage} onChange={(e) => upd({ uiLanguage: e.target.value })}>
            <option value="system">{__('Follow the system')}</option>
            {UI_LANGUAGES.map((l) => (
              <option key={l.code} value={l.code}>
                {l.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <UpdateSection dirty={dirty} auto={s.autoUpdate} onAuto={(autoUpdate) => upd({ autoUpdate })} />
    </Modal>
  )
}

// ---------------- Resources and AI (page) ----------------

export function ResourcesPage({
  locale,
  settings,
  deepl,
  monthUsd,
  onChanged,
  onOpenSettings,
  serverState,
  initialTab
}: {
  locale: string
  settings: Settings | null
  deepl: DeeplUsage | null
  monthUsd: number
  onChanged: (r: ResourceStatus) => void
  onOpenSettings: () => void
  serverState: ServerState | null
  initialTab?: 'data' | 'ai' | 'server'
}) {
  const server = settings?.mode === 'server'
  const [tab, setTab] = useState<'data' | 'ai' | 'server'>(initialTab === 'server' && !server ? 'data' : (initialTab ?? 'data'))
  useEffect(() => {
    if (initialTab) setTab(initialTab === 'server' && !server ? 'data' : initialTab)
  }, [initialTab, server])
  const [st, setSt] = useState<ResourceStatus | null>(null)
  const [busy, setBusy] = useState('')
  const [err, setErr] = useState('')
  const [slug, setSlug] = useState('')
  const [kind, setKind] = useState<'plugin' | 'theme'>('plugin')
  const [ollama, setOllama] = useState<'checking' | 'up' | 'down'>('checking')
  const [ownOpen, setOwnOpen] = useState(false)

  useEffect(() => {
    api().resourceStatus().then(setSt)
  }, [])
  useEffect(() => {
    if (tab !== 'ai' || !settings) return
    setOllama('checking')
    api()
      .ollamaModels(settings.ollamaUrl)
      .then(
        () => setOllama('up'),
        () => setOllama('down')
      )
  }, [tab, settings?.ollamaUrl])

  const run = async (label: string, fn: () => Promise<ResourceStatus>) => {
    setBusy(label)
    setErr('')
    try {
      const r = await fn()
      setSt(r)
      onChanged(r)
    } catch (e) {
      setErr(errMsg(e))
    } finally {
      setBusy('')
    }
  }
  const fmt = (d: string | null) => (d ? dateTime(d) : __('never'))
  const tmTotal = st?.tmSources.reduce((a, s) => a + s.count, 0) ?? 0
  const kindOf = (id: string) =>
    id === 'wp-core' || id.startsWith('core') ? [__('Core'), ''] : id.startsWith('theme') ? [__('Theme'), ''] : id.startsWith('plugin') ? [__('Plugin'), ''] : [__('Custom'), 'own']

  return (
    <div className="page">
      <div className="page-head">
        <div style={{ flex: 1 }}>
          <h1>{__('Resources and AI')}</h1>
          <div className="sub">
            {server
              ? __('The glossary, memory, translators and logs are on your server. The app keeps a local copy, so it also works offline.')
              : __('Where Glosa takes translation suggestions from. Everything is stored on your computer.')}
          </div>
        </div>
        <div className="tabs" role="tablist">
          <button role="tab" className={tab === 'data' ? 'on' : ''} onClick={() => setTab('data')}>
            {__('Glossary and memory')}
          </button>
          <button role="tab" className={tab === 'ai' ? 'on' : ''} onClick={() => setTab('ai')}>
            {__('Translators')}
          </button>
          {server && (
            <button role="tab" className={tab === 'server' ? 'on' : ''} onClick={() => setTab('server')}>
              {__('Server')}
            </button>
          )}
        </div>
      </div>

      {err && <div className="error-box">{err}</div>}

      {ownOpen && (
        <OwnGlossaryDialog
          settings={settings}
          onClose={() => setOwnOpen(false)}
          onSaved={(r) => {
            setSt(r)
            onChanged(r)
          }}
        />
      )}

      {tab === 'server' && (
        <ServerTab
          state={serverState}
          onSynced={(r) => {
            setSt(r)
            onChanged(r)
          }}
        />
      )}

      {tab === 'data' && (
        <>
          <GlossarySection st={st} locale={locale} busy={busy} run={run} onEditOwn={() => setOwnOpen(true)} />
          <div>
            <section className="panel">
              <h2>{__('Add translations to the memory')}</h2>
              <div className="row">
                <button className="btn" style={{ flex: 1 }} disabled={!!busy} onClick={() => run('core', () => api().downloadTm('core'))}>
                  {busy === 'core' ? __('Downloading core…') : __('WordPress core')}
                </button>
                <button className="btn" style={{ flex: 1 }} disabled={!!busy} onClick={() => run('file', () => api().importTmFile())}>
                  {__('Your own .po / .mo…')}
                </button>
              </div>
              <div className="inline">
                <select value={kind} onChange={(e) => setKind(e.target.value as 'plugin' | 'theme')} style={{ width: 110 }}>
                  <option value="plugin">{__('Plugin')}</option>
                  <option value="theme">{__('Theme')}</option>
                </select>
                <input
                  className="mono"
                  placeholder={__('slug, e.g. contact-form-7')}
                  value={slug}
                  onChange={(e) => setSlug(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && slug.trim() && run('slug', () => api().downloadTm(kind, slug.trim()))}
                />
                <button className="btn primary" disabled={!!busy || !slug.trim()} onClick={() => run('slug', () => api().downloadTm(kind, slug.trim()))}>
                  {busy === 'slug' ? __('Downloading…') : __('Download')}
                </button>
              </div>
              <div className="muted">{__('Approved translations from translate.wordpress.org – they are offered as matches and serve as a style example for AI.')}</div>
            </section>
          </div>
          <section className="panel" style={{ gap: 0 }}>
            <h2 style={{ marginBottom: 10 }}>{__('Translation memory · %s', strings(tmTotal))}</h2>
            {st?.tmSources.map((s) => {
              const [k, cls] = kindOf(s.id)
              return (
                <div key={s.id} className="tm-row">
                  <span className={`kind ${cls}`}>{k}</span>
                  <span className="name">{s.label}</span>
                  <span className="num">{strings(s.count)}</span>
                  <span className="date">{fmt(s.updatedAt)}</span>
                  <button className="btn icon sm" aria-label={__('Remove')} title={__('Remove')} disabled={!!busy} onClick={() => run('rm', () => api().removeTmSource(s.id))}>
                    <Icon name="trash" size={15} />
                  </button>
                </div>
              )
            })}
            {st && st.tmSources.length === 0 && <div className="muted tm-row">{__('Nothing yet. Start by downloading the WordPress core.')}</div>}
          </section>
        </>
      )}

      {tab === 'ai' && settings && (
        <>
          <div className={ollamaOff(settings) ? 'grid2' : 'grid3'}>
            {!ollamaOff(settings) && (
            <section className="panel">
              <div className="row">
                <h2 style={{ flex: 1 }}>{__('Local AI')}</h2>
                {ollama === 'up' && settings.ollamaModel ? (
                  <span className="badge green">{__('Running')}</span>
                ) : ollama === 'checking' ? (
                  <span className="badge gray">{__('Checking…')}</span>
                ) : (
                  <span className="badge gray">{ollama === 'up' ? __('No model') : __('Not running')}</span>
                )}
              </div>
              <div className="muted">{__('Ollama · %s · free, data does not leave the computer', settings.ollamaUrl.replace(/^https?:\/\//, ''))}</div>
              <div className="big-num" style={{ fontSize: 20 }}>
                <span className="mono">{settings.ollamaModel || '—'}</span>
              </div>
              {ollama === 'down' && <div className="muted">{__('Start Ollama, or install it from ollama.com.')}</div>}
            </section>
            )}
            <section className="panel">
              <div className="row">
                <h2 style={{ flex: 1 }}>DeepL</h2>
                <span className={`badge ${settings.deeplKeySet ? 'green' : 'gray'}`}>{settings.deeplKeySet ? 'Free' : __('No key')}</span>
              </div>
              {deepl ? (
                <>
                  <div className="big-num">
                    {num(deepl.limit - deepl.count)} <small>{__('characters left')}</small>
                  </div>
                  <div className="bar">
                    <div className="g" style={{ width: `${Math.min(100, (deepl.count / deepl.limit) * 100)}%` }} />
                  </div>
                  <div className="muted">
                    {__('Used %1$s of %2$s this month', num(deepl.count), num(deepl.limit))}
                  </div>
                </>
              ) : (
                <div className="muted">{settings.deeplKeySet ? __('Could not load the limit status.') : __('Enter the key from your DeepL API Free account in Settings.')}</div>
              )}
            </section>
            <section className="panel">
              <div className="row">
                <h2 style={{ flex: 1 }}>Claude</h2>
                {settings.claudeSubscription ? (
                  <span className="badge green">{__('Subscription')}</span>
                ) : (
                  <span className={`badge ${settings.anthropicKeySet || settings.claudeUseSystemAuth ? 'amber' : 'gray'}`}>
                    {settings.anthropicKeySet || settings.claudeUseSystemAuth ? __('Paid API') : __('No key')}
                  </span>
                )}
              </div>
              <div className="muted mono">
                {__('%1$s · effort %2$s', settings.claudeModel, __(EFFORT[settings.claudeEffort]))}
              </div>
              {settings.claudeSubscription ? (
                <div className="muted">{__('Claude Code on the server translates with your Claude subscription. You pay only for the subscription; batches count towards its limits.')}</div>
              ) : (
                <>
                  <div className="big-num">
                    {usd(monthUsd)} <small>{__('this month in Glosa')}</small>
                  </div>
                  <div className="muted">
                    {settings.mode === 'server'
                      ? __('Add CLAUDE_CODE_OAUTH_TOKEN (subscription) or ANTHROPIC_API_KEY (paid API) on the server.')
                      : __('The claude.ai subscription does not cover the API – you need a key from platform.claude.com or the “ant auth login” sign-in. To use your subscription, switch to the “My server” mode.')}
                  </div>
                </>
              )}
            </section>
          </div>
          <section className="panel">
            <div className="row">
              <h2 style={{ flex: 1 }}>{__('Translation style for AI')}</h2>
              <button className="btn sm" onClick={onOpenSettings}>
                {__('Edit in Settings')}
              </button>
            </div>
            <div className="box" style={{ whiteSpace: 'pre-wrap', color: 'var(--soft)', lineHeight: 1.6, fontSize: 13.5 }}>
              {settings.stylePrompt}
            </div>
          </section>
        </>
      )}
    </div>
  )
}

// ---------------- Batch translation ----------------

export interface BatchOptions {
  engine: MtEngine
  includeFuzzy: boolean
  /** 0 = do not use the translation memory */
  tmThreshold: number
  markFuzzy: boolean
}

export interface BatchEstimate {
  chars: (includeFuzzy: boolean) => number
  claudeCost: (chars: number) => number | undefined
  deeplLeft: number | null
}

export function BatchDialog({
  fileName,
  counts,
  engines,
  settings,
  monthUsd,
  estimate,
  defaultThreshold,
  progress,
  error,
  onStart,
  onCancel,
  onClose,
  onOpenSettings
}: {
  fileName: string
  counts: { untranslated: number; fuzzy: number }
  engines: { id: MtEngine; label: string; enabled: boolean }[]
  settings: Settings | null
  monthUsd: number
  estimate: BatchEstimate | null
  defaultThreshold: number
  progress: { done: number; total: number; tm: number; usd: number } | null
  error: string
  onStart: (o: BatchOptions) => void
  onCancel: () => void
  onClose: () => void
  onOpenSettings: () => void
}) {
  const order: MtEngine[] = ['ollama', 'deepl', 'claude', 'openai']
  const shown = order.filter((id) => engines.some((e) => e.id === id))
  const firstEnabled = shown.find((id) => engines.find((e) => e.id === id)?.enabled) ?? shown[0]
  const [o, setO] = useState<BatchOptions>({ engine: firstEnabled, includeFuzzy: false, tmThreshold: defaultThreshold, markFuzzy: true })
  const running = progress !== null && progress.done < progress.total && !error
  const finished = progress !== null && !running
  const total = counts.untranslated + (o.includeFuzzy ? counts.fuzzy : 0)
  const chars = estimate?.chars(o.includeFuzzy) ?? 0
  const deeplLeft = estimate?.deeplLeft ?? null

  const info: Record<MtEngine, { model: string; cost: string; tag: string; tagCls: string; meter?: number }> = {
    ollama: { model: `Ollama · ${settings?.ollamaModel || __('no model selected')}`, cost: __('Free, runs on your computer'), tag: __('Free'), tagCls: 'green', meter: 100 },
    deepl: {
      model: 'DeepL API',
      cost: deeplLeft != null ? __('%s characters remaining', num(deeplLeft)) : __('Free limit of 500,000 characters/month'),
      tag: 'Free',
      tagCls: 'green',
      meter: estimate && deeplLeft != null ? Math.max(0, (deeplLeft / 500000) * 100) : undefined
    },
    claude: settings?.claudeSubscription
      ? { model: __('%1$s · effort %2$s', settings.claudeModel, __(EFFORT[settings.claudeEffort])), cost: __('Claude Code with a subscription'), tag: __('Subscription'), tagCls: 'green' }
      : { model: __('%1$s · effort %2$s', settings?.claudeModel ?? '', settings ? __(EFFORT[settings.claudeEffort]) : ''), cost: __('This month %s', usd(monthUsd)), tag: __('Paid'), tagCls: 'amber' },
    openai: { model: settings?.openaiModel ?? '', cost: __('According to %s pricing', aiName(settings?.openaiUrl)), tag: __('Paid'), tagCls: 'amber' }
  }

  let estimateText: React.ReactNode
  if (o.engine === 'ollama') estimateText = __('Free')
  else if (o.engine === 'deepl')
    estimateText =
      deeplLeft != null && chars > deeplLeft ? (
        <span className="warn">{__('Needs up to %1$s characters, only %2$s left', num(chars), num(deeplLeft))}</span>
      ) : (
        __('Uses up to %s characters', num(chars))
      )
  else if (o.engine === 'claude' && settings?.claudeSubscription) estimateText = __('Included in the subscription')
  else if (o.engine === 'claude') {
    const c = estimate?.claudeCost(chars)
    estimateText = c !== undefined ? __('At most about %s', usd(c)) : __('According to Anthropic pricing')
  } else estimateText = __('According to %s pricing', aiName(settings?.openaiUrl))

  const pct = progress ? (progress.total ? Math.round((progress.done / progress.total) * 100) : 100) : 0

  return (
    <Modal
      title={progress ? (finished && !error ? __('Done') : __('Translating…')) : __('Translate %s', strings(total))}
      sub={__('%1$s · %2$s characters · machine translations will be marked for review', fileName, num(chars))}
      wide
      onClose={running ? onCancel : onClose}
      footer={
        <>
          <span className="muted">{__('The glossary and similar translations are sent with every batch.')}</span>
          <span className="spacer" />
          {!progress && (
            <>
              <button className="btn" onClick={onClose}>
                {__('Cancel')}
              </button>
              <button className="btn primary lg" disabled={!total || !engines.find((e) => e.id === o.engine)?.enabled} onClick={() => onStart(o)}>
                {__('Start translation')}
              </button>
            </>
          )}
          {running && (
            <button className="btn lg" onClick={onCancel}>
              {__('Stop')}
            </button>
          )}
          {finished && (
            <button className="btn primary lg" onClick={onClose}>
              {__('Review the results')}
            </button>
          )}
        </>
      }
    >
      {!progress && (
        <>
          <div className="cards" role="radiogroup" aria-label={__('Translator')}>
            {shown.map((id) => {
              const e = engines.find((x) => x.id === id)!
              const i = info[id]
              return (
                <button
                  key={id}
                  role="radio"
                  aria-checked={o.engine === id}
                  className={`card-btn ${o.engine === id ? 'on' : ''}`}
                  disabled={!e.enabled}
                  onClick={() => setO({ ...o, engine: id })}
                  title={e.enabled ? '' : __('Not set up – see Settings')}
                >
                  <span className="top">
                    <span className="name">{e.label}</span>
                    <span className={`badge ${e.enabled ? i.tagCls : 'gray'}`}>{e.enabled ? i.tag : __('Not set up')}</span>
                  </span>
                  <span className="model">{i.model}</span>
                  <span className="cost">{i.cost}</span>
                  {i.meter !== undefined && (
                    <span className="bar" style={{ height: 4 }}>
                      <div className="g" style={{ width: `${i.meter}%` }} />
                    </span>
                  )}
                </button>
              )
            })}
          </div>
          {!engines.some((e) => e.enabled) && (
            <div className="box">
              {__('No translator is set up.')}{' '}
              <button className="link" onClick={onOpenSettings}>
                {__('Open Settings')}
              </button>
            </div>
          )}
          <div className="grid2">
            <div className="box">
              <span className="h">{__('Saving mode')}</span>
              <span className="muted">{__('First use the free translation memory from a match of')}</span>
              <div className="filters">
                {THRESHOLDS.map(([v, l]) => (
                  <button key={v} className={`chip ${o.tmThreshold === v ? 'on' : ''}`} onClick={() => setO({ ...o, tmThreshold: v })}>
                    {__(l)}
                  </button>
                ))}
              </div>
              <small className="muted">{__('Matches below 100% will be marked for review.')}</small>
            </div>
            <div className="box">
              <span className="h">{__('Estimate')}</span>
              <span className="muted">
                {__('%1$s via %2$s', strings(total), engines.find((e) => e.id === o.engine)?.label)}
                {o.tmThreshold > 0 ? __(', minus the matches from memory') : ''}
              </span>
              <span style={{ fontSize: 18, fontWeight: 600 }}>{estimateText}</span>
            </div>
          </div>
          <label className="field check">
            <input type="checkbox" checked={o.includeFuzzy} onChange={(e) => setO({ ...o, includeFuzzy: e.target.checked })} />
            <span>{__('Also translate strings that need review again (%s)', counts.fuzzy)}</span>
          </label>
          <label className="field check">
            <input type="checkbox" checked={o.markFuzzy} onChange={(e) => setO({ ...o, markFuzzy: e.target.checked })} />
            <span>{__('Mark machine translations for review')}</span>
          </label>
        </>
      )}
      {progress && (
        <div className="box">
          <div className="row" style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span>
              {finished && !error ? __('Translated %s', strings(progress.done)) : __('Translating %1$s / %2$s…', progress.done, progress.total)}
              {progress.tm > 0 && __(' · %s free from memory', progress.tm)}
            </span>
            <span className="muted">{progress.usd > 0 ? __('spent ~$%s', progress.usd.toFixed(3)) : o.engine === 'ollama' ? __('free') : ''}</span>
          </div>
          <div className="bar" style={{ height: 8 }}>
            <div className={finished && !error ? 'g' : 'x'} style={{ width: `${pct}%` }} />
          </div>
        </div>
      )}
      {error && <div className="error-box">{error}</div>}
    </Modal>
  )
}

// ---------------- Export ----------------

const FORMATS: { k: ExportFormat; ext: string; name: string; hint: string }[] = [
  { k: 'po', ext: '.po', name: 'Gettext PO', hint: N_('Source translation – Poedit, Loco Translate, GlotPress, further editing') },
  { k: 'mo', ext: '.mo', name: 'Gettext MO', hint: N_('Compiled file read by WordPress and other PHP apps') },
  { k: 'php', ext: '.l10n.php', name: 'WordPress 6.5+', hint: N_('Fastest loading in recent WordPress, next to .mo') },
  { k: 'json', ext: '.json', name: 'JSON (Jed)', hint: N_('Translations for JavaScript and editor blocks') },
  { k: 'csv', ext: '.csv', name: N_('CSV table'), hint: N_('Excel, proofreading, handover to a translator') }
]

export function ExportDialog({ doc, fuzzyCount, onClose, onDone }: { doc: PoDocument; fuzzyCount: number; onClose: () => void; onDone: (msg: string) => void }) {
  const key = 'glosa.export.' + (doc.headers['X-Domain'] || doc.fileName)
  const saved = (() => {
    try {
      return JSON.parse(localStorage.getItem(key) ?? 'null') as { formats: ExportFormat[]; dir: string | null } | null
    } catch {
      return null
    }
  })()
  const [sel, setSel] = useState<Set<ExportFormat>>(new Set(saved?.formats ?? ['po', 'mo', 'php']))
  const [dir, setDir] = useState<string | null>(saved?.dir ?? null)
  const [plan, setPlan] = useState<{ dir: string; base: string } | null>(null)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    api().exportPlan(doc).then(setPlan, (e) => setErr(errMsg(e)))
  }, [doc])

  const target = dir ?? plan?.dir ?? ''
  const names = FORMATS.filter((f) => sel.has(f.k)).map((f) => `${plan?.base ?? '…'}${f.ext}`)

  const go = async () => {
    setBusy(true)
    setErr('')
    try {
      const formats = FORMATS.filter((f) => sel.has(f.k)).map((f) => f.k)
      const r = await api().exportFiles(doc, formats, dir)
      localStorage.setItem(key, JSON.stringify({ formats, dir }))
      onDone(__('Exported %1$s to %2$s', files(r.files.length), r.dir))
      onClose()
    } catch (e) {
      setErr(errMsg(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      title={__('Export translation')}
      sub={`${doc.fileName} · ${strings(doc.entries.length)}${fuzzyCount ? __(' · %s marked for review will not be written to MO, PHP and JSON', fuzzyCount) : ''}`}
      wide
      onClose={onClose}
      footer={
        <>
          <span className="muted">{__('Glosa remembers the formats and the folder for each project.')}</span>
          <span className="spacer" />
          <button className="btn" onClick={onClose}>
            {__('Cancel')}
          </button>
          <button className="btn primary lg" disabled={!sel.size || busy || !plan} onClick={go}>
            {busy ? __('Exporting…') : __('Export %s', files(sel.size))}
          </button>
        </>
      }
    >
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 290px', gap: 20 }}>
        <div role="group" aria-label={__('Formats')} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {FORMATS.map((f) => {
            const on = sel.has(f.k)
            return (
              <button
                key={f.k}
                className={`fmt ${on ? 'on' : ''}`}
                aria-pressed={on}
                onClick={() => {
                  const n = new Set(sel)
                  if (on) n.delete(f.k)
                  else n.add(f.k)
                  setSel(n)
                }}
              >
                <span className="cb">{on && <Icon name="check" size={14} />}</span>
                <span className="ext">{f.ext}</span>
                <span className="d">
                  <b>{__(f.name)}</b>
                  <small>{__(f.hint)}</small>
                </span>
              </button>
            )
          })}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="box">
            <span className="h">{__('Where to save')}</span>
            <span className="path">{target}</span>
            <div className="row" style={{ display: 'flex', gap: 8 }}>
              <button
                className="btn sm"
                style={{ flex: 1 }}
                onClick={async () => {
                  const d = await api().pickFolder(target)
                  if (d) setDir(d)
                }}
              >
                <Icon name="folder" size={14} />{' '}{__('Change folder…')}
              </button>
              {dir && (
                <button className="btn sm" onClick={() => setDir(null)} title={__('Next to the source file')}>
                  {__('Default')}
                </button>
              )}
            </div>
          </div>
          <div className="box">
            <span className="h">{__('Will be created')}</span>
            {names.map((n) => (
              <span key={n} className="file-out">
                {n}
              </span>
            ))}
            {!names.length && <span className="muted">{__('Select at least one format.')}</span>}
          </div>
        </div>
      </div>
      {err && <div className="error-box">{err}</div>}
    </Modal>
  )
}
