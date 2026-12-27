import { useEffect, useState } from 'react'
import type { PoDocument, WporgResult, WporgStatus } from '@shared/types'
import { Modal } from './Dialogs'
import { api, errMsg, statusOf, strings } from '../util'
import { Icon } from '../icons'

const projectOf = (doc: PoDocument | null) => {
  const v = doc?.headers['X-Glosa-Wporg']
  if (!v) return null
  const [path, locale] = v.split('|')
  return path && locale ? { path, locale } : null
}

export function Login({ st, setSt, busy, setBusy, setErr }: { st: WporgStatus | null; setSt: (s: WporgStatus) => void; busy: string; setBusy: (b: string) => void; setErr: (e: string) => void }) {
  const act = async (label: string, fn: () => Promise<WporgStatus>) => {
    setBusy(label)
    setErr('')
    try {
      setSt(await fn())
    } catch (e) {
      setErr(errMsg(e))
    } finally {
      setBusy('')
    }
  }
  return (
    <div className="wp-login">
      {st === null ? (
        <span className="muted">Zjišťuji přihlášení…</span>
      ) : st.loggedIn ? (
        <>
          <span className="badge green">Přihlášeno</span>
          <span style={{ flex: 1 }}>{st.user ?? 'WordPress.org'}</span>
          <button className="btn sm" disabled={!!busy} onClick={() => act('logout', () => api().wporgLogout())}>
            Odhlásit
          </button>
        </>
      ) : (
        <>
          <span className="badge gray">Nepřihlášeno</span>
          <span style={{ flex: 1 }} className="muted">
            Heslo zadáte přímo na stránce WordPress.org, Glosa ho nevidí.
          </span>
          <button className="btn sm primary" disabled={!!busy} onClick={() => act('login', () => api().wporgLogin())}>
            {busy === 'login' ? 'Čekám na přihlášení…' : 'Přihlásit se'}
          </button>
        </>
      )}
    </div>
  )
}

/** Otevření překladu projektu z translate.wordpress.org. */
export function WporgOpenDialog({ onClose, onOpened }: { onClose: () => void; onOpened: (d: PoDocument) => void }) {
  const [input, setInput] = useState('')
  const [kind, setKind] = useState<'plugin' | 'theme' | 'core'>('plugin')
  const core = kind === 'core'
  const [track, setTrack] = useState<'stable' | 'dev'>('stable')
  const [busy, setBusy] = useState('')
  const [err, setErr] = useState('')
  const url = /translate\.wordpress\.org/.test(input)
  const go = async () => {
    if (!input.trim() && !core) return
    setBusy('open')
    setErr('')
    try {
      onOpened(await api().wporgOpen(input, kind, track))
    } catch (e) {
      setErr(errMsg(e))
      setBusy('')
    }
  }
  return (
    <Modal
      eyebrow="WordPress.org"
      title="Otevřít překlad z WordPress.org"
      sub="Stáhne aktuální překlad pluginu, motivu nebo jádra WordPressu včetně nepřeložených řetězců. Po dokončení ho můžete odeslat zpět jako návrhy."
      onClose={onClose}
      closeDisabled={!!busy}
      footer={
        <>
          <span style={{ flex: 1 }} />
          <button className="btn" onClick={onClose} disabled={!!busy}>
            Zrušit
          </button>
          <button className="btn primary" onClick={go} disabled={!!busy || (!input.trim() && !core)}>
            <Icon name="download" size={16} /> {busy ? 'Stahuji…' : 'Otevřít'}
          </button>
        </>
      }
    >
      {err && <div className="error-box">{err}</div>}
      {!core && (
      <label className="field">
        <span>Slug nebo odkaz z translate.wordpress.org</span>
        <input
          className="mono"
          autoFocus
          placeholder="např. contact-form-7"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && go()}
        />
      </label>
      )}
      {!url && (
        <div className="row">
          <label className="field" style={{ flex: 1 }}>
            <span>Typ</span>
            <select value={kind} onChange={(e) => setKind(e.target.value as 'plugin' | 'theme' | 'core')}>
              <option value="plugin">Plugin</option>
              <option value="theme">Motiv</option>
              <option value="core">Jádro WordPressu</option>
            </select>
          </label>
          {kind === 'plugin' && (
            <label className="field" style={{ flex: 1 }}>
              <span>Verze</span>
              <select value={track} onChange={(e) => setTrack(e.target.value as 'stable' | 'dev')}>
                <option value="stable">Stabilní (stable)</option>
                <option value="dev">Vývojová (dev)</option>
              </select>
            </label>
          )}
        </div>
      )}
      {core && <small className="muted">Stáhne vývojovou verzi jádra: web, administraci, síť webů a kontinenty a města ({'wp/dev'}, …) jako jeden soubor. Při odeslání dostane každý podprojekt jen své řetězce.</small>}
      <small className="muted">Ke stažení není potřeba přihlášení.</small>
    </Modal>
  )
}

/** Odeslání hotových řetězců na translate.wordpress.org: jako návrhy, editoři překladu i rovnou schválené. */
export function WporgSubmitDialog({ doc, onClose, onDone }: { doc: PoDocument; onClose: () => void; onDone: (msg: string) => void }) {
  const known = projectOf(doc)
  const [st, setSt] = useState<WporgStatus | null>(null)
  const [path, setPath] = useState(known?.path ?? '')
  const [locale, setLocale] = useState(known?.locale ?? '')
  const [busy, setBusy] = useState('')
  const [err, setErr] = useState('')
  const [res, setRes] = useState<WporgResult | null>(null)
  // null = nevíme; true = WordPress.org přihlášenému dovolí ukládat rovnou schválené.
  const [canApprove, setCanApprove] = useState<boolean | null>(null)
  const [approve, setApprove] = useState(true)
  useEffect(() => {
    api().wporgStatus().then(setSt, () => setSt({ loggedIn: false }))
    if (!known) api().getSettings().then((s) => setLocale((l) => l || s.locale))
  }, [])
  useEffect(() => {
    setCanApprove(null)
    const pr = { path: path.trim().replace(/^\/|\/$/g, ''), locale: locale.trim() }
    if (!st?.loggedIn || !pr.path || !pr.locale) return
    let live = true
    const t = setTimeout(() => api().wporgCanApprove(pr).then((v) => live && setCanApprove(v), () => live && setCanApprove(false)), 400)
    return () => {
      live = false
      clearTimeout(t)
    }
  }, [st?.loggedIn, path, locale])
  const approved = !!canApprove && approve
  const done = doc.entries.filter((e) => statusOf(e) === 'translated').length
  const fuzzy = doc.entries.filter((e) => statusOf(e) === 'fuzzy').length

  const send = async () => {
    setBusy('send')
    setErr('')
    try {
      const r = await api().wporgSubmit(doc, { path: path.trim().replace(/^\/|\/$/g, ''), locale: locale.trim() }, approved)
      setRes(r)
      onDone(`Odesláno: ${strings(r.sent)} na WordPress.org${approved ? ' (schválené)' : ''}.`)
    } catch (e) {
      setErr(errMsg(e))
    } finally {
      setBusy('')
    }
  }
  return (
    <Modal
      eyebrow="WordPress.org"
      title="Odeslat překlad na WordPress.org"
      sub={approved ? 'Odesílají se jen hotové řetězce; na WordPress.org se uloží rovnou jako schválené.' : 'Odesílají se jen hotové řetězce; na WordPress.org se objeví jako návrhy ke schválení.'}
      onClose={onClose}
      closeDisabled={!!busy}
      footer={
        <>
          <span style={{ flex: 1 }} />
          <button className="btn" onClick={onClose} disabled={!!busy}>
            {res ? 'Zavřít' : 'Zrušit'}
          </button>
          {!res && (
            <button className="btn primary" onClick={send} disabled={!!busy || !st?.loggedIn || !path.trim() || !locale.trim() || !done}>
              <Icon name="upload" size={16} /> {busy ? 'Odesílám…' : `Odeslat ${strings(done)}`}
            </button>
          )}
        </>
      }
    >
      {err && <div className="error-box">{err}</div>}
      <Login st={st} setSt={setSt} busy={busy} setBusy={setBusy} setErr={setErr} />
      <div className="row">
        <label className="field" style={{ flex: 3 }}>
          <span>Projekt</span>
          <input className="mono" placeholder="wp-plugins/contact-form-7/stable (víc projektů oddělte čárkou)" value={path} onChange={(e) => setPath(e.target.value)} disabled={!!res} />
        </label>
        <label className="field" style={{ flex: 1 }}>
          <span>Jazyk</span>
          <input className="mono" value={locale} onChange={(e) => setLocale(e.target.value)} disabled={!!res} />
        </label>
      </div>
      <small className="muted">
        Hotových řetězců: <b>{done.toLocaleString('cs-CZ')}</b>
        {fuzzy > 0 && <> · {fuzzy.toLocaleString('cs-CZ')} ke kontrole se neodešle</>}. Překlady, které už na WordPress.org stejně jsou, GlotPress přeskočí.
      </small>
      {canApprove && (
        <>
          <label className="field check">
            <input type="checkbox" checked={approve} onChange={(e) => setApprove(e.target.checked)} disabled={!!busy || !!res} />
            <span>Uložit rovnou jako schválené</span>
          </label>
          <small className="muted">Jste editor překladu tohoto projektu. Bez zaškrtnutí půjdou překlady jako návrhy ke schválení.</small>
        </>
      )}
      {res && (
        <div className="ok-box">
          <b>{res.message}</b>
          <div>
            <a href={res.url} target="_blank" rel="noreferrer">
              {approved ? 'Zobrazit překlad na translate.wordpress.org' : 'Zobrazit čekající návrhy na translate.wordpress.org'}
            </a>
          </div>
        </div>
      )}
    </Modal>
  )
}
