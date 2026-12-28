import { useEffect, useState } from 'react'
import type { PoDocument, WporgResult, WporgStatus } from '@shared/types'
import { Modal } from './Dialogs'
import { api, errMsg, num, statusOf, strings } from '../util'
import { rich } from '../rich'
import { Icon } from '../icons'
import { __ } from '@shared/i18n'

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
        <span className="muted">{__('Checking sign-in…')}</span>
      ) : st.loggedIn ? (
        <>
          <span className="badge green">{__('Signed in')}</span>
          <span style={{ flex: 1 }}>{st.user ?? 'WordPress.org'}</span>
          <button className="btn sm" disabled={!!busy} onClick={() => act('logout', () => api().wporgLogout())}>
            {__('Sign out')}
          </button>
        </>
      ) : (
        <>
          <span className="badge gray">{__('Not signed in')}</span>
          <span style={{ flex: 1 }} className="muted">
            {__('You enter the password directly on the WordPress.org page, Glosa does not see it.')}
          </span>
          <button className="btn sm primary" disabled={!!busy} onClick={() => act('login', () => api().wporgLogin())}>
            {busy === 'login' ? __('Waiting for sign-in…') : __('Sign in')}
          </button>
        </>
      )}
    </div>
  )
}

/** Opening a project translation from translate.wordpress.org. */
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
      title={__('Open a translation from WordPress.org')}
      sub={__('Downloads the current translation of a plugin, a theme or the WordPress core including untranslated strings. When finished, you can submit it back as suggestions.')}
      onClose={onClose}
      closeDisabled={!!busy}
      footer={
        <>
          <span style={{ flex: 1 }} />
          <button className="btn" onClick={onClose} disabled={!!busy}>
            {__('Cancel')}
          </button>
          <button className="btn primary" onClick={go} disabled={!!busy || (!input.trim() && !core)}>
            <Icon name="download" size={16} /> {busy ? __('Downloading…') : __('Open')}
          </button>
        </>
      }
    >
      {err && <div className="error-box">{err}</div>}
      {!core && (
      <label className="field">
        <span>{__('Slug or a link from translate.wordpress.org')}</span>
        <input
          className="mono"
          autoFocus
          placeholder={__('e.g. contact-form-7')}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && go()}
        />
      </label>
      )}
      {!url && (
        <div className="row">
          <label className="field" style={{ flex: 1 }}>
            <span>{__('Type')}</span>
            <select value={kind} onChange={(e) => setKind(e.target.value as 'plugin' | 'theme' | 'core')}>
              <option value="plugin">{__('Plugin')}</option>
              <option value="theme">{__('Theme')}</option>
              <option value="core">{__('WordPress core')}</option>
            </select>
          </label>
          {kind === 'plugin' && (
            <label className="field" style={{ flex: 1 }}>
              <span>{__('Version')}</span>
              <select value={track} onChange={(e) => setTrack(e.target.value as 'stable' | 'dev')}>
                <option value="stable">{__('Stable (stable)')}</option>
                <option value="dev">{__('Development (dev)')}</option>
              </select>
            </label>
          )}
        </div>
      )}
      {core && <small className="muted">{__('Downloads the development version of the core: front end, administration, network administration, and continents and cities (wp/dev, …) as one file. When submitting, each subproject gets only its own strings.')}</small>}
      <small className="muted">{__('No sign-in is needed to download.')}</small>
    </Modal>
  )
}

/** Submitting finished strings to translate.wordpress.org: as suggestions, translation editors also directly as approved. */
export function WporgSubmitDialog({ doc, onClose, onDone }: { doc: PoDocument; onClose: () => void; onDone: (msg: string) => void }) {
  const known = projectOf(doc)
  const [st, setSt] = useState<WporgStatus | null>(null)
  const [path, setPath] = useState(known?.path ?? '')
  const [locale, setLocale] = useState(known?.locale ?? '')
  const [busy, setBusy] = useState('')
  const [err, setErr] = useState('')
  const [res, setRes] = useState<WporgResult | null>(null)
  // null = unknown; true = WordPress.org allows the signed-in user to save directly as approved.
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
      onDone(__('Submitted: %1$s to WordPress.org%2$s.', strings(r.sent), approved ? __(' (approved)') : ''))
    } catch (e) {
      setErr(errMsg(e))
    } finally {
      setBusy('')
    }
  }
  return (
    <Modal
      eyebrow="WordPress.org"
      title={__('Submit the translation to WordPress.org')}
      sub={approved ? __('Only finished strings are submitted; WordPress.org saves them directly as approved.') : __('Only finished strings are submitted; on WordPress.org they appear as suggestions waiting for approval.')}
      onClose={onClose}
      closeDisabled={!!busy}
      footer={
        <>
          <span style={{ flex: 1 }} />
          <button className="btn" onClick={onClose} disabled={!!busy}>
            {res ? __('Close') : __('Cancel')}
          </button>
          {!res && (
            <button className="btn primary" onClick={send} disabled={!!busy || !st?.loggedIn || !path.trim() || !locale.trim() || !done}>
              <Icon name="upload" size={16} /> {busy ? __('Submitting…') : __('Submit %s', strings(done))}
            </button>
          )}
        </>
      }
    >
      {err && <div className="error-box">{err}</div>}
      <Login st={st} setSt={setSt} busy={busy} setBusy={setBusy} setErr={setErr} />
      <div className="row">
        <label className="field" style={{ flex: 3 }}>
          <span>{__('Project')}</span>
          <input className="mono" placeholder={__('wp-plugins/contact-form-7/stable (separate multiple projects with a comma)')} value={path} onChange={(e) => setPath(e.target.value)} disabled={!!res} />
        </label>
        <label className="field" style={{ flex: 1 }}>
          <span>{__('Language')}</span>
          <input className="mono" value={locale} onChange={(e) => setLocale(e.target.value)} disabled={!!res} />
        </label>
      </div>
      <small className="muted">
        {rich('Finished strings: <1>%s</1>', [(c) => <b>{c}</b>], num(done))}
        {fuzzy > 0 && ' ' + __('· %s marked for review will not be submitted', num(fuzzy))}. {__('GlotPress skips translations that are already the same on WordPress.org.')}
      </small>
      {canApprove && (
        <>
          <label className="field check">
            <input type="checkbox" checked={approve} onChange={(e) => setApprove(e.target.checked)} disabled={!!busy || !!res} />
            <span>{__('Save directly as approved')}</span>
          </label>
          <small className="muted">{__('You are a translation editor of this project. If unchecked, the translations will be submitted as suggestions waiting for approval.')}</small>
        </>
      )}
      {res && (
        <div className="ok-box">
          <b>{res.message}</b>
          <div>
            <a href={res.url} target="_blank" rel="noreferrer">
              {approved ? __('Show the translation on translate.wordpress.org') : __('Show the waiting suggestions on translate.wordpress.org')}
            </a>
          </div>
        </div>
      )}
    </Modal>
  )
}
