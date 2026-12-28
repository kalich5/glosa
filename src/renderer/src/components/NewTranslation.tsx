import { useMemo, useState } from 'react'
import type { PoDocument } from '@shared/types'
import { LOCALES, findLocale, npluralsOf } from '@shared/locales'
import { api, errMsg, strings } from '../util'
import { Modal } from './Dialogs'
import { Icon } from '../icons'

export function guessProject(doc: PoDocument): { kind: 'plugin' | 'theme'; slug: string } {
  const bugs = doc.headers['Report-Msgid-Bugs-To'] ?? ''
  const m = bugs.match(/wordpress\.org\/support\/(plugin|theme)\/([a-z0-9-]+)/i)
  if (m) return { kind: m[1].toLowerCase() as 'plugin' | 'theme', slug: m[2].toLowerCase() }
  const slug = (doc.headers['X-Domain'] || doc.fileName.replace(/\.(pot|po|mo)$/i, '')).toLowerCase().replace(/[^a-z0-9-]/g, '-')
  return { kind: /theme|twenty/.test(slug) ? 'theme' : 'plugin', slug }
}

/** Připraví dokument pro zvolený jazyk: hlavičky a správný počet tvarů množného čísla. */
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

const STEPS = ['Šablona a jazyk', 'Převzít z WordPress.org', 'Výsledek', 'Doplnit AI']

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
    if (needGlossary) list.push({ text: `Stáhnout glosář (${loc.name})`, meta: '', state: 'wait' })
    if (withProject) list.push({ text: `Stáhnout překlady ${kind === 'theme' ? 'motivu' : 'pluginu'} „${slug.trim()}“`, meta: '', state: 'wait' })
    list.push({ text: useCore ? 'Porovnat s pamětí překladů (projekt, jádro a další)' : 'Porovnat s překlady projektu', meta: '', state: 'wait' })
    setTasks(list)
    let i = 0
    try {
      if (needGlossary) {
        setTask(i, { state: 'run' })
        try {
          const r = await api().downloadGlossary()
          setTask(i, { state: 'done', meta: `${r.glossaryCount.toLocaleString('cs-CZ')} termínů` })
        } catch (e) {
          setTask(i, { state: 'fail', meta: 'nepodařilo se' })
        }
        i++
      }
      if (withProject) {
        setTask(i, { state: 'run' })
        try {
          const r = await api().downloadTm(kind as 'plugin' | 'theme', slug.trim(), wp)
          const src = r.tmSources.find((s) => s.id.startsWith(`${kind}-${slug.trim().toLowerCase()}`))
          setTask(i, { state: 'done', meta: src ? strings(src.count) : 'staženo' })
        } catch (e) {
          // Projekt nemusí mít překlad do tohoto jazyka – pokračujeme s ostatními zdroji.
          setTask(i, { state: 'fail', meta: 'nenalezeno' })
          setErr(errMsg(e) + ' Pokračuji bez nich.')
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
      setTask(i, { state: 'done', meta: `${filled.toLocaleString('cs-CZ')} shod na 100 %` })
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
      eyebrow="Nový překlad"
      title={doc.fileName}
      sub={`${strings(doc.entries.length)} · ${guess.kind === 'theme' ? 'šablona motivu' : 'šablona pluginu'}`}
      onClose={onClose}
      closeDisabled={step === 2 && !err}
      footer={
        <>
          {step === 1 && (
            <>
              <span className="spacer" />
              <button className="btn" onClick={onClose}>
                Zrušit
              </button>
              <button className="btn primary lg" onClick={create}>
                Vytvořit a převzít překlady
              </button>
            </>
          )}
          {step === 2 && (
            <>
              <span className="spacer" />
              <span className="muted">Chvíli to potrvá…</span>
            </>
          )}
          {step === 3 && result && (
            <>
              <span className="spacer" />
              <button className="btn lg" onClick={() => onDone(result.doc, result, 'review')}>
                Projít ručně
              </button>
              {result.filled < result.total && (
                <button className="btn primary lg" onClick={() => onDone(result.doc, result, 'batch')}>
                  Doplnit zbytek přes AI
                </button>
              )}
            </>
          )}
        </>
      }
    >
      <ol className="steps" aria-label="Postup">
        {STEPS.map((t, i) => (
          <li key={t} className={i + 1 < step ? 'done' : i + 1 === step ? 'on' : ''}>
            <span className="ln" />
            {i + 1}. {t}
          </li>
        ))}
      </ol>

      {step === 1 && (
        <>
          <div className="grid2">
            <label className="field">
              <span>Cílový jazyk</span>
              <select value={wp} onChange={(e) => setWp(e.target.value)}>
                {LOCALES.map((l) => (
                  <option key={l.wp} value={l.wp}>
                    {l.name} ({l.wp}) · {npluralsOf(l.plural)} {npluralsOf(l.plural) === 1 ? 'tvar' : 'tvary'}
                  </option>
                ))}
              </select>
            </label>
            <div className="field">
              <span>Projekt na WordPress.org</span>
              <div className="key-row">
                <select value={kind} onChange={(e) => setKind(e.target.value as 'plugin' | 'theme' | 'none')} style={{ flex: '0 0 120px' }}>
                  <option value="plugin">Plugin</option>
                  <option value="theme">Motiv</option>
                  <option value="none">Nepřebírat</option>
                </select>
                <input className="mono" value={slug} disabled={kind === 'none'} onChange={(e) => setSlug(e.target.value)} placeholder="slug" />
              </div>
              <small>Odhadnuto z hlavičky šablony – zkontrolujte.</small>
            </div>
          </div>
          <div className="box">
            <span className="h">Co se stane</span>
            <span style={{ color: 'var(--soft)', lineHeight: 1.6 }}>
              Glosa stáhne komunitní překlady projektu z translate.wordpress.org a převezme všechny řetězce, které se shodují na 100 %. Zbytek můžete
              hned poslat do strojového překladu (DeepL, Claude).
            </span>
            <label className="field check">
              <input type="checkbox" checked={useCore} onChange={(e) => setUseCore(e.target.checked)} />
              <span>Použít i překlady jádra WordPressu a dalších projektů v paměti</span>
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
              <span>hotovo</span>
            </div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, flex: 1 }}>
            <div style={{ fontSize: 20, fontWeight: 600 }}>
              Převzato {result.filled.toLocaleString('cs-CZ')} z {result.total.toLocaleString('cs-CZ')} řetězců
            </div>
            <div style={{ color: 'var(--soft)', lineHeight: 1.6 }}>
              {result.filled < result.total
                ? `Zbývá přeložit: ${strings(result.total - result.filled)}. Můžete je doplnit strojovým překladem, nebo projít ručně.`
                : 'Všechno je přeloženo. Stačí zkontrolovat a uložit.'}
            </div>
            <div className="pills">
              {result.filled > 0 && <span className="pill green">{result.filled} z paměti překladů</span>}
              {result.filled < result.total && <span className="pill">{result.total - result.filled} nepřeložených</span>}
              <span className="pill">Plural-Forms: {loc?.name}</span>
            </div>
          </div>
        </div>
      )}

      {err && <div className="error-box">{err}</div>}
    </Modal>
  )
}
