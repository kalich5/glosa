import { aiName } from '@shared/aiServices'
import { useCallback, useEffect, useState } from 'react'
import type { DeviceInfo, LogEntry, ServerStatus, UsageSummary } from '@shared/api'
import type { ResourceStatus, ServerState } from '@shared/types'
import { api, errMsg, strings } from '../util'
import { Icon } from '../icons'

const cz = (n: number) => n.toLocaleString('cs-CZ')
const SETTING: Record<string, string> = {
  locale: 'jazyk',
  targetLanguageName: 'název jazyka',
  stylePrompt: 'styl překladu',
  deeplFormality: 'formálnost DeepL',
  claudeModel: 'model Claude',
  claudeEffort: 'úsilí Claude',
  openaiModel: 'model OpenAI nebo jiné služby',
  ollamaModel: 'model lokální AI',
  tmThreshold: 'úsporný režim'
}
const usd = (n: number) => '$' + (n > 0 && n < 0.01 ? '0,01' : n.toFixed(2).replace('.', ','))
const when = (d: string | null | undefined) =>
  d ? new Date(d).toLocaleString('cs-CZ', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—'

const ENGINE: Record<string, string> = { deepl: 'DeepL', claude: 'Claude', openai: 'OpenAI a další', ollama: 'Lokální AI' }
const TYPE: Record<string, string> = {
  translate: 'Překlad',
  save: 'Uložení',
  export: 'Export',
  wporg: 'WordPress.org',
  memory: 'Z paměti',
  tm: 'Paměť',
  glossary: 'Glosář',
  settings: 'Nastavení',
  auth: 'Přihlášení',
  error: 'Chyba'
}

function thisMonth(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

function describe(l: LogEntry): string {
  if (l.type === 'translate') {
    const parts = [ENGINE[l.engine ?? ''] ?? l.engine, l.model && l.model !== 'deepl' ? l.model : '', l.items ? strings(l.items) : '']
    if (l.costUsd) parts.push(usd(l.costUsd))
    if (l.ms) parts.push(`${(l.ms / 1000).toFixed(1).replace('.', ',')} s`)
    return parts.filter(Boolean).join(' · ') + (l.message ? ` – ${l.message}` : '')
  }
  const msg = l.type === 'settings' && l.message ? 'Změněno: ' + l.message.split(', ').map((k) => SETTING[k] ?? k).join(', ') : l.message
  return [l.file, l.items ? strings(l.items) : '', msg].filter(Boolean).join(' · ')
}

export function ServerTab({ state, onSynced }: { state: ServerState | null; onSynced: (r: ResourceStatus) => void }) {
  const [st, setSt] = useState<ServerStatus | null>(null)
  const [usage, setUsage] = useState<UsageSummary | null>(null)
  const [logs, setLogs] = useState<LogEntry[]>([])
  const [devices, setDevices] = useState<DeviceInfo[]>([])
  const [type, setType] = useState('')
  const [month, setMonth] = useState(thisMonth())
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState('')
  const [note, setNote] = useState('')

  const load = useCallback(async () => {
    setErr('')
    try {
      const [s, u, l, d] = await Promise.all([api().serverStatus(true), api().serverUsage(month), api().serverLogs(100, type || undefined), api().serverDevices()])
      setSt(s)
      setUsage(u)
      setLogs(l)
      setDevices(d)
    } catch (e) {
      setErr(errMsg(e))
    }
  }, [month, type])

  useEffect(() => {
    load()
  }, [load])

  const sync = async () => {
    setBusy('sync')
    setNote('')
    try {
      const r = await api().serverSync()
      onSynced(r.status)
      const parts = [r.glossary ? 'glosář' : '', r.tmUpdated ? `${r.tmUpdated}× paměť` : '', r.tmRemoved ? `odebráno ${r.tmRemoved}` : '']
      setNote(parts.some(Boolean) ? `Staženo: ${parts.filter(Boolean).join(', ')}.` : 'Místní kopie je aktuální.')
      await load()
    } catch (e) {
      setErr(errMsg(e))
    } finally {
      setBusy('')
    }
  }

  const backup = async () => {
    setBusy('backup')
    setNote('')
    try {
      const f = await api().serverBackup()
      if (f) setNote(`Záloha uložena: ${f}`)
    } catch (e) {
      setErr(errMsg(e))
    } finally {
      setBusy('')
    }
  }

  const restore = async () => {
    if (!confirm('Obnovit server ze zálohy? Současné glosáře, paměť překladů a nastavení na serveru se nahradí obsahem zálohy. Zařízení a log zůstanou.')) return
    setBusy('restore')
    setNote('')
    try {
      const r = await api().serverRestore()
      if (r) {
        setNote(`Obnoveno ze zálohy – glosáře: ${r.glossaries}, zdroje paměti: ${r.tm}.`)
        onSynced(await api().resourceStatus())
        await load()
      }
    } catch (e) {
      setErr(errMsg(e))
    } finally {
      setBusy('')
    }
  }

  const revoke = async (d: DeviceInfo) => {
    if (!confirm(`Zneplatnit klíč zařízení „${d.name}“? Toto zařízení se k serveru už nepřipojí.`)) return
    try {
      await api().serverRevoke(d.id)
      setDevices(await api().serverDevices())
    } catch (e) {
      setErr(errMsg(e))
    }
  }

  const total = usage?.rows.reduce((a, r) => a + r.costUsd, 0) ?? 0
  const online = state?.online ?? false

  return (
    <>
      {err && <div className="error-box">{err}</div>}
      <section className="panel">
        <div className="row">
          <h2 style={{ flex: 1 }}>
            <span className={`dot ${online ? 'on' : 'off'}`} style={{ display: 'inline-block', width: 9, height: 9, borderRadius: '50%', marginRight: 8 }} />
            {online ? 'Server je dostupný' : 'Server je nedostupný – pracujete s místní kopií'}
          </h2>
          {note && <span className="ok-text">{note}</span>}
          <button className="btn" onClick={load}>
            Obnovit
          </button>
          <button className="btn primary" disabled={!!busy} onClick={sync}>
            <Icon name="download" size={16} /> {busy ? 'Synchronizuji…' : 'Synchronizovat'}
          </button>
        </div>
        <div className="srv-grid">
          <div className="kv">
            <small>Spojení</small>
            <b>{st ? (st.via === 'lan' ? 'Domácí síť' : 'Cloudflare tunel') : '—'}</b>
          </div>
          <div className="kv">
            <small>Toto zařízení</small>
            <b>{st?.device.name ?? '—'}</b>
          </div>
          <div className="kv">
            <small>Poslední synchronizace</small>
            <b>{when(state?.lastSync)}</b>
          </div>
          <div className="kv">
            <small>Čeká na odeslání</small>
            <b>{state?.pending ? `${state.pending} ${state.pending === 1 ? 'položka' : state.pending < 5 ? 'položky' : 'položek'}` : 'nic'}</b>
          </div>
        </div>
        {st && (
          <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
            {st.engines.ollama.enabled && (
              <span className={`badge ${st.engines.ollama.ok ? 'green' : 'gray'}`}>
                Lokální AI: {st.engines.ollama.ok ? st.engines.ollama.model : st.engines.ollama.error ? 'neběží' : st.engines.ollama.model ? 'model není stažen' : 'model nevybrán'}
              </span>
            )}
            <span className={`badge ${st.engines.deepl ? 'green' : 'gray'}`}>
              DeepL: {st.engines.deepl ? (st.deepl ? `zbývá ${cz(st.deepl.limit - st.deepl.count)} znaků` : 'klíč nastaven') : 'bez klíče'}
            </span>
            <span className={`badge ${st.engines.claudeVia === 'subscription' ? 'green' : st.engines.claude ? 'amber' : 'gray'}`}>
              Claude: {st.engines.claude ? `${st.settings.claudeModel}${st.engines.claudeVia === 'subscription' ? ' · předplatné' : ' · API'}` : 'nenastaveno'}
            </span>
            {st.engines.openai && <span className="badge amber">{aiName(st.engines.openaiUrl)}: {st.settings.openaiModel}</span>}
            <span className="muted" style={{ marginLeft: 'auto' }}>
              Glosa server {st.version}
            </span>
          </div>
        )}
      </section>

      <div className="grid2">
        <section className="panel">
          <div className="row">
            <h2 style={{ flex: 1 }}>Útrata a využití</h2>
            <input type="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} style={{ width: 160 }} />
          </div>
          <table className="data">
            <thead>
              <tr>
                <th>Překladač</th>
                <th className="num">Požadavků</th>
                <th className="num">Řetězců</th>
                <th className="num">Znaků / tokenů</th>
                <th className="num">Cena</th>
              </tr>
            </thead>
            <tbody>
              {!!usage?.memory && (
                <tr>
                  <td>Paměť překladů</td>
                  <td className="num">—</td>
                  <td className="num">{cz(usage.memory)}</td>
                  <td className="num">—</td>
                  <td className="num">zdarma</td>
                </tr>
              )}
              {usage?.rows.map((r) => (
                <tr key={r.engine}>
                  <td>{ENGINE[r.engine] ?? r.engine}</td>
                  <td className="num">{cz(r.requests)}</td>
                  <td className="num">{cz(r.items)}</td>
                  <td className="num">{r.engine === 'deepl' ? `${cz(r.chars)} zn.` : `${cz(r.inTokens + r.outTokens)} tok.`}</td>
                  <td className="num">{r.engine === 'ollama' ? 'zdarma' : r.engine === 'deepl' ? 'free' : r.engine === 'claude' && st?.engines.claudeVia === 'subscription' && !r.costUsd ? 'předplatné' : usd(r.costUsd)}</td>
                </tr>
              ))}
              {usage && usage.rows.length === 0 && !usage.memory && (
                <tr>
                  <td colSpan={5} className="muted">
                    V tomto měsíci se nepřekládalo.
                  </td>
                </tr>
              )}
            </tbody>
            {usage && (usage.rows.length > 0 || !!usage.memory) && (
              <tfoot>
                <tr>
                  <td colSpan={4}>
                    <b>Celkem</b>
                  </td>
                  <td className="num">
                    <b>{usd(total)}</b>
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
          <small className="muted">
            {st?.engines.claudeVia === 'subscription'
              ? 'Claude jde přes předplatné – tokeny jsou pro přehled, neplatí se zvlášť.'
              : 'Cena Claude je odhad podle ceníku a spotřebovaných tokenů.'}
          </small>
        </section>

        <section className="panel">
          <h2>Zařízení</h2>
          <table className="data">
            <thead>
              <tr>
                <th>Název</th>
                <th>Naposledy</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {devices.map((d) => (
                <tr key={d.id} className={d.revoked ? 'bad' : ''}>
                  <td>
                    {d.name} {st?.device.id === d.id && <span className="badge accent">toto</span>}
                  </td>
                  <td>{d.revoked ? 'zneplatněno' : when(d.lastSeen)}</td>
                  <td className="num">
                    {!d.revoked && st?.device.id !== d.id && (
                      <button className="btn sm" onClick={() => revoke(d)}>
                        Zneplatnit
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <small className="muted">
            Nový počítač přidáte na serveru: <code>docker compose exec glosa node server.js device add "Název"</code>
          </small>
          <h2>Záloha</h2>
          <div className="row" style={{ gap: 8 }}>
            <button className="btn" disabled={!!busy || !online} onClick={backup}>
              <Icon name="download" size={16} /> {busy === 'backup' ? 'Stahuji…' : 'Stáhnout zálohu…'}
            </button>
            <button className="btn" disabled={!!busy || !online} onClick={restore}>
              <Icon name="upload" size={16} /> {busy === 'restore' ? 'Obnovuji…' : 'Obnovit ze zálohy…'}
            </button>
          </div>
          <small className="muted">Záloha obsahuje nastavení, glosáře a paměť překladů. Klíče zařízení a log v ní nejsou.</small>
        </section>
      </div>

      <section className="panel">
        <div className="row">
          <h2 style={{ flex: 1 }}>Log</h2>
          <select value={type} onChange={(e) => setType(e.target.value)} style={{ width: 180 }}>
            <option value="">Všechny události</option>
            {Object.entries(TYPE).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </div>
        <table className="data">
          <thead>
            <tr>
              <th style={{ width: 110 }}>Čas</th>
              <th style={{ width: 100 }}>Událost</th>
              <th style={{ width: 140 }}>Zařízení</th>
              <th>Podrobnosti</th>
            </tr>
          </thead>
          <tbody>
            {logs.map((l) => (
              <tr key={l.id} className={l.ok ? '' : 'bad'}>
                <td>{when(l.ts)}</td>
                <td>{TYPE[l.type] ?? l.type}</td>
                <td>{l.device ?? '—'}</td>
                <td className="msg" title={describe(l)}>
                  {describe(l)}
                </td>
              </tr>
            ))}
            {logs.length === 0 && (
              <tr>
                <td colSpan={4} className="muted">
                  Zatím žádné záznamy.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>
    </>
  )
}
