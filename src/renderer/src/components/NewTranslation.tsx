import { useMemo, useState } from 'react'
import type { PoDocument } from '@shared/types'
import { LOCALES, findLocale, npluralsOf } from '@shared/locales'
import { api, errMsg, num, strings } from '../util'
import { Modal } from './Dialogs'
import { terms } from './Glossaries'
import { Icon } from '../icons'
import { __, _n, N_ } from '@shared/i18n'

export function guessProject(doc: PoDocument): { kind: 'plugin' | 'theme'; slug: string } {
  const bugs = doc.headers['Report-Msgid-Bugs-To'] ?? ''
  const m = bugs.match(/wordpress\.org\/support\/(plugin|theme)\/([a-z0-9-]+)/i)
  if (m) return { kind: m[1].toLowerCase() as 'plugin' | 'theme', slug: m[2].toLowerCase() }
  const slug = (doc.headers['X-Domain'] || doc.fileName.replace(/\.(pot|po|mo)$/i, '')).toLowerCase().replace(/[^a-z0-9-]/g, '-')
  return { kind: /theme|twenty/.test(slug) ? 'theme' : 'plugin', slug }
}

/** Prepares the document for the selected language: headers and the right number of plural forms. */
export function retarget(doc: PoDocument, wp: string): PoDocument {
  const loc = findLocale(wp)!
  const n = npluralsOf(loc.plural)
  return {
    ...doc,
    headers: { ...doc.headers, Language: loc.wp, 'Plural-Forms': loc.plural },
    nplurals: n,
    entries: doc.entries.map((e) => {
      const want = e.msgid_plural ? n : 1
      const msgstr = e.msgstr.slice(0, want)
      while (msgstr.length < want) msgstr.push('')
      return { ...e, msgstr }
    })
  }
}

type TaskState = 'wait' | 'run' | 'done' | 'fail'
interface Task {
  text: string
  meta: string
  state: TaskState
}

const STEPS = [N_('Template and language'), N_('Reuse from WordPress.org'), N_('Result'), N_('Fill in with AI')]

export function NewTranslationDialog({
  doc,
  defaultLocale,
  glossaryCount,
  onDone,
  onClose
}: {
  doc: PoDocument
  defaultLocale: string
  glossaryCount: number
  onDone: (doc: PoDocument, summary: { filled: number; total: number }, next: 'review' | 'batch') => void
  onClose: () => void
}) {
  const guess = useMemo(() => guessProject(doc), [doc])
  const [wp, setWp] = useState(findLocale(defaultLocale)?.wp ?? 'cs_CZ')
  const [kind, setKind] = useState<'plugin' | 'theme' | 'none'>(guess.kind)
  const [slug, setSlug] = useState(guess.slug)
  const [useCore, setUseCore] = useState(true)
  const [step, setStep] = useState(1)
  const [tasks, setTasks] = useState<Task[]>([])
  const [err, setErr] = useState('')
  const [result, setResult] = useState<{ doc: PoDocument; filled: number; total: number } | null>(null)

  const setTask = (i: number, t: Partial<Task>) => setTasks((ts) => ts.map((x, k) => (k === i ? { ...x, ...t } : x)))

  const create = async () => {
    setErr('')
    setStep(2)
    const loc = findLocale(wp)!
    const list: Task[] = []
    const withProject = kind !== 'none' && !!slug.trim()
    const needGlossary = !glossaryCount && loc.gp === findLocale(defaultLocale)?.gp
    if (needGlossary) list.push({ text: __('Download glossary (%s)', loc.name), meta: '', state: 'wait' })
    if (withProject) list.push({ text: kind === 'theme' ? __('Download translations of the theme “%s”', slug.trim()) : __('Download translations of the plugin “%s”', slug.trim()), meta: '', state: 'wait' })
    list.push({ text: useCore ? __('Compare with the translation memory (project, core and others)') : __('Compare with the project translations'), meta: '', state: 'wait' })
    setTasks(list)
    let i = 0
    try {
      if (needGlossary) {
        setTask(i, { state: 'run' })
        try {
          const r = await api().downloadGlossary()
          setTask(i, { state: 'done', meta: terms(r.glossaryCount) })
        } catch (e) {
          setTask(i, { state: 'fail', meta: __('failed') })
        }
        i++
      }
      if (withProject) {
        setTask(i, { state: 'run' })
        try {
          const r = await api().downloadTm(kind as 'plugin' | 'theme', slug.trim(), wp)
          const src = r.tmSources.find((s) => s.id.startsWith(`${kind}-${slug.trim().toLowerCase()}`))
          setTask(i, { state: 'done', meta: src ? strings(src.count) : __('downloaded') })
        } catch (e) {
          // The project may have no translation into this language – continue with the other sources.
          setTask(i, { state: 'fail', meta: __('not found') })
          setErr(errMsg(e) + ' ' + __('Continuing without them.'))
        }
        i++
      }
      setTask(i, { state: 'run' })
      const d = retarget(doc, wp)
      const entries = [...d.entries]
      let filled = 0
      for (let k = 0; k < entries.length; k++) {
        const e = entries[k]
        const [top] = await api().tmFor(e.msgid, e.msgctxt, wp)
        const fromProject = top?.origin.toLowerCase().includes(slug.trim().toLowerCase())
        if (top && top.score === 100 && top.target.length === e.msgstr.length && (useCore || fromProject)) {
          entries[k] = { ...e, msgstr: top.target, fuzzy: false }
          filled++
        }
        if (k % 100 === 0) setTask(i, { meta: `${k} / ${entries.length}` })
      }
      setTask(i, { state: 'done', meta: __('%s matches at 100%', num(filled)) })
      api().logMemory(filled, doc.fileName)
      setResult({ doc: { ...d, entries }, filled, total: entries.length })
      setTimeout(() => setStep(3), 500)
    } catch (e) {
      setErr(errMsg(e))
      setTask(i, { state: 'fail' })
    }
  }

  const pct = result ? Math.round((result.filled / Math.max(1, result.total)) * 100) : 0
  const loc = findLocale(wp)

  return (
    <Modal
      eyebrow={__('New translation')}
      title={doc.fileName}
      sub={`${strings(doc.entries.length)} · ${guess.kind === 'theme' ? __('theme template') : __('plugin template')}`}
      onClose={onClose}
      closeDisabled={step === 2 && !err}
      footer={
        <>
          {step === 1 && (
            <>
              <span className="spacer" />
              <button className="btn" onClick={onClose}>
                {__('Cancel')}
              </button>
              <button className="btn primary lg" onClick={create}>
                {__('Create and reuse translations')}
              </button>
            </>
          )}
          {step === 2 && (
            <>
              <span className="spacer" />
              <span className="muted">{__('This will take a while…')}</span>
            </>
          )}
          {step === 3 && result && (
            <>
              <span className="spacer" />
              <button className="btn lg" onClick={() => onDone(result.doc, result, 'review')}>
                {__('Go through by hand')}
              </button>
              {result.filled < result.total && (
                <button className="btn primary lg" onClick={() => onDone(result.doc, result, 'batch')}>
                  {__('Fill in the rest with AI')}
                </button>
              )}
            </>
          )}
        </>
      }
    >
      <ol className="steps" aria-label={__('Progress')}>
        {STEPS.map((t, i) => (
          <li key={t} className={i + 1 < step ? 'done' : i + 1 === step ? 'on' : ''}>
            <span className="ln" />
            {i + 1}. {__(t)}
          </li>
        ))}
      </ol>

      {step === 1 && (
        <>
          <div className="grid2">
            <label className="field">
              <span>{__('Target language')}</span>
              <select value={wp} onChange={(e) => setWp(e.target.value)}>
                {LOCALES.map((l) => (
                  <option key={l.wp} value={l.wp}>
                    {l.name} ({l.wp}) · {_n('%s form', '%s forms', npluralsOf(l.plural))}
                  </option>
                ))}
              </select>
            </label>
            <div className="field">
              <span>{__('Project on WordPress.org')}</span>
              <div className="key-row">
                <select value={kind} onChange={(e) => setKind(e.target.value as 'plugin' | 'theme' | 'none')} style={{ flex: '0 0 120px' }}>
                  <option value="plugin">{__('Plugin')}</option>
                  <option value="theme">{__('Theme')}</option>
                  <option value="none">{__('Do not reuse')}</option>
                </select>
                <input className="mono" value={slug} disabled={kind === 'none'} onChange={(e) => setSlug(e.target.value)} placeholder="slug" />
              </div>
              <small>{__('Guessed from the template header – please check.')}</small>
            </div>
          </div>
          <div className="box">
            <span className="h">{__('What will happen')}</span>
            <span style={{ color: 'var(--soft)', lineHeight: 1.6 }}>
              {__('Glosa downloads the community translations of the project from translate.wordpress.org and reuses all strings that match 100%. You can send the rest straight to machine translation (DeepL, Claude).')}
            </span>
            <label className="field check">
              <input type="checkbox" checked={useCore} onChange={(e) => setUseCore(e.target.checked)} />
              <span>{__('Also use translations of the WordPress core and other projects in the memory')}</span>
            </label>
          </div>
        </>
      )}

      {step === 2 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {tasks.map((t, i) => (
            <div key={i} className={`task ${t.state}`}>
              <span className="mk">{t.state === 'done' ? <Icon name="check" size={14} /> : t.state === 'fail' ? '!' : null}</span>
              <span className="t">{t.text}</span>
              <span className="m">{t.meta}</span>
            </div>
          ))}
        </div>
      )}

      {step === 3 && result && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 28 }}>
          <div className="donut" style={{ background: `conic-gradient(var(--green) 0 ${pct}%, var(--border) ${pct}% 100%)` }}>
            <div>
              <b>{pct} %</b>
              <span>{__('done')}</span>
            </div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, flex: 1 }}>
            <div style={{ fontSize: 20, fontWeight: 600 }}>
              {__('Reused %1$s of %2$s strings', num(result.filled), num(result.total))}
            </div>
            <div style={{ color: 'var(--soft)', lineHeight: 1.6 }}>
              {result.filled < result.total
                ? __('Left to translate: %s. You can fill them in with machine translation, or go through them by hand.', strings(result.total - result.filled))
                : __('Everything is translated. Just review it and save.')}
            </div>
            <div className="pills">
              {result.filled > 0 && <span className="pill green">{__('%s from the translation memory', result.filled)}</span>}
              {result.filled < result.total && <span className="pill">{__('%s untranslated', result.total - result.filled)}</span>}
              <span className="pill">Plural-Forms: {loc?.name}</span>
            </div>
          </div>
        </div>
      )}

      {err && <div className="error-box">{err}</div>}
    </Modal>
  )
}
