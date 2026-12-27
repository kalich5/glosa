import { useEffect, useRef, useState } from 'react'
import type { GlossaryHit, PoDocument, WporgList, WporgPart, WporgProjectRow, WporgStatus, WporgSuggestion } from '@shared/types'
import { checkEntry } from '@shared/qa'
import { api, errMsg, strings } from '../util'
import { Highlight } from './Highlight'
import { Login } from './WporgDialog'

const SITE = 'https://translate.wordpress.org'
const cz = (n: number) => n.toLocaleString('cs-CZ')
const LISTS: [WporgList, string][] = [
  ['waiting', 'Ke schválení'],
  ['remaining', 'Nedokončené'],
  ['top', 'Nejpoužívanější']
]

/** Přehled překladů na translate.wordpress.org: projekty → části projektu → čekající návrhy. */
export function WporgPage({ locale, confirmDiscard, onOpened }: { locale: string; confirmDiscard: () => boolean; onOpened: (d: PoDocument) => void }) {
  const [list, setList] = useState<WporgList>('waiting')
  const [kind, setKind] = useState<'plugins' | 'themes'>('plugins')
  const [input, setInput] = useState('')
  const [search, setSearch] = useState('')
  const [rows, setRows] = useState<WporgProjectRow[]>([])
  const [page, setPage] = useState(1)
  const [more, setMore] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [project, setProject] = useState<WporgProjectRow | null>(null)
  // Odpověď na starší dotaz (rychlé přepnutí záložky) se zahodí.
  const seq = useRef(0)
  const webSearch = list === 'top' ? '' : search

  const load = async (n: number) => {
    const id = ++seq.current
    setBusy(true)
    setErr('')
    if (n === 1) {
      setRows([])
      setMore(false)
    }
    try {
      const r = await api().wporgProjects(list, kind, n, webSearch)
      if (id !== seq.current) return
      setRows((old) => (n === 1 ? r.rows : [...old, ...r.rows.filter((x) => !old.some((o) => o.path === x.path))]))
      setPage(n)
      setMore(r.more)
    } catch (e) {
      if (id === seq.current) setErr(errMsg(e))
    } finally {
      if (id === seq.current) setBusy(false)
    }
  }
  useEffect(() => {
    load(1)
  }, [list, kind, webSearch, locale])

  // Nejpoužívanější přijdou celé najednou, hledá se v nich místně.
  const q = search.toLowerCase()
  const shown = list === 'top' && q ? rows.filter((r) => r.name.toLowerCase().includes(q) || r.path.includes(q)) : rows

  if (project)
    return (
      <ProjectView
        project={project}
        locale={locale}
        confirmDiscard={confirmDiscard}
        onOpened={onOpened}
        onBack={() => {
          setProject(null)
          load(1)
        }}
      />
    )
  return (
    <div className="page">
      <div className="page-head">
        <div style={{ flex: 1 }}>
          <h1>Přehled WordPress.org</h1>
          <div className="sub">Stav překladů na translate.wordpress.org. Kliknutím na projekt otevřete jeho části a čekající návrhy.</div>
        </div>
        <div className="tabs" role="tablist">
          {LISTS.map(([id, label]) => (
            <button key={id} role="tab" aria-selected={list === id} className={list === id ? 'on' : ''} onClick={() => setList(id)}>
              {label}
            </button>
          ))}
        </div>
      </div>
      <form
        style={{ display: 'flex', gap: 10 }}
        onSubmit={(e) => {
          e.preventDefault()
          setSearch(input.trim())
        }}
      >
        <select aria-label="Typ projektů" value={kind} onChange={(e) => setKind(e.target.value as 'plugins' | 'themes')}>
          <option value="plugins">Pluginy</option>
          <option value="themes">Motivy</option>
        </select>
        <input style={{ flex: 1 }} aria-label="Hledat projekt" placeholder="Hledat projekt a potvrdit klávesou Enter" value={input} onChange={(e) => setInput(e.target.value)} />
        <button className="btn" type="button" onClick={() => load(1)} disabled={busy}>
          Načíst znovu
        </button>
      </form>
      {err && <div className="error-box">{err}</div>}
      {shown.length > 0 && (
        <table className="data">
          <thead>
            <tr>
              <th>Projekt</th>
              <th className="num">Přeloženo</th>
              <th className="num">Nepřeložené</th>
              <th className="num">{list === 'top' ? 'Čekající' : 'Čekající a ke kontrole'}</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.path}>
                <td>
                  <button className="btn sm wrap" onClick={() => setProject(r)} title={r.path}>
                    {r.name}
                  </button>
                </td>
                <td className="num">{r.percent} %</td>
                <td className="num">{cz(r.untranslated)}</td>
                <td className="num">{cz(r.waiting)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {busy && <div className="muted">Načítám…</div>}
      {!busy && !err && !shown.length && <div className="muted">{list === 'waiting' && !search ? 'Žádný projekt nemá čekající návrhy.' : 'Nic jsem nenašel.'}</div>}
      {more && !busy && (
        <button className="btn" onClick={() => load(page + 1)}>
          Načíst další
        </button>
      )}
    </div>
  )
}

function ProjectView({
  project,
  locale,
  confirmDiscard,
  onOpened,
  onBack
}: {
  project: WporgProjectRow
  locale: string
  confirmDiscard: () => boolean
  onOpened: (d: PoDocument) => void
  onBack: () => void
}) {
  const [parts, setParts] = useState<WporgPart[] | null>(null)
  const [part, setPart] = useState<WporgPart | null>(null)
  const [busy, setBusy] = useState('')
  const [err, setErr] = useState('')
  // Po návratu z návrhů se počty načtou znovu.
  useEffect(() => {
    if (part) return
    let live = true
    api()
      .wporgParts(project.path)
      .then(
        (p) => live && setParts(p),
        (e) => live && setErr(errMsg(e))
      )
    return () => {
      live = false
    }
  }, [project.path, part])

  const open = async (p: WporgPart) => {
    if (!confirmDiscard()) return
    setBusy(p.path)
    setErr('')
    try {
      onOpened(await api().wporgOpen(`${SITE}/projects/${p.path}/${locale}/default/`, 'plugin', 'stable'))
    } catch (e) {
      setErr(errMsg(e))
      setBusy('')
    }
  }
  if (part) return <Review part={part} name={project.name} locale={locale} onBack={() => setPart(null)} />
  return (
    <div className="page">
      <div className="page-head">
        <div style={{ flex: 1 }}>
          <h1>{project.name}</h1>
          <div className="sub">{project.path}</div>
        </div>
        <button className="btn" onClick={onBack}>
          Zpět na přehled
        </button>
      </div>
      {err && <div className="error-box">{err}</div>}
      {!parts && !err && <div className="muted">Načítám…</div>}
      {parts && (
        <table className="data">
          <thead>
            <tr>
              <th>Část</th>
              <th className="num">Nepřeložené</th>
              <th className="num">Ke kontrole</th>
              <th className="num">Čekající</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {parts.map((p) => (
              <tr key={p.path}>
                <td>{p.name}</td>
                <td className="num">{cz(p.untranslated)}</td>
                <td className="num">{cz(p.fuzzy)}</td>
                <td className="num">{cz(p.waiting)}</td>
                <td className="num">
                  {p.waiting > 0 && (
                    <button className="btn sm primary" onClick={() => setPart(p)}>
                      Projít návrhy
                    </button>
                  )}{' '}
                  <button className="btn sm" onClick={() => open(p)} disabled={!!busy}>
                    {busy === p.path ? 'Stahuji…' : 'Otevřít v editoru'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}

type Decision = 'busy' | 'current' | 'rejected'

function Review({ part, name, locale, onBack }: { part: WporgPart; name: string; locale: string; onBack: () => void }) {
  const [st, setSt] = useState<WporgStatus | null>(null)
  const [items, setItems] = useState<WporgSuggestion[] | null>(null)
  const [hits, setHits] = useState<Record<string, GlossaryHit[]>>({})
  const [done, setDone] = useState<Record<string, Decision>>({})
  const [errs, setErrs] = useState<Record<string, string>>({})
  const [more, setMore] = useState(false)
  const [busy, setBusy] = useState('')
  const [err, setErr] = useState('')
  const pageSize = useRef(0)
  const slug = part.path.split('/')[1]

  const load = async (fresh: boolean) => {
    setBusy('load')
    setErr('')
    try {
      // Vyřízené návrhy z webu zmizí a další se posunou, stránku proto počítáme z nevyřízených.
      const known = fresh ? [] : (items ?? [])
      const left = known.filter((i) => !done[i.id]).length
      const r = await api().wporgSuggestions(part.path, fresh ? 1 : Math.floor(left / (pageSize.current || 1)) + 1)
      if (fresh) {
        pageSize.current = r.items.length
        setDone({})
        setErrs({})
      }
      const add = r.items.filter((i) => !known.some((k) => k.id === i.id))
      setItems([...known, ...add])
      setMore(r.more)
      const found = await Promise.all(
        add.map(async (i) => [i.id, await api().glossaryFor(i.msgid + (i.msgid_plural ? ' ' + i.msgid_plural : ''), undefined, slug)] as const)
      )
      setHits((h) => ({ ...h, ...Object.fromEntries(found) }))
    } catch (e) {
      setErr(errMsg(e))
    } finally {
      setBusy('')
    }
  }
  useEffect(() => {
    api().wporgStatus().then(setSt, () => setSt({ loggedIn: false }))
  }, [])
  // Kódy pro schválení jsou na stránce jen po přihlášení, po změně přihlášení se tedy načte znovu.
  useEffect(() => {
    if (st) load(true)
  }, [st?.loggedIn])

  const drop = <T,>(o: Record<string, T>, id: string) => Object.fromEntries(Object.entries(o).filter(([k]) => k !== id))
  const decide = async (i: WporgSuggestion, status: 'current' | 'rejected', nonce: string) => {
    setDone((d) => ({ ...d, [i.id]: 'busy' }))
    setErrs((x) => drop(x, i.id))
    try {
      await api().wporgReview(part.path, i.id, status, nonce)
      setDone((d) => ({ ...d, [i.id]: status }))
    } catch (e) {
      setDone((d) => drop(d, i.id))
      setErrs((x) => ({ ...x, [i.id]: errMsg(e) }))
    }
  }

  const deciding = Object.values(done).includes('busy')
  const noRight = !!st?.loggedIn && !!items?.length && !items.some((i) => i.approve)
  return (
    <div className="page">
      <div className="page-head">
        <div style={{ flex: 1 }}>
          <h1>Čekající návrhy</h1>
          <div className="sub">
            {name} · {part.name}
          </div>
        </div>
        <button className="btn" onClick={() => load(true)} disabled={!!busy || deciding}>
          Načíst znovu
        </button>
        <button className="btn" onClick={onBack} disabled={deciding}>
          Zpět na projekt
        </button>
      </div>
      <Login st={st} setSt={setSt} busy={busy} setBusy={setBusy} setErr={setErr} />
      {err && <div className="error-box">{err}</div>}
      {noRight && <div className="muted">Návrhy tohoto projektu nemáte právo schvalovat, můžete si je jen prohlédnout.</div>}
      {items?.map((i) => {
        const h = hits[i.id] ?? []
        const issues = checkEntry({ id: 0, msgctxt: i.msgctxt, msgid: i.msgid, msgid_plural: i.msgid_plural, msgstr: i.msgstr, fuzzy: false, flags: [] }, h)
        const d = done[i.id]
        const open = !d || d === 'busy'
        return (
          <article key={i.id} className={`sugg ${open ? '' : 'done'}`} aria-label={i.msgid}>
            <div className="txt">
              <Highlight text={i.msgid} glossary={h} />
            </div>
            {i.msgid_plural && (
              <div className="txt">
                <Highlight text={i.msgid_plural} glossary={h} />
              </div>
            )}
            {i.msgstr.map((t, n) => (
              <div key={n} className="txt">
                <b>{t}</b>
              </div>
            ))}
            {(i.msgctxt || i.comment) && <small className="muted">{[i.msgctxt && `Kontext: ${i.msgctxt}`, i.comment].filter(Boolean).join(' · ')}</small>}
            {i.warning && <div className="issue warning">WordPress.org u návrhu hlásí varování.</div>}
            {issues.map((x, n) => (
              <div key={n} className={`issue ${x.level}`}>
                {x.message}
              </div>
            ))}
            {errs[i.id] && <div className="error-box">{errs[i.id]}</div>}
            <div className="acts">
              <small className="muted" style={{ flex: 1 }}>
                {i.author && `Autor: ${i.author} · `}
                <a
                  href={`${SITE}/projects/${part.path}/${locale}/default/?filters%5Bstatus%5D=either&filters%5Boriginal_id%5D=${i.originalId}&filters%5Btranslation_id%5D=${i.id}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  Upravit na webu
                </a>
              </small>
              {d === 'current' && <span className="badge green">Schváleno</span>}
              {d === 'rejected' && <span className="badge gray">Odmítnuto</span>}
              {open && i.reject && (
                <button className="btn sm" disabled={!!d || !!busy} onClick={() => decide(i, 'rejected', i.reject!)}>
                  Odmítnout
                </button>
              )}
              {open && i.approve && (
                <button className="btn sm primary" disabled={!!d || !!busy} onClick={() => decide(i, 'current', i.approve!)}>
                  Schválit
                </button>
              )}
            </div>
          </article>
        )
      })}
      {busy === 'load' && <div className="muted">Načítám…</div>}
      {items && !items.length && !busy && <div className="muted">Žádné čekající návrhy.</div>}
      {more && !busy && (
        <button className="btn" onClick={() => load(false)} disabled={deciding}>
          Načíst další
        </button>
      )}
      {items && items.length > 0 && !more && !busy && <small className="muted">To je vše: {strings(items.length)}.</small>}
    </div>
  )
}
