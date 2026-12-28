import { useEffect, useRef, useState } from 'react'
import type { GlossaryHit, PoDocument, WporgFeedback, WporgFeedbackForm, WporgFinding, WporgHistoryEntry, WporgHistoryItem, WporgList, WporgPart, WporgProjectRow, WporgStatus, WporgSuggestion, WporgVariant } from '@shared/types'
import { checkEntry } from '@shared/qa'
import { api, day, errMsg, num, strings } from '../util'
import { Highlight } from './Highlight'
import { Login } from './WporgDialog'
import { __, N_, uiLocale } from '@shared/i18n'

const SITE = 'https://translate.wordpress.org'
const TABS = [
  ['waiting', N_('To approve')],
  ['remaining', N_('Unfinished')],
  ['top', N_('Most popular')],
  ['consistency', N_('Consistency')],
  ['history', N_('History')]
] as const
type Tab = (typeof TABS)[number][0]
type Opened = (d: PoDocument, ai: boolean) => void

/** Overview of translations on translate.wordpress.org: projects → project parts → waiting suggestions. */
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
  // A response to an older request (quick tab switching) is dropped.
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
  // When something was last submitted or approved in the project.
  useEffect(() => {
    if (project) return
    api()
      .wporgHistory('')
      .then((h) => setLast(Object.fromEntries([...h].reverse().map((e) => [e.path.split('/').slice(0, 2).join('/'), e.at]))), () => {})
  }, [project])

  // The most popular ones come all at once, they are searched locally.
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
          <h1>{__('WordPress.org overview')}</h1>
          <div className="sub">{__('The state of translations on translate.wordpress.org. Click a project to open its parts and waiting suggestions.')}</div>
        </div>
        <div className="tabs" role="tablist">
          {TABS.map(([id, label]) => (
            <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>
              {__(label)}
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
            <select aria-label={__('Project type')} value={kind} onChange={(e) => setKind(e.target.value as 'plugins' | 'themes')}>
              <option value="plugins">{__('Plugins')}</option>
              <option value="themes">{__('Themes')}</option>
            </select>
            <input style={{ flex: 1, minWidth: 200 }} aria-label={__('Search for a project')} placeholder={__('Search for a project and confirm with Enter')} value={input} onChange={(e) => setInput(e.target.value)} />
            {tab === 'remaining' && (
              <select aria-label={__('Sorting')} value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}>
                <option value="remaining">{__('Least left')}</option>
                <option value="percent">{__('Most complete')}</option>
                <option value="most">{__('Most left')}</option>
              </select>
            )}
            {tab === 'top' && (
              <>
                <label className="field check">
                  <input type="checkbox" checked={unfinished} onChange={(e) => setUnfinished(e.target.checked)} />
                  <span>{__('Unfinished only')}</span>
                </label>
                <select aria-label={__('Untranslated, at most')} value={max} onChange={(e) => setMax(Number(e.target.value))}>
                  <option value={0}>{__('Any size')}</option>
                  {[50, 200, 1000].map((n) => (
                    <option key={n} value={n}>
                      {__('Up to %s', strings(n))}
                    </option>
                  ))}
                </select>
              </>
            )}
            <button className="btn" type="button" onClick={() => load(1)} disabled={busy}>
              {__('Load again')}
            </button>
          </form>
          {err && <div className="error-box">{err}</div>}
          {shown.length > 0 && (
            <table className="data">
              <thead>
                <tr>
                  <th>{__('Project')}</th>
                  <th className="num">{__('Translated')}</th>
                  <th className="num">{__('Untranslated')}</th>
                  <th className="num">{list === 'top' ? __('Waiting') : __('Waiting and needing review')}</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => (
                  <tr key={r.path}>
                    <td>
                      <button className="btn name" onClick={() => setProject(r)} title={r.path}>
                        {r.name}
                      </button>
                      {last[r.path] && <small className="muted">{' '}{__('last time %s', day(last[r.path]))}</small>}
                    </td>
                    <td className="num">{r.percent} %</td>
                    <td className="num">{num(r.untranslated)}</td>
                    <td className="num">{num(r.waiting)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {busy && <div className="muted">{__('Loading…')}</div>}
          {!busy && !err && !shown.length && <div className="muted">{list === 'waiting' && !search ? __('No project has waiting suggestions.') : __('Nothing found.')}</div>}
          {more && !busy && (
            <button className="btn" onClick={() => load(page + 1)}>
              {__('Load more')}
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
  const [audit, setAudit] = useState<WporgPart | null>(null)
  const [busy, setBusy] = useState('')
  const [err, setErr] = useState('')
  // After returning from the suggestions, the counts are loaded again.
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
  if (audit) return <Audit part={audit} name={project.name} locale={locale} onBack={() => setAudit(null)} />
  return (
    <div className="page">
      <div className="page-head">
        <div style={{ flex: 1 }}>
          <h1>{project.name}</h1>
          <div className="sub">{project.path}</div>
        </div>
        <button className="btn" onClick={onBack}>
          {__('Back to the overview')}
        </button>
      </div>
      {err && <div className="error-box">{err}</div>}
      {!parts && !err && <div className="muted">{__('Loading…')}</div>}
      {parts && (
        <table className="data">
          <thead>
            <tr>
              <th>{__('Part')}</th>
              <th className="num">{__('Untranslated')}</th>
              <th className="num">{__('Needs review')}</th>
              <th className="num">{__('Waiting')}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {parts.map((p) => (
              <tr key={p.path}>
                <td>{p.name}</td>
                <td className="num">{num(p.untranslated)}</td>
                <td className="num">{num(p.fuzzy)}</td>
                <td className="num">{num(p.waiting)}</td>
                <td className="num">
                  {p.waiting > 0 && (
                    <button className="btn sm primary" onClick={() => setPart(p)}>
                      {__('Go through suggestions')}
                    </button>
                  )}{' '}
                  {p.untranslated > 0 && (
                    <button className="btn sm" onClick={() => open(p, true)} disabled={!!busy}>
                      {__('Translate with AI')}
                    </button>
                  )}{' '}
                  <button className="btn sm" onClick={() => setAudit(p)} disabled={!!busy}>
                    {__('Check approved')}
                  </button>{' '}
                  <button className="btn sm" onClick={() => open(p, false)} disabled={!!busy}>
                    {busy === p.path ? __('Downloading…') : __('Open in the editor')}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <h2 className="section-label">{__('What was done here')}</h2>
      <History locale={locale} project={project.path} />
    </div>
  )
}

const KINDS = [
  ['all', N_('All')],
  ['error', N_('Errors')],
  ['glossary', N_('Glossary')],
  ['typography', N_('Typography')],
  ['other', N_('Other')]
] as const
const AUDIT_LIMIT = 300

/** Quality check of what is already approved on the web. It only reads. */
function Audit({ part, name, locale, onBack }: { part: WporgPart; name: string; locale: string; onBack: () => void }) {
  const [res, setRes] = useState<{ checked: number; found: WporgFinding[] } | null>(null)
  const [err, setErr] = useState('')
  const [kind, setKind] = useState<(typeof KINDS)[number][0]>('all')
  useEffect(() => {
    let live = true
    api()
      .wporgAudit(part.path)
      .then(
        (r) => live && setRes(r),
        (e) => live && setErr(errMsg(e))
      )
    return () => {
      live = false
    }
  }, [part.path])
  const of = (k: string) => (res?.found ?? []).filter((f) => k === 'all' || f.issues.some((i) => (k === 'error' ? i.level === 'error' : k === 'other' ? !i.kind && i.level !== 'error' : i.kind === k)))
  const shown = of(kind)
  return (
    <div className="page">
      <div className="page-head">
        <div style={{ flex: 1 }}>
          <h1>{__('Check of approved translations')}</h1>
          <div className="sub">
            {name} · {part.name}
          </div>
        </div>
        <button className="btn" onClick={onBack}>
          {__('Back to the project')}
        </button>
      </div>
      {err && <div className="error-box">{err}</div>}
      {!res && !err && <div className="muted">{__('Loading…')}</div>}
      {res && (
        <>
          <div className="muted">{__('Checked: %1$s, something to look at: %2$s. Nothing changes on WordPress.org.', strings(res.checked), num(res.found.length))}</div>
          <div className="filters" role="tablist" aria-label={__('Filter')}>
            {KINDS.map(([k, label]) => (
              <button key={k} role="tab" aria-selected={kind === k} className={`chip ${kind === k ? 'on' : ''}`} onClick={() => setKind(k)}>
                {__(label)}
                <span className="n">{num(of(k).length)}</span>
              </button>
            ))}
          </div>
          {shown.slice(0, AUDIT_LIMIT).map((f, n) => (
            <article key={n} className="proposal" aria-label={f.msgid}>
              <div className="txt">{f.msgid}</div>
              {f.msgstr.map((t, k) => (
                <div key={k} className="txt">
                  <b>{t}</b>
                </div>
              ))}
              {f.issues.map((x, k) => (
                <div key={k} className={`issue ${x.level}`}>
                  {x.message}
                </div>
              ))}
              <small className="muted">
                {f.msgctxt && __('Context: %s', f.msgctxt) + ' · '}
                <a href={`${SITE}/projects/${part.path}/${locale}/default/?${new URLSearchParams({ 'filters[status]': 'current', 'filters[term]': f.msgid })}`} target="_blank" rel="noreferrer">
                  {__('Edit on the web')}
                </a>
              </small>
            </article>
          ))}
          {shown.length > AUDIT_LIMIT && <div className="muted">{__('The first %1$s of %2$s are shown. To go through all of them, open the project in the editor and use the Warnings filter.', num(AUDIT_LIMIT), num(shown.length))}</div>}
          {!shown.length && <div className="muted">{__('Nothing found.')}</div>}
        </>
      )}
    </div>
  )
}

const REASONS: Record<string, string> = {
  style: N_('Style Guide'),
  grammar: N_('Grammar'),
  branding: N_('Branding'),
  glossary: N_('Glossary'),
  punctuation: N_('Punctuation'),
  typo: N_('Typo'),
  ai: N_('Bad quality (AI?)')
}

/** Reasons offered by WordPress.org and a comment for the author of the suggestion. */
function RejectForm({ form, onReject, onCancel }: { form: WporgFeedbackForm; onReject: (f: WporgFeedback) => void; onCancel: () => void }) {
  const [reasons, setReasons] = useState<string[]>([])
  const [comment, setComment] = useState('')
  return (
    <form
      className="box"
      onSubmit={(e) => {
        e.preventDefault()
        onReject({ form, reasons, comment: comment.trim() })
      }}
    >
      <div className="acts">
        {form.reasons.map((r) => (
          <button
            key={r.id}
            type="button"
            className={`chip ${reasons.includes(r.id) ? 'on' : ''}`}
            aria-pressed={reasons.includes(r.id)}
            title={r.explanation}
            onClick={() => setReasons((x) => (x.includes(r.id) ? x.filter((y) => y !== r.id) : [...x, r.id]))}
          >
            {REASONS[r.id] ? __(REASONS[r.id]) : r.name}
          </button>
        ))}
      </div>
      <textarea rows={2} aria-label={__('Comment for the author')} placeholder={__('Comment for the author (optional)')} value={comment} onChange={(e) => setComment(e.target.value)} />
      <div className="acts">
        <small className="muted" style={{ flex: 1 }}>
          {__('The reason and the comment will be public on WordPress.org under your name.')}
        </small>
        <button className="btn sm" type="button" onClick={onCancel}>
          {__('Cancel')}
        </button>
        <button className="btn sm primary" disabled={!reasons.length && !comment.trim()}>
          {__('Reject and send')}
        </button>
      </div>
    </form>
  )
}

/** Translation variants of one source on WordPress.org. */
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
  if (!v) return <div className="muted">{__('Searching on WordPress.org…')}</div>
  if (!v.length) return <div className="muted">{__('Exactly this source is not translated on WordPress.org yet.')}</div>
  return (
    <table className="data" aria-label={__('Translation variants: %s', text)}>
      <thead>
        <tr>
          <th>{__('Translation')}</th>
          <th className="num">{__('Occurrences')}</th>
          <th>{__('Examples')}</th>
        </tr>
      </thead>
      <tbody>
        {v.map((x) => (
          <tr key={x.text}>
            <td>
              {x.text} {x.core && <span className="badge green">{__('Core')}</span>}
            </td>
            <td className="num">{num(x.count)}</td>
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
        <input style={{ flex: 1 }} aria-label={__('English source')} placeholder={__('Exact English source, e.g. Upgrade to Pro')} value={input} onChange={(e) => setInput(e.target.value)} />
        <button className="btn primary" disabled={!input.trim()}>
          {__('Search')}
        </button>
      </form>
      {!text && <div className="muted">{__('Shows how the same text is translated in the core, plugins and themes, and what the glossary says about it.')}</div>}
      {text && (
        <>
          <h2 className="section-label">{__('Glossary')}</h2>
          {terms && !terms.length && <div className="muted">{__('There is nothing in the glossary. You can download the WordPress.org glossary in the Resources and AI section.')}</div>}
          {!!terms?.length && (
            <table className="data" aria-label={__('Glossary terms')}>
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
          <h2 className="section-label">{__('Translations on WordPress.org')}</h2>
          <Variants text={text} />
        </>
      )}
    </>
  )
}

const STATUS = { current: [N_('Approved'), 'green'], waiting: [N_('Waiting for approval'), 'amber'], rejected: [N_('Rejected'), 'gray'] } as const

function result(e: WporgHistoryEntry): string {
  if (!e.known) return __('submitted %s', strings(e.total))
  const parts = [e.current && __('approved %s', num(e.current)), e.waiting && __('waiting for approval %s', num(e.waiting)), e.rejected && __('rejected %s', num(e.rejected))].filter(Boolean)
  return parts.join(', ') || __('no change')
}

/** What was submitted, approved and rejected on WordPress.org from this Glosa and how it was saved. */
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
      {!project && <input aria-label={__('Search in the history')} placeholder={__('Search for a project, source or translation')} value={input} onChange={(e) => setInput(e.target.value)} />}
      {err && <div className="error-box">{err}</div>}
      {shown && !shown.length && <div className="muted">{input ? __('Nothing found.') : __('Nothing yet. Every submission, approval and rejection from this Glosa is recorded here.')}</div>}
      {shown?.map((e) => (
        <article key={e.id} className="proposal" aria-label={`${e.path} ${day(e.at)}`}>
          <div className="acts">
            <span style={{ flex: 1 }}>
              <b>{e.path}</b> · {e.action === 'submit' ? __('Submission') : __('Review of suggestions')}: {result(e)}
              <br />
              <small className="muted">
                {new Date(e.at).toLocaleString(uiLocale())}
                {e.user && ` · ${e.user}`}
                {e.message && ` · ${e.message}`}
              </small>
            </span>
            {e.known && e.total > 0 && (
              <button className="btn sm" aria-expanded={open === e.id} onClick={() => toggle(e.id)}>
                {open === e.id ? __('Hide') : __('Show strings')}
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
                      <span className={`badge ${STATUS[i.status][1]}`}>{__(STATUS[i.status][0])}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {open === e.id && items && items.length > 500 && <small className="muted">{__('Showing the first 500 of %s.', strings(items.length))}</small>}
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
  const [form, setForm] = useState<WporgFeedbackForm | undefined>()
  const [reasonFor, setReasonFor] = useState<string | null>(null)
  const pageSize = useRef(0)
  const slug = part.path.split('/')[1]

  const load = async (fresh: boolean) => {
    setBusy('load')
    setErr('')
    try {
      // Handled suggestions disappear from the web and the others move up, so the page is computed from the unhandled ones.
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
      setForm(r.feedback)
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
  // The approval codes are on the page only after sign-in, so it is loaded again when the sign-in changes.
  useEffect(() => {
    if (st) load(true)
  }, [st?.loggedIn])

  const drop = <T,>(o: Record<string, T>, id: string) => Object.fromEntries(Object.entries(o).filter(([k]) => k !== id))
  const decide = async (i: WporgSuggestion, status: 'current' | 'rejected', feedback?: WporgFeedback) => {
    setReasonFor(null)
    setDone((d) => ({ ...d, [i.id]: 'busy' }))
    setErrs((x) => drop(x, i.id))
    try {
      const r = await api().wporgReview(part.path, i, status, feedback)
      if (r.feedbackError) setErrs((x) => ({ ...x, [i.id]: __('The suggestion is rejected, but the reason was not sent: %s', r.feedbackError) }))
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
          <h1>{__('Waiting suggestions')}</h1>
          <div className="sub">
            {name} · {part.name}
          </div>
        </div>
        <button className="btn" onClick={() => load(true)} disabled={!!busy || deciding}>
          {__('Load again')}
        </button>
        <button className="btn" onClick={onBack} disabled={deciding}>
          {__('Back to the project')}
        </button>
      </div>
      <Login st={st} setSt={setSt} busy={busy} setBusy={setBusy} setErr={setErr} />
      {err && <div className="error-box">{err}</div>}
      {noRight && <div className="muted">{__('You do not have permission to approve suggestions of this project, you can only view them.')}</div>}
      {items?.map((i) => {
        const h = hits[i.id] ?? []
        const issues = checkEntry({ id: 0, msgctxt: i.msgctxt, msgid: i.msgid, msgid_plural: i.msgid_plural, msgstr: i.msgstr, fuzzy: false, flags: [] }, h, [], locale)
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
            {(i.msgctxt || i.comment) && <small className="muted">{[i.msgctxt && __('Context: %s', i.msgctxt), i.comment].filter(Boolean).join(' · ')}</small>}
            {i.warning && <div className="issue warning">{__('WordPress.org reports a warning for this suggestion.')}</div>}
            {issues.map((x, n) => (
              <div key={n} className={`issue ${x.level}`}>
                {x.message}
              </div>
            ))}
            {errs[i.id] && <div className="error-box">{errs[i.id]}</div>}
            <div className="acts">
              <small className="muted" style={{ flex: 1 }}>
                {i.author && __('Author: %s · ', i.author)}
                <a
                  href={`${SITE}/projects/${part.path}/${locale}/default/?filters%5Bstatus%5D=either&filters%5Boriginal_id%5D=${i.originalId}&filters%5Btranslation_id%5D=${i.id}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  {__('Edit on the web')}
                </a>
              </small>
              <button className="btn sm" aria-expanded={compare === i.id} onClick={() => setCompare(compare === i.id ? null : i.id)}>
                {__('Consistency')}
              </button>
              {d === 'current' && <span className="badge green">{__('Approved')}</span>}
              {d === 'rejected' && <span className="badge gray">{__('Rejected')}</span>}
              {open && i.reject && form && (
                <button className="btn sm" disabled={!!d || !!busy} aria-expanded={reasonFor === i.id} onClick={() => setReasonFor(reasonFor === i.id ? null : i.id)}>
                  {__('Reject with a reason…')}
                </button>
              )}
              {open && i.reject && (
                <button className="btn sm" disabled={!!d || !!busy} onClick={() => decide(i, 'rejected')}>
                  {__('Reject')}
                </button>
              )}
              {open && i.approve && (
                <button className="btn sm primary" disabled={!!d || !!busy} onClick={() => decide(i, 'current')}>
                  {__('Approve')}
                </button>
              )}
            </div>
            {open && form && reasonFor === i.id && <RejectForm form={form} onReject={(f) => decide(i, 'rejected', f)} onCancel={() => setReasonFor(null)} />}
            {compare === i.id && <Variants text={i.msgid} />}
          </article>
        )
      })}
      {busy === 'load' && <div className="muted">{__('Loading…')}</div>}
      {items && !items.length && !busy && <div className="muted">{__('No waiting suggestions.')}</div>}
      {more && !busy && (
        <button className="btn" onClick={() => load(false)} disabled={deciding}>
          {__('Load more')}
        </button>
      )}
      {items && items.length > 0 && !more && !busy && <small className="muted">{__('That is all: %s.', strings(items.length))}</small>}
    </div>
  )
}
