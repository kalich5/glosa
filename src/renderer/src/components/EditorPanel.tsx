import { useEffect, useRef, useState } from 'react'
import type { GlossaryHit, MtEngine, PoEntry, QaIssue } from '@shared/types'
import { Highlight } from './Highlight'
import { Icon } from '../icons'
import { MOD, modKey } from '../util'
import { fixTypography } from '@shared/typography'
import { __, _n } from '@shared/i18n'
import { rich } from '../rich'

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
  /** How many untranslated strings have the same source. */
  same: number
  onFillSame: () => void
  registerInsert: (fn: (text: string) => void) => void
}

/** Order of the buttons: free ones first, then paid ones. */
const ENGINE_ORDER: MtEngine[] = ['ollama', 'deepl', 'claude', 'openai']

export function EditorPanel({ entry, labels, glossary, issues, engines, busy, onChange, onMt, onNext, same, onFillSame, registerInsert }: Props) {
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
  const ordered = ENGINE_ORDER.map((id) => engines.find((e) => e.id === id)!).filter(Boolean)
  const refs = entry.reference?.split(/\s+/).filter(Boolean) ?? []

  return (
    <div className="editor">
      {(entry.msgctxt || refs.length > 0) && (
        <div className="tags">
          {entry.msgctxt && (
            <span className="tag">
              {rich('Context: <1>%s</1>', [(c) => <b>{c}</b>], entry.msgctxt)}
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
          {__('Plural:')}{' '}
          <span>
            <Highlight text={entry.msgid_plural} glossary={glossary} />
          </span>
        </div>
      )}
      {entry.extractedComment && (
        <div className="dev-note">
          <Icon name="note" size={16} />
          <span>{__('Developer note: %s', entry.extractedComment)}</span>
        </div>
      )}
      {entry.fuzzy && entry.previous && <div className="prev">{__('Previous source text: %s', entry.previous)}</div>}

      <div className="edit-card">
        <div className="edit-tools">
          {plural && (
            <>
              {entry.msgstr.map((s, i) => (
                <button key={i} className={`chip ${form === i ? 'on' : ''} ${s ? '' : 'miss'}`} onClick={() => setForm(i)} title={s || __('Not filled in')}>
                  {labels[i] ?? __('Form %s', i)}
                </button>
              ))}
              <span className="divider" />
            </>
          )}
          <span className="lbl">{__('Suggest:')}</span>
          {ordered.filter((e) => e.enabled).length === 0 && <span className="muted">{__('no translator is set up (Settings)')}</span>}
          {ordered.filter((e) => e.enabled).map((e) => (
            <button
              key={e.id}
              className="btn sm"
              disabled={!e.enabled || busy !== null}
              title={e.enabled ? __('Suggest a translation (%s)', e.label) : __('%s is not set up – see Settings', e.label)}
              onClick={() => onMt(e.id)}
            >
              {busy === e.id ? __('Translating…') : e.label}
            </button>
          ))}
          <span className="spacer" />
          <button
            className="btn sm ghost"
            title={__('Copy the source (%s+B)', MOD)}
            onClick={() => onChange({ ...entry, msgstr: entry.msgstr.map((_, i) => (i === 0 ? entry.msgid : entry.msgid_plural ?? entry.msgid)) })}
          >
            <Icon name="copy" size={14} />{' '}{__('Source')}
          </button>
        </div>
        <textarea
          ref={area}
          aria-label={plural ? __('Translation – form %s', labels[form] ?? form) : __('Translation')}
          placeholder={__('Write the translation…')}
          value={entry.msgstr[form] ?? ''}
          spellCheck
          lang="cs"
          onChange={(e) => setText(e.target.value)}
          onBlur={(e) => (caret.current = e.currentTarget.selectionStart)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && modKey(e)) {
              e.preventDefault()
              // For a plural, go through all forms first.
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
            title={__('Toggle “needs review” (%s+U)', MOD)}
            onClick={() => onChange({ ...entry, fuzzy: !entry.fuzzy })}
          >
            {!hasText ? __('Not translated') : !complete ? __('Incomplete') : entry.fuzzy ? __('Needs review') : __('Done')}
          </button>
          <span className="spacer" />
          <kbd>{MOD}+Enter</kbd>
          <button className="btn primary" onClick={onNext}>
            {__('Confirm and next')}
          </button>
        </div>
      </div>

      {issues.map((i, k) => (
        <div key={k} className={`issue ${i.level}`}>
          {i.level === 'error' ? __('Error: ') : ''}
          {i.message}
        </div>
      ))}
      {issues.some((i) => i.kind === 'typography') && (
        <button className="btn sm" style={{ alignSelf: 'flex-start' }} onClick={() => onChange({ ...entry, msgstr: entry.msgstr.map(fixTypography) })}>
          {__('Correct the typography')}
        </button>
      )}
      {same > 0 && complete && !entry.fuzzy && (
        <div className="same">
          <span>{_n('The same text is untranslated in %s more place.', 'The same text is untranslated in %s more places.', same)}</span>
          <button className="btn sm" onClick={onFillSame} title={__('The copies will be marked for review, the context may differ.')}>
            {__('Use there too')}
          </button>
        </div>
      )}
      {entry.fuzzy && hasText && <div className="issue warning">{__('The translation is marked for review – confirming it saves it as finished.')}</div>}

      <input
        className="comment-input"
        placeholder={__('Translator\'s note…')}
        value={entry.translatorComment ?? ''}
        onChange={(e) => onChange({ ...entry, translatorComment: e.target.value || undefined })}
      />
    </div>
  )
}
