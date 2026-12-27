import { useEffect, useMemo, useState } from 'react'
import type { DeeplGlossaryInfo, GlossaryTerm, ResourceStatus, Settings } from '@shared/types'
import { Modal } from './Dialogs'
import { api, errMsg } from '../util'
import { Icon } from '../icons'

const cz = (n: number) => n.toLocaleString('cs-CZ')
/** „1 termín“, „3 termíny“, „5 termínů“. */
export const terms = (n: number) => `${cz(n)} ${n === 1 ? 'termín' : n >= 2 && n <= 4 ? 'termíny' : 'termínů'}`
const fmt = (d: string | null | undefined) =>
  d ? new Date(d).toLocaleString('cs-CZ', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'nikdy'

/** Přehled glosářů v sekci Zdroje: WordPress.org, vlastní a importované (TBX/CSV). */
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
      if (r.added) setNote(`Importováno: ${terms(r.added)}.`)
      return r.status
    })

  return (
    <section className="panel" style={{ gap: 0 }}>
      <div className="row" style={{ marginBottom: 10 }}>
        <h2 style={{ flex: 1 }}>
          Glosáře · {terms(total)} · {locale}
        </h2>
        <button className="btn sm" disabled={!!busy} onClick={importFile}>
          <Icon name="upload" size={15} /> {busy === 'gimport' ? 'Importuji…' : 'Importovat TBX / CSV…'}
        </button>
        <button className="btn sm" onClick={onEditOwn}>
          <Icon name="note" size={15} /> Vlastní glosář
        </button>
      </div>
      {note && <div className="muted" style={{ paddingBottom: 8 }}>{note}</div>}

      <div className="tm-row">
        <span className="kind">WP.org</span>
        <span className="name">Glosář WordPress.org</span>
        <span className="num">{wporg ? terms(wporg.count) : 'nestaženo'}</span>
        <span className="date">{fmt(wporg?.updatedAt)}</span>
        <button className="btn sm" disabled={!!busy} onClick={() => run('glossary', () => api().downloadGlossary())}>
          <Icon name="download" size={15} /> {busy === 'glossary' ? 'Stahuji…' : wporg ? 'Aktualizovat' : 'Stáhnout'}
        </button>
      </div>
      <div className="inline" style={{ padding: '8px 0' }}>
        <input
          className="mono"
          aria-label="Slug pluginu pro projektový glosář"
          placeholder="glosář pluginu: slug, např. woocommerce"
          value={plugin}
          onChange={(e) => setPlugin(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && plugin.trim() && run('gplugin', () => api().downloadPluginGlossary(plugin.trim()))}
        />
        <button className="btn sm" disabled={!!busy || !plugin.trim()} onClick={() => run('gplugin', () => api().downloadPluginGlossary(plugin.trim()))}>
          <Icon name="download" size={15} /> {busy === 'gplugin' ? 'Stahuji…' : 'Stáhnout glosář pluginu'}
        </button>
      </div>
      <div className="tm-row">
        <span className="kind own">Vlastní</span>
        <span className="name">Vlastní glosář</span>
        <span className="num">{terms(own?.count ?? 0)}</span>
        <span className="date">{fmt(own?.updatedAt)}</span>
        <button className="btn sm" onClick={onEditOwn}>
          Upravit
        </button>
      </div>
      {builtin && (
        <div className="tm-row">
          <span className="kind">Glosa</span>
          <span className="name">Vestavěná terminologie editora překladu</span>
          <span className="num">{terms(builtin.count)}</span>
          <span className="date">součást aplikace</span>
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
                · jen nápověda
              </span>
            )}
          </span>
          <span className="num">{terms(s.count)}</span>
          <span className="date">{fmt(s.updatedAt)}</span>
          <button className="btn icon sm" aria-label="Odebrat" title="Odebrat" disabled={!!busy} onClick={() => run('grm', () => api().removeGlossarySource(s.id))}>
            <Icon name="trash" size={15} />
          </button>
        </div>
      ))}
      <div className="muted" style={{ paddingTop: 10 }}>
        Termíny se zvýrazňují v originálu a ukazují v pravém panelu. Glosář pluginu platí jen pro soubory toho pluginu (podle textové domény). Vestavěná terminologie má přednost před WordPress.org a CSV, ale ustoupí vlastnímu glosáři a glosáři pluginu. Kontrola kvality hlídá všechny kromě TBX; terminologie z TBX (např.
        Microsoft) slouží jen jako nápověda. TBX z Microsoft Terminology si stáhnete na learn.microsoft.com/globalization/reference/microsoft-terminology.
      </div>
    </section>
  )
}

type Row = GlossaryTerm & { key: number }
let seq = 0
const toRows = (t: GlossaryTerm[]): Row[] => t.map((x) => ({ ...x, key: ++seq }))

/** Editor vlastního glosáře + stav glosáře v DeepL. */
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
      setMsg(`Uloženo: ${termsLabel(terms.length)}.`)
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
      setMsg(d.state?.error ? '' : `Glosář v DeepL obsahuje ${terms(d.state?.count ?? 0)}.`)
    } catch (e) {
      setErr(errMsg(e))
    } finally {
      setBusy('')
    }
  }
  const exportCsv = async () => {
    try {
      const p = await api().exportOwnGlossary()
      if (p) setMsg(`Uloženo do ${p}`)
    } catch (e) {
      setErr(errMsg(e))
    }
  }

  const deeplKey = settings?.deeplKeySet
  return (
    <Modal
      wide
      eyebrow="Glosář"
      title={`Vlastní glosář · ${settings?.locale ?? ''}`}
      sub="Vaše závazné termíny: mají přednost před ostatními glosáři, hlídá je kontrola kvality a posílají se AI i do DeepL."
      onClose={() => (!dirty || confirm('Zahodit neuložené změny?')) && onClose()}
      closeDisabled={!!busy}
      footer={
        <>
          <button className="btn" onClick={exportCsv} disabled={!!busy || !rows?.length}>
            <Icon name="download" size={16} /> Export CSV
          </button>
          <span style={{ flex: 1 }} />
          <button className="btn primary" onClick={save} disabled={!!busy || !dirty}>
            {busy === 'save' ? 'Ukládám…' : 'Uložit'}
          </button>
        </>
      }
    >
      {err && <div className="error-box">{err}</div>}
      <div className="row">
        <input placeholder="Hledat termín…" value={q} onChange={(e) => setQ(e.target.value)} style={{ flex: 1 }} />
        <button className="btn" onClick={() => setRows((r) => [{ key: ++seq, source: '', target: '' }, ...(r ?? [])])} disabled={!rows}>
          <Icon name="plus" size={16} /> Přidat termín
        </button>
      </div>
      <div className="gl-table" role="table" aria-label="Termíny">
        <div className="gl-row head" role="row">
          <span>Originál (en)</span>
          <span>Překlad</span>
          <span>Slovní druh</span>
          <span>Poznámka</span>
          <span />
        </div>
        {rows === null && <div className="muted gl-empty">Načítám…</div>}
        {rows?.length === 0 && <div className="muted gl-empty">Zatím žádné termíny. Přidejte první, nebo je vkládejte přímo z editoru tlačítkem „+“ u glosáře.</div>}
        {shown.map((r) => (
          <div key={r.key} className="gl-row" role="row">
            <input aria-label="Originál" value={r.source} onChange={(e) => upd(r.key, { source: e.target.value })} autoFocus={!r.source && !r.target} />
            <input aria-label="Překlad" value={r.target} onChange={(e) => upd(r.key, { target: e.target.value })} />
            <input aria-label="Slovní druh" value={r.pos ?? ''} placeholder="noun, verb…" onChange={(e) => upd(r.key, { pos: e.target.value || undefined })} />
            <input aria-label="Poznámka" value={r.description ?? ''} onChange={(e) => upd(r.key, { description: e.target.value || undefined })} />
            <button className="btn icon sm" aria-label="Smazat" title="Smazat" onClick={() => setRows((x) => x!.filter((y) => y.key !== r.key))}>
              <Icon name="trash" size={15} />
            </button>
          </div>
        ))}
      </div>
      {msg && <div className="muted">{msg}</div>}

      <div className="settings-section" style={{ marginTop: 4 }}>
        <h3>
          Glosář v DeepL{' '}
          {deepl?.state?.error ? (
            <span className="badge amber">Chyba</span>
          ) : deepl?.state?.id ? (
            <span className="badge green">Nahráno</span>
          ) : (
            <span className="badge gray">Nenahráno</span>
          )}
        </h3>
        {!deeplKey ? (
          <small className="muted">Pro glosář v DeepL nejdřív nastavte klíč DeepL.</small>
        ) : !deepl?.enabled ? (
          <small className="muted">Vypnuto v Nastavení → DeepL.</small>
        ) : (
          <>
            <small className="muted">
              K nahrání: {terms(deepl.entries)} · v DeepL {cz(deepl.state?.count ?? 0)} · naposledy {fmt(deepl.state?.at)}. Nahrává se samo před
              překladem, když se glosář změní.
            </small>
            {deepl.state?.error && <div className="error-box">{deepl.state.error}</div>}
          </>
        )}
        <div>
          <button className="btn" disabled={!!busy || !deeplKey || !deepl?.enabled} onClick={upload}>
            <Icon name="upload" size={16} /> {busy === 'deepl' ? 'Nahrávám…' : 'Nahrát do DeepL teď'}
          </button>
        </div>
      </div>
    </Modal>
  )
}
