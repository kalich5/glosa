import { useEffect, useRef, useState } from 'react'
import type { GlossaryHit, MtEngine, PoEntry, QaIssue } from '@shared/types'
import { Highlight } from './Highlight'
import { Icon } from '../icons'
import { MOD, modKey } from '../util'

interface Props {
  entry: PoEntry
  labels: string[]
  glossary: GlossaryHit[]
  issues: QaIssue[]
  engines: { id: MtEngine; label: string; enabled: boolean }[]
  busy: MtEngine | null
  onChange: (e: PoEntry) => void
  onMt: (engine: MtEngine) => void
  onNext: () => void
  registerInsert: (fn: (text: string) => void) => void
}

/** Pořadí tlačítek: nejdřív zdarma, pak placené. */
const ENGINE_ORDER: MtEngine[] = ['ollama', 'deepl', 'claude', 'openai']

export function EditorPanel({ entry, labels, glossary, issues, engines, busy, onChange, onMt, onNext, registerInsert }: Props) {
  const area = useRef<HTMLTextAreaElement>(null)
  const [form, setForm] = useState(0)
  const caret = useRef<number | null>(null)

  useEffect(() => {
    setForm(0)
    caret.current = null
    area.current?.focus()
  }, [entry.id])

  useEffect(() => {
    registerInsert((text) => {
      const cur = entry.msgstr[form] ?? ''
      const at = caret.current ?? cur.length
      const sep = caret.current === null && cur && !cur.endsWith(' ') ? ' ' : ''
      const msgstr = [...entry.msgstr]
      msgstr[form] = cur.slice(0, at) + sep + text + cur.slice(at)
      onChange({ ...entry, msgstr })
      area.current?.focus()
    })
  })

  const setText = (v: string) => {
    const msgstr = [...entry.msgstr]
    msgstr[form] = v
    onChange({ ...entry, msgstr })
  }

  const plural = entry.msgstr.length > 1
  const hasText = entry.msgstr.some((s) => s)
  const complete = entry.msgstr.every((s) => s)
  const formLabel = (msg: string) => (plural ? msg.replace(/\(tvar (\d+)\)/, (_, n) => `(tvar ${labels[Number(n) - 1] ?? n})`) : msg)
  const ordered = ENGINE_ORDER.map((id) => engines.find((e) => e.id === id)!).filter(Boolean)
  const refs = entry.reference?.split(/\s+/).filter(Boolean) ?? []

  return (
    <div className="editor">
      {(entry.msgctxt || refs.length > 0) && (
        <div className="tags">
          {entry.msgctxt && (
            <span className="tag">
              Kontext: <b>{entry.msgctxt}</b>
            </span>
          )}
          {refs.slice(0, 2).map((r) => (
            <span key={r} className="tag mono" title={refs.join('\n')}>
              {r}
            </span>
          ))}
          {refs.length > 2 && <span className="tag">+{refs.length - 2}</span>}
        </div>
      )}

      <div className={`source ${entry.msgid.length > 160 ? 'long' : ''}`}>
        <Highlight text={entry.msgid} glossary={glossary} />
      </div>
      {entry.msgid_plural && (
        <div className="source-plural">
          Množné číslo:{' '}
          <span>
            <Highlight text={entry.msgid_plural} glossary={glossary} />
          </span>
        </div>
      )}
      {entry.extractedComment && (
        <div className="dev-note">
          <Icon name="note" size={16} />
          <span>Poznámka vývojáře: {entry.extractedComment}</span>
        </div>
      )}
      {entry.fuzzy && entry.previous && <div className="prev">Předchozí znění originálu: {entry.previous}</div>}

      <div className="edit-card">
        <div className="edit-tools">
          {plural && (
            <>
              {entry.msgstr.map((s, i) => (
                <button key={i} className={`chip ${form === i ? 'on' : ''} ${s ? '' : 'miss'}`} onClick={() => setForm(i)} title={s || 'Nevyplněno'}>
                  {labels[i] ?? `Tvar ${i}`}
                </button>
              ))}
              <span className="divider" />
            </>
          )}
          <span className="lbl">Navrhnout:</span>
          {ordered.filter((e) => e.enabled).length === 0 && <span className="muted">žádný překladač není nastaven (Nastavení)</span>}
          {ordered.filter((e) => e.enabled).map((e) => (
            <button
              key={e.id}
              className="btn sm"
              disabled={!e.enabled || busy !== null}
              title={e.enabled ? `Navrhnout překlad (${e.label})` : `${e.label} není nastaveno – viz Nastavení`}
              onClick={() => onMt(e.id)}
            >
              {busy === e.id ? 'Překládám…' : e.label}
            </button>
          ))}
          <span className="spacer" />
          <button
            className="btn sm ghost"
            title={`Zkopírovat originál (${MOD}+B)`}
            onClick={() => onChange({ ...entry, msgstr: entry.msgstr.map((_, i) => (i === 0 ? entry.msgid : entry.msgid_plural ?? entry.msgid)) })}
          >
            <Icon name="copy" size={14} /> Originál
          </button>
        </div>
        <textarea
          ref={area}
          aria-label={plural ? `Překlad – tvar ${labels[form] ?? form}` : 'Překlad'}
          placeholder="Napište překlad…"
          value={entry.msgstr[form] ?? ''}
          spellCheck
          lang="cs"
          onChange={(e) => setText(e.target.value)}
          onBlur={(e) => (caret.current = e.currentTarget.selectionStart)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && modKey(e)) {
              e.preventDefault()
              // U množného čísla nejdřív projdeme všechny tvary.
              if (plural && form < entry.msgstr.length - 1 && !entry.msgstr[form + 1]) setForm(form + 1)
              else onNext()
            } else if (e.key === 'Tab' && plural && !e.shiftKey && form < entry.msgstr.length - 1) {
              e.preventDefault()
              setForm(form + 1)
            }
          }}
        />
        <div className="edit-foot">
          <button
            className={`fuzzy-btn ${!hasText ? 'empty' : entry.fuzzy || !complete ? 'fz' : ''}`}
            title={`Přepnout „ke kontrole“ (${MOD}+U)`}
            onClick={() => onChange({ ...entry, fuzzy: !entry.fuzzy })}
          >
            {!hasText ? 'Nepřeloženo' : !complete ? 'Neúplné' : entry.fuzzy ? 'Ke kontrole' : 'Hotovo'}
          </button>
          <span className="spacer" />
          <kbd>{MOD}+Enter</kbd>
          <button className="btn primary" onClick={onNext}>
            Potvrdit a další
          </button>
        </div>
      </div>

      {issues.map((i, k) => (
        <div key={k} className={`issue ${i.level}`}>
          {i.level === 'error' ? 'Chyba: ' : ''}
          {formLabel(i.message)}
        </div>
      ))}
      {entry.fuzzy && hasText && <div className="issue warning">Překlad je označen ke kontrole – po potvrzení se uloží jako hotový.</div>}

      <input
        className="comment-input"
        placeholder="Poznámka překladatele…"
        value={entry.translatorComment ?? ''}
        onChange={(e) => onChange({ ...entry, translatorComment: e.target.value || undefined })}
      />
    </div>
  )
}
