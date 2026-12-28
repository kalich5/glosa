import { useEffect, useState } from 'react'
import type { GlossaryHit, ResourceStatus, TmMatch } from '@shared/types'
import { MOD, api, errMsg } from '../util'
import { __ } from '@shared/i18n'

export interface Suggestion {
  label: string
  forms: string[]
  score?: number
  source?: string
  kind: 'tm' | 'mt'
}

interface Props {
  glossary: GlossaryHit[]
  suggestions: Suggestion[]
  tmLoaded: boolean
  onApply: (s: Suggestion) => void
  onInsert: (text: string) => void
  /** Proposal for adding a term quickly (a short source and translation of the current string). */
  draft?: { source: string; target: string }
  onTermAdded?: (r: ResourceStatus) => void
}

export function toSuggestions(tm: TmMatch[]): Suggestion[] {
  return tm.map((m) => ({ label: m.origin, forms: m.target, score: m.score, source: m.source, kind: 'tm' }))
}

const scoreClass = (s: number) => (s >= 100 ? 's100' : s >= 90 ? 's90' : s >= 80 ? 's80' : '')

function AddTerm({ draft, onDone }: { draft?: { source: string; target: string }; onDone: (r?: ResourceStatus) => void }) {
  const short = (t?: string) => (t && t.length <= 40 && !t.includes('\n') ? t : '')
  const [src, setSrc] = useState(short(draft?.source))
  const [tgt, setTgt] = useState(short(draft?.target))
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const save = async () => {
    if (!src.trim() || !tgt.trim()) return
    setBusy(true)
    try {
      const cur = await api().ownGlossary()
      const rest = cur.filter((t) => t.source.toLowerCase() !== src.trim().toLowerCase())
      onDone(await api().saveOwnGlossary([...rest, { source: src.trim(), target: tgt.trim() }]))
    } catch (e) {
      setErr(errMsg(e))
      setBusy(false)
    }
  }
  return (
    <form
      className="add-term"
      onSubmit={(e) => {
        e.preventDefault()
        save()
      }}
      onKeyDown={(e) => e.key === 'Escape' && (e.stopPropagation(), onDone())}
    >
      <input aria-label={__('Source term')} placeholder={__('Source (en)')} value={src} onChange={(e) => setSrc(e.target.value)} autoFocus />
      <input aria-label={__('Term translation')} placeholder={__('Translation')} value={tgt} onChange={(e) => setTgt(e.target.value)} />
      {err && <div className="error-box">{err}</div>}
      <div className="row">
        <button type="submit" className="btn sm primary" disabled={busy || !src.trim() || !tgt.trim()}>
          {__('Add to the custom glossary')}
        </button>
        <button type="button" className="btn sm" onClick={() => onDone()}>
          {__('Cancel')}
        </button>
      </div>
    </form>
  )
}

export function SidePanel({ glossary, suggestions, tmLoaded, onApply, onInsert, draft, onTermAdded }: Props) {
  const [adding, setAdding] = useState(false)
  useEffect(() => setAdding(false), [draft?.source])
  return (
    <aside className="side" aria-label={__('Assistant')}>
      <section>
        <h2 className="section-label">{__('Suggestions')}</h2>
        {suggestions.length === 0 && (
          <div className="muted">{tmLoaded ? __('There is no similar translation in the memory. Try AI.') : __('The translation memory is empty – download it in the Resources and AI section.')}</div>
        )}
        {suggestions.map((s, i) => (
          <button key={i} className="sugg" onClick={() => onApply(s)} title={__('Click to use')}>
            <span className="sugg-head">
              {s.kind === 'mt' ? <span className="score mt">{__('AI')}</span> : <span className={`score ${scoreClass(s.score ?? 0)}`}>{s.score} %</span>}
              <span className="origin">{s.label}</span>
              {i < 4 && <span>{MOD}+{i + 1}</span>}
            </span>
            <span className="sugg-text">{s.forms.length > 1 ? s.forms.join(' · ') : s.forms[0]}</span>
            {s.source && s.score !== 100 && <span className="sugg-src">{s.source}</span>}
          </button>
        ))}
      </section>
      <section>
        <div className="row">
          <h2 className="section-label" style={{ flex: 1 }}>
            {__('Glossary')}
          </h2>
          {!adding && (
            <button className="btn sm" title={__('Add a term to the custom glossary')} onClick={() => setAdding(true)}>
              {__('+ Term')}
            </button>
          )}
        </div>
        {adding && (
          <AddTerm
            key={draft?.source}
            draft={draft}
            onDone={(r) => {
              setAdding(false)
              if (r) onTermAdded?.(r)
            }}
          />
        )}
        {glossary.length === 0 && !adding && <div className="muted">{__('No glossary terms.')}</div>}
        {glossary.map((g, i) => (
          <button key={i} className="term" onClick={() => onInsert(g.target)} title={__('Click to insert into the translation')}>
            <div>
              <b>{g.source}</b> <span className="muted">→</span> <span className="target">{g.target}</span>
              {g.pos && <span className="pos">{g.pos}</span>}
            </div>
            {g.description && <div className="desc">{g.description}</div>}
            {g.origin && <div className="origin">{g.origin}{g.check === false ? __(' · hint') : ''}</div>}
          </button>
        ))}
      </section>
    </aside>
  )
}
