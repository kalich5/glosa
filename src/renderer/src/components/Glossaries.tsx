import { useEffect, useMemo, useState } from 'react'
import type { DeeplGlossaryInfo, GlossaryTerm, ResourceStatus, Settings } from '@shared/types'
import { Modal } from './Dialogs'
import { api, dateTime, errMsg, num } from '../util'
import { Icon } from '../icons'
import { __, _n } from '@shared/i18n'

/** "1 term", "3 terms". */
export const terms = (n: number) => _n('%s term', '%s terms', n)
const fmt = (d: string | null | undefined) =>
  d ? dateTime(d) : __('never')

/** Overview of glossaries in the Resources section: WordPress.org, custom and imported (TBX/CSV). */
export function GlossarySection({
  st,
  locale,
  busy,
  run,
  onEditOwn
}: {
  st: ResourceStatus | null
  locale: string
  busy: string
  run: (label: string, fn: () => Promise<ResourceStatus>) => Promise<void>
  onEditOwn: () => void
}) {
  const [note, setNote] = useState('')
  const [plugin, setPlugin] = useState('')
  const sources = (st?.glossarySources ?? []).filter((s) => s.locale === locale)
  const wporg = sources.find((s) => s.id === `wporg-${locale}`)
  const own = sources.find((s) => s.editable)
  const builtin = sources.find((s) => s.id.startsWith('builtin-'))
  const others = sources.filter((s) => s !== wporg && s !== own && s !== builtin)
  const total = sources.reduce((a, s) => a + s.count, 0)

  const importFile = () =>
    run('gimport', async () => {
      setNote('')
      const r = await api().importGlossaryFile()
      if (r.added) setNote(__('Imported: %s.', terms(r.added)))
      return r.status
    })

  return (
    <section className="panel" style={{ gap: 0 }}>
      <div className="row" style={{ marginBottom: 10 }}>
        <h2 style={{ flex: 1 }}>
          {__('Glossaries · %1$s · %2$s', terms(total), locale)}
        </h2>
        <button className="btn sm" disabled={!!busy} onClick={importFile}>
          <Icon name="upload" size={15} /> {busy === 'gimport' ? __('Importing…') : __('Import TBX / CSV…')}
        </button>
        <button className="btn sm" onClick={onEditOwn}>
          <Icon name="note" size={15} />{' '}{__('Custom glossary')}
        </button>
      </div>
      {note && <div className="muted" style={{ paddingBottom: 8 }}>{note}</div>}

      <div className="tm-row">
        <span className="kind">WP.org</span>
        <span className="name">{__('WordPress.org glossary')}</span>
        <span className="num">{wporg ? terms(wporg.count) : __('not downloaded')}</span>
        <span className="date">{fmt(wporg?.updatedAt)}</span>
        <button className="btn sm" disabled={!!busy} onClick={() => run('glossary', () => api().downloadGlossary())}>
          <Icon name="download" size={15} /> {busy === 'glossary' ? __('Downloading…') : wporg ? __('Update') : __('Download')}
        </button>
      </div>
      <div className="inline" style={{ padding: '8px 0' }}>
        <input
          className="mono"
          aria-label={__('Plugin slug for the project glossary')}
          placeholder={__('plugin glossary: slug, e.g. woocommerce')}
          value={plugin}
          onChange={(e) => setPlugin(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && plugin.trim() && run('gplugin', () => api().downloadPluginGlossary(plugin.trim()))}
        />
        <button className="btn sm" disabled={!!busy || !plugin.trim()} onClick={() => run('gplugin', () => api().downloadPluginGlossary(plugin.trim()))}>
          <Icon name="download" size={15} /> {busy === 'gplugin' ? __('Downloading…') : __('Download plugin glossary')}
        </button>
      </div>
      <div className="tm-row">
        <span className="kind own">{__('Custom')}</span>
        <span className="name">{__('Custom glossary')}</span>
        <span className="num">{terms(own?.count ?? 0)}</span>
        <span className="date">{fmt(own?.updatedAt)}</span>
        <button className="btn sm" onClick={onEditOwn}>
          {__('Edit')}
        </button>
      </div>
      {builtin && (
        <div className="tm-row">
          <span className="kind">Glosa</span>
          <span className="name">{__('Built-in terminology of the translation editor')}</span>
          <span className="num">{terms(builtin.count)}</span>
          <span className="date">{__('part of the app')}</span>
        </div>
      )}
      {others.map((s) => (
        <div key={s.id} className="tm-row">
          <span className="kind">{s.id.split('-')[0].toUpperCase()}</span>
          <span className="name" title={s.label}>
            {s.label}
            {!s.check && (
              <span className="muted" style={{ fontWeight: 400 }}>
                {' '}
                {__('· hint only')}
              </span>
            )}
          </span>
          <span className="num">{terms(s.count)}</span>
          <span className="date">{fmt(s.updatedAt)}</span>
          <button className="btn icon sm" aria-label={__('Remove')} title={__('Remove')} disabled={!!busy} onClick={() => run('grm', () => api().removeGlossarySource(s.id))}>
            <Icon name="trash" size={15} />
          </button>
        </div>
      ))}
      <div className="muted" style={{ paddingTop: 10 }}>
        {__('Terms are highlighted in the source and shown in the right panel. A plugin glossary applies only to files of that plugin (by text domain). The built-in terminology takes precedence over WordPress.org and CSV, but gives way to the custom glossary and the plugin glossary. The quality check watches all of them except TBX; terminology from TBX (e.g. Microsoft) serves only as a hint. You can download the TBX from Microsoft Terminology at learn.microsoft.com/globalization/reference/microsoft-terminology.')}
      </div>
    </section>
  )
}

type Row = GlossaryTerm & { key: number }
let seq = 0
const toRows = (t: GlossaryTerm[]): Row[] => t.map((x) => ({ ...x, key: ++seq }))

/** Editor of the custom glossary + state of the glossary in DeepL. */
const termsLabel = terms

export function OwnGlossaryDialog({ settings, onClose, onSaved }: { settings: Settings | null; onClose: () => void; onSaved: (r: ResourceStatus) => void }) {
  const [rows, setRows] = useState<Row[] | null>(null)
  const [orig, setOrig] = useState('')
  const [q, setQ] = useState('')
  const [err, setErr] = useState('')
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState('')
  const [deepl, setDeepl] = useState<DeeplGlossaryInfo | null>(null)

  const clean = (r: Row[]) => r.map(({ key: _k, ...t }) => t).filter((t) => t.source.trim() && t.target.trim())
  useEffect(() => {
    api()
      .ownGlossary()
      .then((t) => {
        setRows(toRows(t))
        setOrig(JSON.stringify(t))
      }, (e) => setErr(errMsg(e)))
    api().deeplGlossary().then(setDeepl, () => setDeepl(null))
  }, [])
  const dirty = rows !== null && JSON.stringify(clean(rows)) !== orig

  const shown = useMemo(() => {
    if (!rows) return []
    const s = q.trim().toLowerCase()
    return s ? rows.filter((r) => !r.source || r.source.toLowerCase().includes(s) || r.target.toLowerCase().includes(s)) : rows
  }, [rows, q])

  const upd = (key: number, p: Partial<GlossaryTerm>) => setRows((r) => r!.map((x) => (x.key === key ? { ...x, ...p } : x)))
  const save = async (): Promise<boolean> => {
    if (!rows) return false
    setBusy('save')
    setErr('')
    try {
      const terms = clean(rows)
      const st = await api().saveOwnGlossary(terms)
      setOrig(JSON.stringify(terms))
      setRows(toRows(terms))
      onSaved(st)
      setMsg(__('Saved: %s.', termsLabel(terms.length)))
      api().deeplGlossary().then(setDeepl, () => {})
      return true
    } catch (e) {
      setErr(errMsg(e))
      return false
    } finally {
      setBusy('')
    }
  }
  const upload = async () => {
    if (dirty && !(await save())) return
    setBusy('deepl')
    setErr('')
    try {
      const d = await api().deeplGlossary(true)
      setDeepl(d)
      setMsg(d.state?.error ? '' : __('The glossary in DeepL contains %s.', terms(d.state?.count ?? 0)))
    } catch (e) {
      setErr(errMsg(e))
    } finally {
      setBusy('')
    }
  }
  const exportCsv = async () => {
    try {
      const p = await api().exportOwnGlossary()
      if (p) setMsg(__('Saved to %s', p))
    } catch (e) {
      setErr(errMsg(e))
    }
  }

  const deeplKey = settings?.deeplKeySet
  return (
    <Modal
      wide
      eyebrow={__('Glossary')}
      title={__('Custom glossary · %s', settings?.locale ?? '')}
      sub={__('Your binding terms: they take precedence over other glossaries, the quality check watches them, and they are sent to AI and DeepL.')}
      onClose={() => (!dirty || confirm(__('Discard unsaved changes?'))) && onClose()}
      closeDisabled={!!busy}
      footer={
        <>
          <button className="btn" onClick={exportCsv} disabled={!!busy || !rows?.length}>
            <Icon name="download" size={16} />{' '}{__('Export CSV')}
          </button>
          <span style={{ flex: 1 }} />
          <button className="btn primary" onClick={save} disabled={!!busy || !dirty}>
            {busy === 'save' ? __('Saving…') : __('Save')}
          </button>
        </>
      }
    >
      {err && <div className="error-box">{err}</div>}
      <div className="row">
        <input placeholder={__('Search for a term…')} value={q} onChange={(e) => setQ(e.target.value)} style={{ flex: 1 }} />
        <button className="btn" onClick={() => setRows((r) => [{ key: ++seq, source: '', target: '' }, ...(r ?? [])])} disabled={!rows}>
          <Icon name="plus" size={16} />{' '}{__('Add term')}
        </button>
      </div>
      <div className="gl-table" role="table" aria-label={__('Terms')}>
        <div className="gl-row head" role="row">
          <span>{__('Source (en)')}</span>
          <span>{__('Translation')}</span>
          <span>{__('Part of speech')}</span>
          <span>{__('Note')}</span>
          <span />
        </div>
        {rows === null && <div className="muted gl-empty">{__('Loading…')}</div>}
        {rows?.length === 0 && <div className="muted gl-empty">{__('No terms yet. Add the first one, or add them right from the editor with the “+” button next to the glossary.')}</div>}
        {shown.map((r) => (
          <div key={r.key} className="gl-row" role="row">
            <input aria-label={__('Source')} value={r.source} onChange={(e) => upd(r.key, { source: e.target.value })} autoFocus={!r.source && !r.target} />
            <input aria-label={__('Translation')} value={r.target} onChange={(e) => upd(r.key, { target: e.target.value })} />
            <input aria-label={__('Part of speech')} value={r.pos ?? ''} placeholder="noun, verb…" onChange={(e) => upd(r.key, { pos: e.target.value || undefined })} />
            <input aria-label={__('Note')} value={r.description ?? ''} onChange={(e) => upd(r.key, { description: e.target.value || undefined })} />
            <button className="btn icon sm" aria-label={__('Delete')} title={__('Delete')} onClick={() => setRows((x) => x!.filter((y) => y.key !== r.key))}>
              <Icon name="trash" size={15} />
            </button>
          </div>
        ))}
      </div>
      {msg && <div className="muted">{msg}</div>}

      <div className="settings-section" style={{ marginTop: 4 }}>
        <h3>
          {__('Glossary in DeepL')}{' '}
          {deepl?.state?.error ? (
            <span className="badge amber">{__('Error')}</span>
          ) : deepl?.state?.id ? (
            <span className="badge green">{__('Uploaded')}</span>
          ) : (
            <span className="badge gray">{__('Not uploaded')}</span>
          )}
        </h3>
        {!deeplKey ? (
          <small className="muted">{__('To use a glossary in DeepL, set the DeepL key first.')}</small>
        ) : !deepl?.enabled ? (
          <small className="muted">{__('Turned off in Settings → DeepL.')}</small>
        ) : (
          <>
            <small className="muted">
              {__('To upload: %1$s · in DeepL %2$s · last %3$s. It is uploaded automatically before a translation when the glossary changes.', terms(deepl.entries), num(deepl.state?.count ?? 0), fmt(deepl.state?.at))}
            </small>
            {deepl.state?.error && <div className="error-box">{deepl.state.error}</div>}
          </>
        )}
        <div>
          <button className="btn" disabled={!!busy || !deeplKey || !deepl?.enabled} onClick={upload}>
            <Icon name="upload" size={16} /> {busy === 'deepl' ? __('Uploading…') : __('Upload to DeepL now')}
          </button>
        </div>
      </div>
    </Modal>
  )
}
