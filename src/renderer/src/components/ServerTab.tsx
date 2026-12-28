import { aiName } from '@shared/aiServices'
import { useCallback, useEffect, useState } from 'react'
import type { DeviceInfo, LogEntry, ServerStatus, UsageSummary } from '@shared/api'
import type { ResourceStatus, ServerState } from '@shared/types'
import { api, dateTime, errMsg, num, strings, usd } from '../util'
import { Icon } from '../icons'
import { __, _n, N_ } from '@shared/i18n'
import { rich } from '../rich'

const SETTING: Record<string, string> = {
  locale: N_('language'),
  targetLanguageName: N_('language name'),
  stylePrompt: N_('translation style'),
  deeplFormality: N_('DeepL formality'),
  claudeModel: N_('Claude model'),
  claudeEffort: N_('Claude effort'),
  openaiModel: N_('model of OpenAI or another service'),
  ollamaModel: N_('local AI model'),
  tmThreshold: N_('saving mode')
}
const when = (d: string | null | undefined) =>
  d ? dateTime(d) : '—'

const ENGINE: Record<string, string> = { deepl: 'DeepL', claude: 'Claude', openai: N_('OpenAI and others'), ollama: N_('Local AI') }
const TYPE: Record<string, string> = {
  translate: N_('Translation'),
  save: N_('Saving'),
  export: N_('Export'),
  wporg: 'WordPress.org',
  memory: N_('From memory'),
  tm: N_('Memory'),
  glossary: N_('Glossary'),
  settings: N_('Settings'),
  auth: N_('Sign-in'),
  error: N_('Error')
}

function thisMonth(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

function describe(l: LogEntry): string {
  if (l.type === 'translate') {
    const parts = [l.engine && ENGINE[l.engine] ? __(ENGINE[l.engine]) : l.engine, l.model && l.model !== 'deepl' ? l.model : '', l.items ? strings(l.items) : '']
    if (l.costUsd) parts.push(usd(l.costUsd))
    if (l.ms) parts.push(`${num(Math.round(l.ms / 100) / 10)} s`)
    return parts.filter(Boolean).join(' · ') + (l.message ? ` – ${l.message}` : '')
  }
  const msg = l.type === 'settings' && l.message ? __('Changed: %s', l.message.split(', ').map((k) => (SETTING[k] ? __(SETTING[k]) : k)).join(', ')) : l.message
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
      const parts = [r.glossary ? __('glossary') : '', r.tmUpdated ? __('%s× memory', r.tmUpdated) : '', r.tmRemoved ? __('%s removed', r.tmRemoved) : '']
      setNote(parts.some(Boolean) ? __('Downloaded: %s.', parts.filter(Boolean).join(', ')) : __('The local copy is up to date.'))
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
      if (f) setNote(__('Backup saved: %s', f))
    } catch (e) {
      setErr(errMsg(e))
    } finally {
      setBusy('')
    }
  }

  const restore = async () => {
    if (!confirm(__('Restore the server from a backup? The current glossaries, translation memory and settings on the server will be replaced by the backup. Devices and the log will stay.'))) return
    setBusy('restore')
    setNote('')
    try {
      const r = await api().serverRestore()
      if (r) {
        setNote(__('Restored from the backup – glossaries: %1$s, memory sources: %2$s.', r.glossaries, r.tm))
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
    if (!confirm(__('Revoke the device key “%s”? This device will no longer be able to connect to the server.', d.name))) return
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
            {online ? __('The server is available') : __('The server is unavailable – you are working with the local copy')}
          </h2>
          {note && <span className="ok-text">{note}</span>}
          <button className="btn" onClick={load}>
            {__('Refresh')}
          </button>
          <button className="btn primary" disabled={!!busy} onClick={sync}>
            <Icon name="download" size={16} /> {busy ? __('Synchronizing…') : __('Synchronize')}
          </button>
        </div>
        <div className="srv-grid">
          <div className="kv">
            <small>{__('Connected via')}</small>
            <b>{st ? (st.via === 'lan' ? __('Home network') : __('Cloudflare tunnel')) : '—'}</b>
          </div>
          <div className="kv">
            <small>{__('This device')}</small>
            <b>{st?.device.name ?? '—'}</b>
          </div>
          <div className="kv">
            <small>{__('Last synchronization')}</small>
            <b>{when(state?.lastSync)}</b>
          </div>
          <div className="kv">
            <small>{__('Waiting to be sent')}</small>
            <b>{state?.pending ? _n('%s item', '%s items', state.pending) : __('nothing')}</b>
          </div>
        </div>
        {st && (
          <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
            {st.engines.ollama.enabled && (
              <span className={`badge ${st.engines.ollama.ok ? 'green' : 'gray'}`}>
                {__('Local AI:')}{' '}{st.engines.ollama.ok ? st.engines.ollama.model : st.engines.ollama.error ? __('not running') : st.engines.ollama.model ? __('model is not downloaded') : __('no model selected')}
              </span>
            )}
            <span className={`badge ${st.engines.deepl ? 'green' : 'gray'}`}>
              DeepL: {st.engines.deepl ? (st.deepl ? __('%s characters left', num(st.deepl.limit - st.deepl.count)) : __('key set')) : __('no key')}
            </span>
            <span className={`badge ${st.engines.claudeVia === 'subscription' ? 'green' : st.engines.claude ? 'amber' : 'gray'}`}>
              Claude: {st.engines.claude ? `${st.settings.claudeModel}${st.engines.claudeVia === 'subscription' ? __(' · subscription') : __(' · API')}` : 'nenastaveno'}
            </span>
            {st.engines.openai && <span className="badge amber">{aiName(st.engines.openaiUrl)}: {st.settings.openaiModel}</span>}
            <span className="muted" style={{ marginLeft: 'auto' }}>
              {__('Glosa server %s', st.version)}
            </span>
          </div>
        )}
      </section>

      <div className="grid2">
        <section className="panel">
          <div className="row">
            <h2 style={{ flex: 1 }}>{__('Spending and usage')}</h2>
            <input type="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} style={{ width: 160 }} />
          </div>
          <table className="data">
            <thead>
              <tr>
                <th>{__('Translator')}</th>
                <th className="num">{__('Requests')}</th>
                <th className="num">{__('Strings')}</th>
                <th className="num">{__('Characters / tokens')}</th>
                <th className="num">{__('Price')}</th>
              </tr>
            </thead>
            <tbody>
              {!!usage?.memory && (
                <tr>
                  <td>{__('Translation memory')}</td>
                  <td className="num">—</td>
                  <td className="num">{num(usage.memory)}</td>
                  <td className="num">—</td>
                  <td className="num">{__('free')}</td>
                </tr>
              )}
              {usage?.rows.map((r) => (
                <tr key={r.engine}>
                  <td>{ENGINE[r.engine] ? __(ENGINE[r.engine]) : r.engine}</td>
                  <td className="num">{num(r.requests)}</td>
                  <td className="num">{num(r.items)}</td>
                  <td className="num">{r.engine === 'deepl' ? __('%s chars', num(r.chars)) : __('%s tok.', num(r.inTokens + r.outTokens))}</td>
                  <td className="num">{r.engine === 'ollama' ? __('Free') : r.engine === 'deepl' ? 'Free' : r.engine === 'claude' && st?.engines.claudeVia === 'subscription' && !r.costUsd ? __('subscription') : usd(r.costUsd)}</td>
                </tr>
              ))}
              {usage && usage.rows.length === 0 && !usage.memory && (
                <tr>
                  <td colSpan={5} className="muted">
                    {__('Nothing was translated this month.')}
                  </td>
                </tr>
              )}
            </tbody>
            {usage && (usage.rows.length > 0 || !!usage.memory) && (
              <tfoot>
                <tr>
                  <td colSpan={4}>
                    <b>{__('Total')}</b>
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
              ? __('Claude runs on the subscription – tokens are for your information, they are not paid separately.')
              : __('The price of Claude is an estimate based on the price list and used tokens.')}
          </small>
        </section>

        <section className="panel">
          <h2>{__('Devices')}</h2>
          <table className="data">
            <thead>
              <tr>
                <th>{__('Name')}</th>
                <th>{__('Last seen')}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {devices.map((d) => (
                <tr key={d.id} className={d.revoked ? 'bad' : ''}>
                  <td>
                    {d.name} {st?.device.id === d.id && <span className="badge accent">{__('this one')}</span>}
                  </td>
                  <td>{d.revoked ? __('revoked') : when(d.lastSeen)}</td>
                  <td className="num">
                    {!d.revoked && st?.device.id !== d.id && (
                      <button className="btn sm" onClick={() => revoke(d)}>
                        {__('Revoke')}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <small className="muted">
            {rich('Add a new computer on the server: <1>docker compose exec glosa node server.js device add "Name"</1>', [(c) => <code>{c}</code>])}
          </small>
          <h2>{__('Backup')}</h2>
          <div className="row" style={{ gap: 8 }}>
            <button className="btn" disabled={!!busy || !online} onClick={backup}>
              <Icon name="download" size={16} /> {busy === 'backup' ? __('Downloading…') : __('Download backup…')}
            </button>
            <button className="btn" disabled={!!busy || !online} onClick={restore}>
              <Icon name="upload" size={16} /> {busy === 'restore' ? __('Restoring…') : __('Restore from backup…')}
            </button>
          </div>
          <small className="muted">{__('The backup contains settings, glossaries and the translation memory. It does not include device keys and the log.')}</small>
        </section>
      </div>

      <section className="panel">
        <div className="row">
          <h2 style={{ flex: 1 }}>{__('Log')}</h2>
          <select value={type} onChange={(e) => setType(e.target.value)} style={{ width: 180 }}>
            <option value="">{__('All events')}</option>
            {Object.entries(TYPE).map(([k, v]) => (
              <option key={k} value={k}>
                {__(v)}
              </option>
            ))}
          </select>
        </div>
        <table className="data">
          <thead>
            <tr>
              <th style={{ width: 110 }}>{__('Time')}</th>
              <th style={{ width: 100 }}>{__('Event')}</th>
              <th style={{ width: 140 }}>{__('Device')}</th>
              <th>{__('Details')}</th>
            </tr>
          </thead>
          <tbody>
            {logs.map((l) => (
              <tr key={l.id} className={l.ok ? '' : 'bad'}>
                <td>{when(l.ts)}</td>
                <td>{TYPE[l.type] ? __(TYPE[l.type]) : l.type}</td>
                <td>{l.device ?? '—'}</td>
                <td className="msg" title={describe(l)}>
                  {describe(l)}
                </td>
              </tr>
            ))}
            {logs.length === 0 && (
              <tr>
                <td colSpan={4} className="muted">
                  {__('No records yet.')}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>
    </>
  )
}
