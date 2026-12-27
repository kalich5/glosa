import { AI_SERVICES, aiName, sameService } from '@shared/aiServices'
import { useEffect, useState } from 'react'
import type { DeeplUsage, ExportFormat, MtEngine, PoDocument, ResourceStatus, SecretUpdate, ServerState, Settings } from '@shared/types'
import { ServerTab } from './ServerTab'
import { GlossarySection, OwnGlossaryDialog } from './Glossaries'
import { UpdateSection } from './Updates'
import { api, errMsg, ollamaOff, strings } from '../util'
import { Icon } from '../icons'
import { ACCENTS, loadAccent, saveAccent } from '../recent'

const cz = (n: number) => n.toLocaleString('cs-CZ')
const EFFORT = { low: 'nízké', medium: 'střední', high: 'vysoké' } as const
const usd = (n: number) => '$' + (n < 0.01 && n > 0 ? '0,01' : n.toFixed(2).replace('.', ','))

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
          <button className="btn icon" aria-label="Zavřít" onClick={onClose} disabled={closeDisabled}>
            <Icon name="close" />
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  )
}

export const THRESHOLDS: [number, string][] = [
  [100, '100 %'],
  [95, '95 %'],
  [90, '90 %'],
  [85, '85 %'],
  [0, 'Vypnuto']
]

// ---------------- Nastavení ----------------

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
  const [accent, setAccent] = useState(loadAccent())
  const upd = (p: Partial<Settings>) => setS({ ...s, ...p })
  const server = s.mode === 'server'
  const service = AI_SERVICES.find((x) => x.url === s.openaiUrl)
  // Volání na server jdou až po uložení režimu „Můj server“.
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
          `Spojeno ${r.via === 'lan' ? 'přes domácí síť' : 'přes Cloudflare'} · zařízení „${r.device}“ · server ${r.version}` +
          (r.lanError ? ` · domácí síť nefunguje: ${r.lanError}` : '')
      })
    } catch (e) {
      setTestRes({ ok: false, text: errMsg(e) })
    } finally {
      setTesting(false)
    }
  }

  const onServer = (isSet: boolean, env: string) => (
    <div className="field">
      <span>API klíč</span>
      <div>
        {isSet ? <span className="badge green">Uložen na serveru</span> : <span className="badge gray">Na serveru chybí</span>}{' '}
        <small>{isSet ? 'Klíč je jen v souboru .env na serveru, do aplikace se neposílá.' : `Doplňte ${env} do souboru .env na serveru a restartujte kontejner.`}</small>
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
      if (!m.length) setModelsErr('Ollama běží, ale nemá stažený žádný model. Viz návod níže.')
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
          placeholder={isSet ? '•••••••• (uloženo – pro změnu zadejte nový)' : 'Nevyplněno'}
          value={sec[name] ?? ''}
          onChange={(e) => setSec({ ...sec, [name]: e.target.value })}
        />
        {isSet && (
          <button type="button" className="btn" onClick={() => setSec({ ...sec, [name]: '' })} title="Smazat uložený klíč">
            Smazat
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
      saveAccent(accent)
      onSaved(await api().saveSettings(s, clean))
      onClose()
    } catch (e) {
      setErr(errMsg(e))
    }
  }

  return (
    <Modal
      title="Nastavení"
      wide
      onClose={() => {
        saveAccent(loadAccent())
        onClose()
      }}
      footer={
        <>
          {err && <div className="error-box">{err}</div>}
          <span className="spacer" />
          <button className="btn" onClick={onClose}>
            Zrušit
          </button>
          <button className="btn primary" onClick={save}>
            Uložit nastavení
          </button>
        </>
      }
    >
      <div className="settings-section first">
        <h3>Připojení</h3>
        <div className="seg" role="radiogroup" aria-label="Kde běží překladače">
          <button role="radio" aria-checked={!server} className={!server ? 'on' : ''} onClick={() => upd({ mode: 'local' })}>
            <b>Jen tento počítač</b>
            <small>Klíče a data jsou tady</small>
          </button>
          <button role="radio" aria-checked={server} className={server ? 'on' : ''} onClick={() => upd({ mode: 'server' })}>
            <b>Můj server</b>
            <small>Překladače, glosář a logy na serveru</small>
          </button>
        </div>
        {server && (
          <>
            <div className="grid2">
              <label className="field">
                <span>Adresa serveru (Cloudflare)</span>
                <input placeholder="https://glosa.vase-domena.cz" value={s.serverUrl} onChange={(e) => upd({ serverUrl: e.target.value.trim() })} />
              </label>
              <label className="field">
                <span>Adresa v domácí síti (volitelné)</span>
                <input placeholder="http://192.168.1.10:8788" value={s.serverLanUrl} onChange={(e) => upd({ serverLanUrl: e.target.value.trim() })} />
                <small>Doma se použije přímo, jinde přes Cloudflare.</small>
              </label>
            </div>
            {keyField('Klíč zařízení', 'deviceKey', s.deviceKeySet, 'Vytvoříte na serveru: docker compose exec glosa node server.js device add "Název počítače"')}
            <div className="grid2">
              {keyField('Cloudflare Access – Client ID', 'cfAccessClientId', s.cfAccessSet, 'Ze servisního tokenu (Zero Trust → Access → Service Auth).')}
              {keyField('Cloudflare Access – Client Secret', 'cfAccessClientSecret', s.cfAccessSet, 'Zobrazí se jen jednou při vytvoření tokenu.')}
            </div>
            <div className="row">
              <button className="btn" disabled={testing || (!s.serverUrl && !s.serverLanUrl)} onClick={testConn}>
                {testing ? 'Zkouším…' : 'Vyzkoušet spojení'}
              </button>
              {testRes && <span className={testRes.ok ? 'ok-text' : 'err-text'}>{testRes.text}</span>}
            </div>
            {!serverSaved && <small className="muted">Po uložení si aplikace stáhne glosář a paměť ze serveru a nastavení překladačů se bude ukládat tam.</small>}
          </>
        )}
      </div>

      <div className="grid2">
        <label className="field">
          <span>Jazyk (kód na translate.wordpress.org)</span>
          <input value={s.locale} onChange={(e) => upd({ locale: e.target.value.trim() })} />
          <small>Např. cs, sk, de, pt-br. Platí pro glosář a nové překlady.</small>
        </label>
        <label className="field">
          <span>Název jazyka pro AI</span>
          <input value={s.targetLanguageName} onChange={(e) => upd({ targetLanguageName: e.target.value })} />
        </label>
      </div>

      {!(server && serverSaved && !s.serverOllama) && (
      <div className="settings-section">
        <h3>
          Lokální AI (Ollama) <span className="badge green">Zdarma</span>
          {!server && <span className="muted" style={{ fontWeight: 400, fontSize: 13 }}>volitelné – vyžaduje výkonný počítač s grafickou kartou</span>}
        </h3>
        <div className="grid2">
          {server ? (
            <div className="field">
              <span>Ollama</span>
              <small>Běží na počítači s grafickou kartou; server se k ní připojuje přes adresu <code>OLLAMA_URL</code> v souboru <code>deploy/.env</code>.</small>
            </div>
          ) : (
            <label className="field">
              <span>Adresa Ollama</span>
              <input value={s.ollamaUrl} onChange={(e) => upd({ ollamaUrl: e.target.value.trim() })} />
            </label>
          )}
          <label className="field">
            <span>Model</span>
            <div className="key-row">
              {models && models.length > 0 ? (
                <select value={s.ollamaModel} onChange={(e) => upd({ ollamaModel: e.target.value })}>
                  {!models.includes(s.ollamaModel) && <option value={s.ollamaModel}>{s.ollamaModel || '— vyberte —'}</option>}
                  {models.map((m) => (
                    <option key={m}>{m}</option>
                  ))}
                </select>
              ) : (
                <input placeholder="např. gemma3:27b" value={s.ollamaModel} onChange={(e) => upd({ ollamaModel: e.target.value.trim() })} />
              )}
              <button type="button" className="btn" onClick={loadModels} disabled={server !== serverSaved} title={server !== serverSaved ? 'Nejdřív uložte nastavení připojení' : undefined}>
                Načíst modely
              </button>
            </div>
          </label>
        </div>
        {modelsErr && <div className="error-box">{modelsErr}</div>}
        <label className="field">
          <span>Velikost dávky pro lokální AI (řetězců na požadavek)</span>
          <input type="number" min={1} max={50} value={s.ollamaBatchSize} onChange={(e) => upd({ ollamaBatchSize: Math.max(1, Number(e.target.value) || 1) })} />
        </label>
        <details className="help">
          <summary>Jak lokální AI zprovoznit</summary>
          {server ? (
            <ol>
              <li>
                Na počítači s Ollamou stáhněte model, např. <code>ollama pull gemma3:27b</code>. Adresu toho počítače má server v <code>OLLAMA_URL</code> (viz deploy/README.md).
              </li>
              <li>Klikněte na „Načíst modely“ a vyberte stažený model – volba se uloží na server a platí pro všechny vaše počítače.</li>
            </ol>
          ) : (
          <ol>
            <li>Stáhněte a nainstalujte Ollama pro Windows z ollama.com.</li>
            <li>
              V příkazovém řádku stáhněte model, např. <code>ollama pull gemma3:27b</code>. Se 128 GB RAM zvládnete i větší modely (např.{' '}
              <code>llama3.3:70b</code>); větší model = lepší čeština, ale pomalejší překlad.
            </li>
            <li>Klikněte na „Načíst modely“ a vyberte stažený model.</li>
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
          : keyField('API klíč DeepL', 'deeplKey', s.deeplKeySet, 'Klíč končící na „:fx“ se automaticky použije s bezplatným API (500 000 znaků měsíčně).')}
        {deepl &&
          (typeof deepl === 'string' ? (
            <div className="error-box">{deepl}</div>
          ) : (
            <div className="field">
              <div className="bar">
                <div className="g" style={{ width: `${Math.min(100, (deepl.count / deepl.limit) * 100)}%` }} />
              </div>
              <small>
                Tento měsíc využito {cz(deepl.count)} z {cz(deepl.limit)} znaků · zbývá <b>{cz(deepl.limit - deepl.count)}</b>
              </small>
            </div>
          ))}
        <label className="field">
          <span>Formálnost</span>
          <select value={s.deeplFormality} onChange={(e) => upd({ deeplFormality: e.target.value as Settings['deeplFormality'] })}>
            <option value="default">Výchozí</option>
            <option value="prefer_more">Spíše formální (vykání)</option>
            <option value="prefer_less">Spíše neformální (tykání)</option>
          </select>
        </label>
        <label className="field check">
          <input type="checkbox" checked={s.deeplGlossary} onChange={(e) => upd({ deeplGlossary: e.target.checked })} />
          <span>Používat vlastní glosář a vestavěnou terminologii v DeepL (nahrají se do vašeho účtu DeepL)</span>
        </label>
        {s.deeplGlossary && (
          <label className="field check">
            <input type="checkbox" checked={s.deeplGlossaryWporg} onChange={(e) => upd({ deeplGlossaryWporg: e.target.checked })} />
            <span>Přidat i termíny z glosáře WordPress.org (DeepL pak bere vždy první variantu překladu)</span>
          </label>
        )}
      </div>

      <div className="settings-section">
        <h3>
          Claude {server && s.claudeSubscription ? <span className="badge green">Předplatné</span> : <span className="badge amber">Placené API</span>}
        </h3>
        {server ? (
          s.claudeSubscription ? (
            <div className="field">
              <span>Přihlášení</span>
              <div>
                <span className="badge green">Předplatné přes Claude Code</span>{' '}
                <small>Server používá token z „claude setup-token“; překlady se počítají do limitů vašeho předplatného Claude.</small>
              </div>
            </div>
          ) : (
            onServer(s.anthropicKeySet, 'CLAUDE_CODE_OAUTH_TOKEN (předplatné) nebo ANTHROPIC_API_KEY')
          )
        ) : (
          <>
            {keyField(
              'API klíč Anthropic',
              'anthropicKey',
              s.anthropicKeySet,
              'Získáte na platform.claude.com → API Keys. API se platí zvlášť, předplatné claude.ai (Pro/Max) se na něj nevztahuje.'
            )}
            <label className="field check">
              <input type="checkbox" checked={s.claudeUseSystemAuth} onChange={(e) => upd({ claudeUseSystemAuth: e.target.checked })} />
              <span>Bez klíče použít přihlášení z příkazu „ant auth login“ nebo proměnnou ANTHROPIC_API_KEY</span>
            </label>
          </>
        )}
        <div className="grid2">
          <label className="field">
            <span>Model</span>
            <input value={s.claudeModel} onChange={(e) => upd({ claudeModel: e.target.value.trim() })} />
            <small>Výchozí claude-opus-5-5; levnější claude-sonnet-5-5 nebo claude-haiku-5-5.</small>
          </label>
          <label className="field">
            <span>Úsilí</span>
            <select value={s.claudeEffort} onChange={(e) => upd({ claudeEffort: e.target.value as Settings['claudeEffort'] })}>
              <option value="low">Nízké – rychlé a levné</option>
              <option value="medium">Střední</option>
              <option value="high">Vysoké – nejpečlivější</option>
            </select>
          </label>
        </div>
      </div>

      {!(server && serverSaved && !s.openaiKeySet) && (
      <div className="settings-section">
        <h3>
          OpenAI, Gemini a další AI <span className="badge amber">Vlastní klíč</span>
        </h3>
        {!server && (
          <div className="grid2">
            <label className="field">
              <span>Služba</span>
              <select
                aria-label="Služba"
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
                <option value="">Jiná (vlastní adresa)</option>
              </select>
            </label>
            {!service && (
              <label className="field">
                <span>Adresa služby</span>
                <input placeholder="např. http://localhost:1234/v1" value={s.openaiUrl} onChange={(e) => upd({ openaiUrl: e.target.value.trim() })} />
                <small>Služba s rozhraním jako OpenAI, třeba LM Studio. Nechce-li klíč, napište do něj cokoli.</small>
              </label>
            )}
          </div>
        )}
        <div className="grid2">
          {server
            ? onServer(s.openaiKeySet, 'OPENAI_API_KEY')
            : keyField(
                `API klíč ${aiName(s.openaiUrl)}`,
                'openaiKey',
                s.openaiKeySet && sameService(s.openaiUrl, settings.openaiUrl),
                service ? `Získáte na ${service.site}. Klíč se posílá jen této službě.` : 'Klíč se posílá jen na tuto adresu.'
              )}
          <label className="field">
            <span>Model</span>
            <input aria-label="Model služby AI" placeholder="přesný název modelu" value={s.openaiModel} onChange={(e) => upd({ openaiModel: e.target.value.trim() })} />
            <small>Název modelu najdete v dokumentaci služby.</small>
          </label>
        </div>
      </div>

      )}

      <div className="settings-section">
        <h3>Styl překladu pro AI</h3>
        <label className="field">
          <textarea rows={7} value={s.stylePrompt} onChange={(e) => upd({ stylePrompt: e.target.value })} />
          <small>Vaše stylová pravidla (vykání/tykání, typografie, ustálené obraty…).</small>
        </label>
      </div>

      <div className="settings-section">
        <h3>Práce se soubory</h3>
        <div className="grid2">
          <label className="field">
            <span>Velikost dávky pro DeepL, Claude a další AI</span>
            <input type="number" min={1} max={100} value={s.batchSize} onChange={(e) => upd({ batchSize: Math.max(1, Number(e.target.value) || 1) })} />
          </label>
          <label className="field">
            <span>Úsporný režim: shody z paměti použít od</span>
            <select value={s.tmThreshold} onChange={(e) => upd({ tmThreshold: Number(e.target.value) })}>
              {THRESHOLDS.map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="field check">
          <input type="checkbox" checked={s.compileMoOnSave} onChange={(e) => upd({ compileMoOnSave: e.target.checked })} />
          <span>Při uložení vytvořit i .mo soubor</span>
        </label>
      </div>

      <div className="settings-section">
        <h3>Vzhled</h3>
        <div className="field">
          <span>Barva zvýraznění</span>
          <div className="swatches">
            {ACCENTS.map((a) => (
              <button
                key={a}
                aria-label={`Barva ${a}`}
                className={accent === a ? 'on' : ''}
                style={{ background: a }}
                onClick={() => {
                  setAccent(a)
                  document.documentElement.style.setProperty('--accent', a)
                }}
              />
            ))}
          </div>
        </div>
      </div>
      <UpdateSection dirty={dirty} auto={s.autoUpdate} onAuto={(autoUpdate) => upd({ autoUpdate })} />
    </Modal>
  )
}

// ---------------- Zdroje a AI (stránka) ----------------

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
  const fmt = (d: string | null) => (d ? new Date(d).toLocaleString('cs-CZ', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'nikdy')
  const tmTotal = st?.tmSources.reduce((a, s) => a + s.count, 0) ?? 0
  const kindOf = (id: string) =>
    id === 'wp-core' || id.startsWith('core') ? ['Jádro', ''] : id.startsWith('theme') ? ['Motiv', ''] : id.startsWith('plugin') ? ['Plugin', ''] : ['Vlastní', 'own']

  return (
    <div className="page">
      <div className="page-head">
        <div style={{ flex: 1 }}>
          <h1>Zdroje a AI</h1>
          <div className="sub">
            {server
              ? 'Glosář, paměť, překladače a logy jsou na vašem serveru. Aplikace drží místní kopii, takže funguje i offline.'
              : 'Odkud Glosa bere návrhy překladů. Vše se ukládá u vás v počítači.'}
          </div>
        </div>
        <div className="tabs" role="tablist">
          <button role="tab" className={tab === 'data' ? 'on' : ''} onClick={() => setTab('data')}>
            Glosář a paměť
          </button>
          <button role="tab" className={tab === 'ai' ? 'on' : ''} onClick={() => setTab('ai')}>
            Překladače
          </button>
          {server && (
            <button role="tab" className={tab === 'server' ? 'on' : ''} onClick={() => setTab('server')}>
              Server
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
              <h2>Přidat překlady do paměti</h2>
              <div className="row">
                <button className="btn" style={{ flex: 1 }} disabled={!!busy} onClick={() => run('core', () => api().downloadTm('core'))}>
                  {busy === 'core' ? 'Stahuji jádro…' : 'Jádro WordPressu'}
                </button>
                <button className="btn" style={{ flex: 1 }} disabled={!!busy} onClick={() => run('file', () => api().importTmFile())}>
                  Vlastní .po / .mo…
                </button>
              </div>
              <div className="inline">
                <select value={kind} onChange={(e) => setKind(e.target.value as 'plugin' | 'theme')} style={{ width: 110 }}>
                  <option value="plugin">Plugin</option>
                  <option value="theme">Motiv</option>
                </select>
                <input
                  className="mono"
                  placeholder="slug, např. contact-form-7"
                  value={slug}
                  onChange={(e) => setSlug(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && slug.trim() && run('slug', () => api().downloadTm(kind, slug.trim()))}
                />
                <button className="btn primary" disabled={!!busy || !slug.trim()} onClick={() => run('slug', () => api().downloadTm(kind, slug.trim()))}>
                  {busy === 'slug' ? 'Stahuji…' : 'Stáhnout'}
                </button>
              </div>
              <div className="muted">Schválené překlady z translate.wordpress.org – nabízejí se jako shody a slouží AI jako vzor stylu.</div>
            </section>
          </div>
          <section className="panel" style={{ gap: 0 }}>
            <h2 style={{ marginBottom: 10 }}>Paměť překladů · {cz(tmTotal)} řetězců</h2>
            {st?.tmSources.map((s) => {
              const [k, cls] = kindOf(s.id)
              return (
                <div key={s.id} className="tm-row">
                  <span className={`kind ${cls}`}>{k}</span>
                  <span className="name">{s.label}</span>
                  <span className="num">{cz(s.count)} řetězců</span>
                  <span className="date">{fmt(s.updatedAt)}</span>
                  <button className="btn icon sm" aria-label="Odebrat" title="Odebrat" disabled={!!busy} onClick={() => run('rm', () => api().removeTmSource(s.id))}>
                    <Icon name="trash" size={15} />
                  </button>
                </div>
              )
            })}
            {st && st.tmSources.length === 0 && <div className="muted tm-row">Zatím nic. Začněte stažením jádra WordPressu.</div>}
          </section>
        </>
      )}

      {tab === 'ai' && settings && (
        <>
          <div className={ollamaOff(settings) ? 'grid2' : 'grid3'}>
            {!ollamaOff(settings) && (
            <section className="panel">
              <div className="row">
                <h2 style={{ flex: 1 }}>Lokální AI</h2>
                {ollama === 'up' && settings.ollamaModel ? (
                  <span className="badge green">Běží</span>
                ) : ollama === 'checking' ? (
                  <span className="badge gray">Zjišťuji…</span>
                ) : (
                  <span className="badge gray">{ollama === 'up' ? 'Bez modelu' : 'Neběží'}</span>
                )}
              </div>
              <div className="muted">Ollama · {settings.ollamaUrl.replace(/^https?:\/\//, '')} · zdarma, data neopouští počítač</div>
              <div className="big-num" style={{ fontSize: 20 }}>
                <span className="mono">{settings.ollamaModel || '—'}</span>
              </div>
              {ollama === 'down' && <div className="muted">Spusťte Ollama, nebo ji nainstalujte z ollama.com.</div>}
            </section>
            )}
            <section className="panel">
              <div className="row">
                <h2 style={{ flex: 1 }}>DeepL</h2>
                <span className={`badge ${settings.deeplKeySet ? 'green' : 'gray'}`}>{settings.deeplKeySet ? 'Free' : 'Bez klíče'}</span>
              </div>
              {deepl ? (
                <>
                  <div className="big-num">
                    {cz(deepl.limit - deepl.count)} <small>znaků zbývá</small>
                  </div>
                  <div className="bar">
                    <div className="g" style={{ width: `${Math.min(100, (deepl.count / deepl.limit) * 100)}%` }} />
                  </div>
                  <div className="muted">
                    Použito {cz(deepl.count)} z {cz(deepl.limit)} tento měsíc
                  </div>
                </>
              ) : (
                <div className="muted">{settings.deeplKeySet ? 'Stav limitu se nepodařilo načíst.' : 'Klíč z účtu DeepL API Free vložte v Nastavení.'}</div>
              )}
            </section>
            <section className="panel">
              <div className="row">
                <h2 style={{ flex: 1 }}>Claude</h2>
                {settings.claudeSubscription ? (
                  <span className="badge green">Předplatné</span>
                ) : (
                  <span className={`badge ${settings.anthropicKeySet || settings.claudeUseSystemAuth ? 'amber' : 'gray'}`}>
                    {settings.anthropicKeySet || settings.claudeUseSystemAuth ? 'Placené API' : 'Bez klíče'}
                  </span>
                )}
              </div>
              <div className="muted mono">
                {settings.claudeModel} · úsilí {({ low: 'nízké', medium: 'střední', high: 'vysoké' } as const)[settings.claudeEffort]}
              </div>
              {settings.claudeSubscription ? (
                <div className="muted">Překládá Claude Code na serveru s vaším předplatným Claude. Platí se jen předplatné; dávky se počítají do jeho limitů.</div>
              ) : (
                <>
                  <div className="big-num">
                    {usd(monthUsd)} <small>tento měsíc v Glose</small>
                  </div>
                  <div className="muted">
                    {settings.mode === 'server'
                      ? 'Na serveru doplňte CLAUDE_CODE_OAUTH_TOKEN (předplatné) nebo ANTHROPIC_API_KEY (placené API).'
                      : 'Předplatné claude.ai API nepokrývá – potřebujete klíč z platform.claude.com nebo přihlášení „ant auth login“. S předplatným použijte režim „Můj server“.'}
                  </div>
                </>
              )}
            </section>
          </div>
          <section className="panel">
            <div className="row">
              <h2 style={{ flex: 1 }}>Styl překladu pro AI</h2>
              <button className="btn sm" onClick={onOpenSettings}>
                Upravit v Nastavení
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

// ---------------- Dávkový překlad ----------------

export interface BatchOptions {
  engine: MtEngine
  includeFuzzy: boolean
  /** 0 = nepoužívat paměť překladů */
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
    ollama: { model: `Ollama · ${settings?.ollamaModel || 'model nevybrán'}`, cost: 'Zdarma, běží na vašem PC', tag: 'Zdarma', tagCls: 'green', meter: 100 },
    deepl: {
      model: 'DeepL API',
      cost: deeplLeft != null ? `Zbývá ${cz(deeplLeft)} znaků` : 'Bezplatný limit 500 000 znaků/měsíc',
      tag: 'Free',
      tagCls: 'green',
      meter: estimate && deeplLeft != null ? Math.max(0, (deeplLeft / 500000) * 100) : undefined
    },
    claude: settings?.claudeSubscription
      ? { model: `${settings.claudeModel} · úsilí ${EFFORT[settings.claudeEffort]}`, cost: 'Claude Code s předplatným', tag: 'Předplatné', tagCls: 'green' }
      : { model: `${settings?.claudeModel ?? ''} · úsilí ${settings ? EFFORT[settings.claudeEffort] : ''}`, cost: `Tento měsíc ${usd(monthUsd)}`, tag: 'Placené', tagCls: 'amber' },
    openai: { model: settings?.openaiModel ?? '', cost: `Podle ceníku ${aiName(settings?.openaiUrl)}`, tag: 'Placené', tagCls: 'amber' }
  }

  let estimateText: React.ReactNode
  if (o.engine === 'ollama') estimateText = 'Zdarma'
  else if (o.engine === 'deepl')
    estimateText =
      deeplLeft != null && chars > deeplLeft ? (
        <span className="warn">Potřeba až {cz(chars)} znaků, zbývá jen {cz(deeplLeft)}</span>
      ) : (
        `Spotřebuje až ${cz(chars)} znaků`
      )
  else if (o.engine === 'claude' && settings?.claudeSubscription) estimateText = 'V rámci předplatného'
  else if (o.engine === 'claude') {
    const c = estimate?.claudeCost(chars)
    estimateText = c !== undefined ? `Nejvýše asi ${usd(c)}` : 'Podle ceníku Anthropic'
  } else estimateText = `Podle ceníku ${aiName(settings?.openaiUrl)}`

  const pct = progress ? (progress.total ? Math.round((progress.done / progress.total) * 100) : 100) : 0

  return (
    <Modal
      title={progress ? (finished && !error ? 'Hotovo' : 'Překládám…') : `Přeložit ${total} řetězců`}
      sub={`${fileName} · ${cz(chars)} znaků · strojové překlady se označí ke kontrole`}
      wide
      onClose={running ? onCancel : onClose}
      footer={
        <>
          <span className="muted">Glosář a podobné překlady se posílají s každou dávkou.</span>
          <span className="spacer" />
          {!progress && (
            <>
              <button className="btn" onClick={onClose}>
                Zrušit
              </button>
              <button className="btn primary lg" disabled={!total || !engines.find((e) => e.id === o.engine)?.enabled} onClick={() => onStart(o)}>
                Spustit překlad
              </button>
            </>
          )}
          {running && (
            <button className="btn lg" onClick={onCancel}>
              Zastavit
            </button>
          )}
          {finished && (
            <button className="btn primary lg" onClick={onClose}>
              Zkontrolovat výsledky
            </button>
          )}
        </>
      }
    >
      {!progress && (
        <>
          <div className="cards" role="radiogroup" aria-label="Překladač">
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
                  title={e.enabled ? '' : 'Není nastaveno – viz Nastavení'}
                >
                  <span className="top">
                    <span className="name">{e.label}</span>
                    <span className={`badge ${e.enabled ? i.tagCls : 'gray'}`}>{e.enabled ? i.tag : 'Nenastaveno'}</span>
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
              Žádný překladač není nastaven.{' '}
              <button className="link" onClick={onOpenSettings}>
                Otevřít Nastavení
              </button>
            </div>
          )}
          <div className="grid2">
            <div className="box">
              <span className="h">Úsporný režim</span>
              <span className="muted">Nejdřív zdarma použít paměť překladů od shody</span>
              <div className="filters">
                {THRESHOLDS.map(([v, l]) => (
                  <button key={v} className={`chip ${o.tmThreshold === v ? 'on' : ''}`} onClick={() => setO({ ...o, tmThreshold: v })}>
                    {l}
                  </button>
                ))}
              </div>
              <small className="muted">Shody pod 100 % se označí ke kontrole.</small>
            </div>
            <div className="box">
              <span className="h">Odhad</span>
              <span className="muted">
                {total} řetězců přes {engines.find((e) => e.id === o.engine)?.label}
                {o.tmThreshold > 0 ? ', méně o shody z paměti' : ''}
              </span>
              <span style={{ fontSize: 18, fontWeight: 600 }}>{estimateText}</span>
            </div>
          </div>
          <label className="field check">
            <input type="checkbox" checked={o.includeFuzzy} onChange={(e) => setO({ ...o, includeFuzzy: e.target.checked })} />
            <span>Přeložit znovu i řetězce ke kontrole ({counts.fuzzy})</span>
          </label>
          <label className="field check">
            <input type="checkbox" checked={o.markFuzzy} onChange={(e) => setO({ ...o, markFuzzy: e.target.checked })} />
            <span>Označit strojové překlady ke kontrole</span>
          </label>
        </>
      )}
      {progress && (
        <div className="box">
          <div className="row" style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span>
              {finished && !error ? `Přeloženo ${progress.done} řetězců` : `Překládám ${progress.done} / ${progress.total}…`}
              {progress.tm > 0 && ` · ${progress.tm} zdarma z paměti`}
            </span>
            <span className="muted">{progress.usd > 0 ? `útrata ~$${progress.usd.toFixed(3)}` : o.engine === 'ollama' ? 'zdarma' : ''}</span>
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
  { k: 'po', ext: '.po', name: 'Gettext PO', hint: 'Zdrojový překlad – Poedit, Loco Translate, GlotPress, další úpravy' },
  { k: 'mo', ext: '.mo', name: 'Gettext MO', hint: 'Zkompilovaný soubor, který čte WordPress i jiné PHP aplikace' },
  { k: 'php', ext: '.l10n.php', name: 'WordPress 6.5+', hint: 'Nejrychlejší načítání v novém WordPressu, vedle .mo' },
  { k: 'json', ext: '.json', name: 'JSON (Jed)', hint: 'Překlady pro JavaScript a bloky v editoru' },
  { k: 'csv', ext: '.csv', name: 'Tabulka CSV', hint: 'Excel, korektura, předání překladateli' }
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
  const files = FORMATS.filter((f) => sel.has(f.k)).map((f) => `${plan?.base ?? '…'}${f.ext}`)

  const go = async () => {
    setBusy(true)
    setErr('')
    try {
      const formats = FORMATS.filter((f) => sel.has(f.k)).map((f) => f.k)
      const r = await api().exportFiles(doc, formats, dir)
      localStorage.setItem(key, JSON.stringify({ formats, dir }))
      onDone(`Exportováno ${r.files.length} ${r.files.length === 1 ? 'soubor' : r.files.length < 5 ? 'soubory' : 'souborů'} do ${r.dir}`)
      onClose()
    } catch (e) {
      setErr(errMsg(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      title="Export překladu"
      sub={`${doc.fileName} · ${strings(doc.entries.length)}${fuzzyCount ? ` · ${fuzzyCount} ke kontrole se do MO, PHP a JSON nezapíše` : ''}`}
      wide
      onClose={onClose}
      footer={
        <>
          <span className="muted">Výběr formátů i složku si Glosa pamatuje pro každý projekt.</span>
          <span className="spacer" />
          <button className="btn" onClick={onClose}>
            Zrušit
          </button>
          <button className="btn primary lg" disabled={!sel.size || busy || !plan} onClick={go}>
            {busy ? 'Exportuji…' : `Exportovat ${sel.size} ${sel.size === 1 ? 'soubor' : sel.size < 5 ? 'soubory' : 'souborů'}`}
          </button>
        </>
      }
    >
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 290px', gap: 20 }}>
        <div role="group" aria-label="Formáty" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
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
                  <b>{f.name}</b>
                  <small>{f.hint}</small>
                </span>
              </button>
            )
          })}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="box">
            <span className="h">Kam uložit</span>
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
                <Icon name="folder" size={14} /> Změnit složku…
              </button>
              {dir && (
                <button className="btn sm" onClick={() => setDir(null)} title="Vedle zdrojového souboru">
                  Výchozí
                </button>
              )}
            </div>
          </div>
          <div className="box">
            <span className="h">Vznikne</span>
            {files.map((n) => (
              <span key={n} className="file-out">
                {n}
              </span>
            ))}
            {!files.length && <span className="muted">Vyberte aspoň jeden formát.</span>}
          </div>
        </div>
      </div>
      {err && <div className="error-box">{err}</div>}
    </Modal>
  )
}
