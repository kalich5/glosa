import { useEffect, useRef, useState } from 'react'
import type { GlossaryHit, PoDocument, WporgHistoryEntry, WporgHistoryItem, WporgList, WporgPart, WporgProjectRow, WporgStatus, WporgSuggestion, WporgVariant } from '@shared/types'
import { checkEntry } from '@shared/qa'
import { api, errMsg, strings } from '../util'
import { Highlight } from './Highlight'
import { Login } from './WporgDialog'

const SITE = 'https://translate.wordpress.org'
const cz = (n: number) => n.toLocaleString('cs-CZ')
const day = (iso: string) => new Date(iso).toLocaleDateString('cs-CZ')
const TABS = [
  ['waiting', 'Ke schválení'],
  ['remaining', 'Nedokončené'],
  ['top', 'Nejpoužívanější'],
  ['consistency', 'Konzistence'],
  ['history', 'Historie']
] as const
type Tab = (typeof TABS)[number][0]
type Opened = (d: PoDocument, ai: boolean) => void

/** Přehled překladů na translate.wordpress.org: projekty → části projektu → čekající návrhy. */
export function WporgPage({ locale, confirmDiscard, onOpened }: { locale: string; confirmDiscard: () => boolean; onOpened: Opened }) {
  const [tab, setTab] = useState<Tab>('waiting')
  const [sort, setSort] = useState<'remaining' | 'percent' | 'most'>('remaining')
  const [unfinished, setUnfinished] = useState(true)
  const [max, setMax] = useState(0)
  const [last, setLast] = useState<Record<string, string>>({})
  const list: WporgList | null = tab === 'consistency' || tab === 'history' ? null : tab === 'remaining' ? sort : tab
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
    if (!list) return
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
  // Kdy jste na projektu naposledy něco odeslali nebo schválili.
  useEffect(() => {
    if (project) return
    api()
      .wporgHistory('')
      .then((h) => setLast(Object.fromEntries([...h].reverse().map((e) => [e.path.split('/').slice(0, 2).join('/'), e.at]))), () => {})
  }, [project])

  // Nejpoužívanější přijdou celé najednou, hledá se v nich místně.
  const q = search.toLowerCase()
  const shown =
    list === 'top' ? rows.filter((r) => (!q || r.name.toLowerCase().includes(q) || r.path.includes(q)) && (!unfinished || r.untranslated > 0) && (!max || r.untranslated <= max)) : rows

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
          {TABS.map(([id, label]) => (
            <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>
              {label}
            </button>
          ))}
        </div>
      </div>
      {tab === 'consistency' && <Consistency />}
      {tab === 'history' && <History locale={locale} />}
      {list && (
        <>
          <form
            style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}
            onSubmit={(e) => {
              e.preventDefault()
              setSearch(input.trim())
            }}
          >
            <select aria-label="Typ projektů" value={kind} onChange={(e) => setKind(e.target.value as 'plugins' | 'themes')}>
              <option value="plugins">Pluginy</option>
              <option value="themes">Šablony</option>
            </select>
            <input style={{ flex: 1, minWidth: 200 }} aria-label="Hledat projekt" placeholder="Hledat projekt a potvrdit klávesou Enter" value={input} onChange={(e) => setInput(e.target.value)} />
            {tab === 'remaining' && (
              <select aria-label="Řazení" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}>
                <option value="remaining">Nejméně zbývá</option>
                <option value="percent">Nejvíc hotové</option>
                <option value="most">Nejvíc zbývá</option>
              </select>
            )}
            {tab === 'top' && (
              <>
                <label className="field check">
                  <input type="checkbox" checked={unfinished} onChange={(e) => setUnfinished(e.target.checked)} />
                  <span>Jen nedokončené</span>
                </label>
                <select aria-label="Nejvýš nepřeložených" value={max} onChange={(e) => setMax(Number(e.target.value))}>
                  <option value={0}>Jakkoli velké</option>
                  {[50, 200, 1000].map((n) => (
                    <option key={n} value={n}>
                      Do {strings(n)}
                    </option>
                  ))}
                </select>
              </>
            )}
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
                      <button className="btn name" onClick={() => setProject(r)} title={r.path}>
                        {r.name}
                      </button>
                      {last[r.path] && <small className="muted"> naposledy {day(last[r.path])}</small>}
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
        </>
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
  onOpened: Opened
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

  const open = async (p: WporgPart, ai: boolean) => {
    if (!confirmDiscard()) return
    setBusy(p.path)
    setErr('')
    try {
      onOpened(await api().wporgOpen(`${SITE}/projects/${p.path}/${locale}/default/`, 'plugin', 'stable'), ai)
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
                  {p.untranslated > 0 && (
                    <button className="btn sm" onClick={() => open(p, true)} disabled={!!busy}>
                      Přeložit s AI
                    </button>
                  )}{' '}
                  <button className="btn sm" onClick={() => open(p, false)} disabled={!!busy}>
                    {busy === p.path ? 'Stahuji…' : 'Otevřít v editoru'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <h2 className="section-label">Co se tu dělalo</h2>
      <History locale={locale} project={project.path} />
    </div>
  )
}

/** Varianty překladu jednoho originálu na WordPress.org. */
function Variants({ text }: { text: string }) {
  const [v, setV] = useState<WporgVariant[] | null>(null)
  const [err, setErr] = useState('')
  useEffect(() => {
    let live = true
    setV(null)
    setErr('')
    api()
      .wporgConsistency(text)
      .then(
        (x) => live && setV(x),
        (e) => live && setErr(errMsg(e))
      )
    return () => {
      live = false
    }
  }, [text])
  if (err) return <div className="error-box">{err}</div>
  if (!v) return <div className="muted">Hledám na WordPress.org…</div>
  if (!v.length) return <div className="muted">Přesně tento originál na WordPress.org zatím přeložený není.</div>
  return (
    <table className="data" aria-label={`Varianty překladu: ${text}`}>
      <thead>
        <tr>
          <th>Překlad</th>
          <th className="num">Výskyty</th>
          <th>Příklady</th>
        </tr>
      </thead>
      <tbody>
        {v.map((x) => (
          <tr key={x.text}>
            <td>
              {x.text} {x.core && <span className="badge green">Jádro</span>}
            </td>
            <td className="num">{cz(x.count)}</td>
            <td>
              {x.examples.map((e) => (
                <div key={e.url}>
                  <a href={SITE + e.url} target="_blank" rel="noreferrer">
                    {e.project}
                  </a>
                </div>
              ))}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function Consistency() {
  const [input, setInput] = useState('')
  const [text, setText] = useState('')
  const [terms, setTerms] = useState<GlossaryHit[] | null>(null)
  useEffect(() => {
    if (!text) return
    let live = true
    setTerms(null)
    api().glossaryFor(text).then((g) => live && setTerms(g), () => live && setTerms([]))
    return () => {
      live = false
    }
  }, [text])
  return (
    <>
      <form
        style={{ display: 'flex', gap: 10 }}
        onSubmit={(e) => {
          e.preventDefault()
          setText(input.trim())
        }}
      >
        <input style={{ flex: 1 }} aria-label="Anglický originál" placeholder="Přesný anglický originál, např. Upgrade to Pro" value={input} onChange={(e) => setInput(e.target.value)} />
        <button className="btn primary" disabled={!input.trim()}>
          Hledat
        </button>
      </form>
      {!text && <div className="muted">Ukáže, jak se stejný text překládá v jádru, pluginech a šablonách, a co k němu říká glosář.</div>}
      {text && (
        <>
          <h2 className="section-label">Glosář</h2>
          {terms && !terms.length && <div className="muted">V glosáři nic není. Glosář WordPress.org se stahuje v části Zdroje a AI.</div>}
          {!!terms?.length && (
            <table className="data" aria-label="Termíny z glosáře">
              <tbody>
                {terms.map((g, n) => (
                  <tr key={n}>
                    <td>{g.source}</td>
                    <td>
                      <b>{g.target}</b>
                    </td>
                    <td className="muted">{[g.pos, g.description, g.origin].filter(Boolean).join(' · ')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <h2 className="section-label">Překlady na WordPress.org</h2>
          <Variants text={text} />
        </>
      )}
    </>
  )
}

const STATUS = { current: ['Schváleno', 'green'], waiting: ['Čeká na schválení', 'amber'], rejected: ['Odmítnuto', 'gray'] } as const

function result(e: WporgHistoryEntry): string {
  if (!e.known) return `odesláno ${strings(e.total)}`
  const parts = [e.current && `schváleno ${cz(e.current)}`, e.waiting && `čeká na schválení ${cz(e.waiting)}`, e.rejected && `odmítnuto ${cz(e.rejected)}`].filter(Boolean)
  return parts.join(', ') || 'beze změny'
}

/** Co se na WordPress.org z této Glosy odeslalo, schválilo a odmítlo a jak se to uložilo. */
function History({ locale, project }: { locale: string; project?: string }) {
  const [input, setInput] = useState('')
  const [rows, setRows] = useState<WporgHistoryEntry[] | null>(null)
  const [open, setOpen] = useState<number | null>(null)
  const [items, setItems] = useState<WporgHistoryItem[] | null>(null)
  const [err, setErr] = useState('')
  useEffect(() => {
    let live = true
    api()
      .wporgHistory(input.trim())
      .then(
        (r) => live && setRows(r),
        (e) => live && setErr(errMsg(e))
      )
    return () => {
      live = false
    }
  }, [input])
  const toggle = async (id: number) => {
    setItems(null)
    setOpen(open === id ? null : id)
    if (open === id) return
    try {
      setItems(await api().wporgHistoryItems(id))
    } catch (e) {
      setErr(errMsg(e))
    }
  }
  const shown = rows?.filter((r) => r.locale === locale && (!project || r.path === project || r.path.startsWith(project + '/')))
  return (
    <>
      {!project && <input aria-label="Hledat v historii" placeholder="Hledat projekt, originál nebo překlad" value={input} onChange={(e) => setInput(e.target.value)} />}
      {err && <div className="error-box">{err}</div>}
      {shown && !shown.length && <div className="muted">{input ? 'Nic jsem nenašel.' : 'Zatím nic. Zapisuje se sem každé odeslání, schválení a odmítnutí z této Glosy.'}</div>}
      {shown?.map((e) => (
        <article key={e.id} className="proposal" aria-label={`${e.path} ${day(e.at)}`}>
          <div className="acts">
            <span style={{ flex: 1 }}>
              <b>{e.path}</b> · {e.action === 'submit' ? 'Odeslání' : 'Kontrola návrhů'}: {result(e)}
              <br />
              <small className="muted">
                {new Date(e.at).toLocaleString('cs-CZ')}
                {e.user && ` · ${e.user}`}
                {e.message && ` · ${e.message}`}
              </small>
            </span>
            {e.known && e.total > 0 && (
              <button className="btn sm" aria-expanded={open === e.id} onClick={() => toggle(e.id)}>
                {open === e.id ? 'Skrýt' : 'Zobrazit řetězce'}
              </button>
            )}
          </div>
          {open === e.id && items && (
            <table className="data">
              <tbody>
                {items.slice(0, 500).map((i, n) => (
                  <tr key={n}>
                    <td className="txt">{i.msgid}</td>
                    <td className="txt">{i.msgstr.join('\n')}</td>
                    <td>
                      <span className={`badge ${STATUS[i.status][1]}`}>{STATUS[i.status][0]}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {open === e.id && items && items.length > 500 && <small className="muted">Zobrazeno prvních 500 z {strings(items.length)}.</small>}
        </article>
      ))}
    </>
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
  const [compare, setCompare] = useState<string | null>(null)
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
  const decide = async (i: WporgSuggestion, status: 'current' | 'rejected') => {
    setDone((d) => ({ ...d, [i.id]: 'busy' }))
    setErrs((x) => drop(x, i.id))
    try {
      await api().wporgReview(part.path, i, status)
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
          <article key={i.id} className={`proposal ${open ? '' : 'done'}`} aria-label={i.msgid}>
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
              <button className="btn sm" aria-expanded={compare === i.id} onClick={() => setCompare(compare === i.id ? null : i.id)}>
                Konzistence
              </button>
              {d === 'current' && <span className="badge green">Schváleno</span>}
              {d === 'rejected' && <span className="badge gray">Odmítnuto</span>}
              {open && i.reject && (
                <button className="btn sm" disabled={!!d || !!busy} onClick={() => decide(i, 'rejected')}>
                  Odmítnout
                </button>
              )}
              {open && i.approve && (
                <button className="btn sm primary" disabled={!!d || !!busy} onClick={() => decide(i, 'current')}>
                  Schválit
                </button>
              )}
            </div>
            {compare === i.id && <Variants text={i.msgid} />}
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
