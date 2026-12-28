import { aiName } from '@shared/aiServices'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { DeeplUsage, GlossaryHit, MtEngine, PoDocument, PoEntry, QaIssue, ResourceStatus, ServerState, Settings, TranslateItem, TranslateUsage } from '@shared/types'
import { estimateClaudeCost } from '@shared/pricing'
import { guessDomain } from '@shared/locales'
import { checkEntry } from '@shared/qa'
import { api, errMsg, MOD, modKey, ollamaOff, pluralLabels, sourceText, statusOf, strings } from './util'
import { EntryList } from './components/EntryList'
import { EditorPanel } from './components/EditorPanel'
import { WporgOpenDialog, WporgSubmitDialog } from './components/WporgDialog'
import { WporgPage } from './components/WporgPage'
import { describeUpdate, installNow, useUpdateState } from './components/Updates'
import { SidePanel, type Suggestion, toSuggestions } from './components/SidePanel'
import { NewTranslationDialog } from './components/NewTranslation'
import { BatchDialog, type BatchOptions, ExportDialog, ResourcesPage, SettingsDialog } from './components/Dialogs'
import { Home } from './components/Home'
import { Icon } from './icons'
import { forgetRecent, loadRecent, rememberRecent, type RecentFile } from './recent'

const monthKey = () => 'glosa.spend.' + new Date().toISOString().slice(0, 7)
const loadMonthUsd = () => Number(localStorage.getItem(monthKey()) ?? 0) || 0

type Filter = 'all' | 'untranslated' | 'fuzzy' | 'issues' | 'translated'
type View = 'home' | 'editor' | 'resources' | 'wporg'

const toItem = (e: PoEntry): TranslateItem => ({
  id: e.id,
  msgctxt: e.msgctxt,
  msgid: e.msgid,
  msgid_plural: e.msgid_plural,
  comment: e.extractedComment
})

type Snap = { entries: PoEntry[]; sel: number | null }

export default function App() {
  const [doc, setDoc] = useState<PoDocument | null>(null)
  const [dirty, setDirty] = useState(false)
  const [selectedId, setSelectedId] = useState<number | null>(null)
  // Zpět/znovu přes celý soubor: snímky řetězců (sdílí nezměněné položky, takže jsou levné).
  const docRef = useRef(doc)
  docRef.current = doc
  const selRef = useRef(selectedId)
  selRef.current = selectedId
  const hist = useRef<{ past: Snap[]; future: Snap[]; saved: PoEntry[] | null; lastId?: number; lastAt: number }>({ past: [], future: [], saved: null, lastAt: 0 })
  const [filter, setFilter] = useState<Filter>('all')
  const [search, setSearch] = useState('')
  const [settings, setSettings] = useState<Settings | null>(null)
  const [res, setRes] = useState<ResourceStatus | null>(null)
  const upd = useUpdateState()
  const [dialog, setDialog] = useState<'settings' | 'batch' | 'new' | 'export' | 'wporg-open' | 'wporg-submit' | null>(null)
  const [view, setView] = useState<View>('home')
  const [recent, setRecent] = useState<RecentFile[]>(loadRecent)
  const [monthUsd, setMonthUsd] = useState(loadMonthUsd)
  const [toast, setToast] = useState<{ text: string; error?: boolean } | null>(null)
  const [glossary, setGlossary] = useState<GlossaryHit[]>([])
  const [tmSugg, setTmSugg] = useState<Suggestion[]>([])
  const [mtSugg, setMtSugg] = useState<Record<number, Suggestion[]>>({})
  const [mtBusy, setMtBusy] = useState<MtEngine | null>(null)
  const [batch, setBatch] = useState<{ done: number; total: number; tm: number; usd: number } | null>(null)
  const [batchError, setBatchError] = useState('')
  const [spend, setSpend] = useState({ usd: 0, deeplChars: 0, localTokens: 0 })
  const [deepl, setDeepl] = useState<DeeplUsage | null>(null)
  const [srv, setSrv] = useState<ServerState | null>(null)
  const [resTab, setResTab] = useState<{ tab: 'data' | 'ai' | 'server' } | undefined>()
  const cancelBatch = useRef(false)
  // Pořadí otevřeného souboru: překlad, který dorazí po otevření jiného souboru, se zahodí.
  const opened = useRef(0)
  // Mění se jen s novou sadou originálů, ne při psaní překladu.
  const [fileRev, setFileRev] = useState(0)
  const [terms, setTerms] = useState<Map<number, GlossaryHit[]>>(new Map())
  const insertFn = useRef<(t: string) => void>(() => {})
  const searchRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    api().getSettings().then(setSettings)
    api().resourceStatus().then(setRes)
    api().serverState().then(setSrv)
  }, [])

  // Po synchronizaci se serverem obnovíme nastavení (stav klíčů, modely) a počty v glosáři a paměti.
  const lastSync = useRef<string | null>(null)
  useEffect(
    () =>
      api().onServerState((s) => {
        setSrv(s)
        if (s.lastSync !== lastSync.current) {
          lastSync.current = s.lastSync
          api().getSettings().then(setSettings)
          api().resourceStatus().then(setRes)
        }
      }),
    []
  )

  const refreshDeepl = useCallback(() => {
    api()
      .deeplUsage()
      .then(setDeepl)
      .catch(() => setDeepl(null))
  }, [])
  useEffect(() => {
    if (settings?.deeplKeySet) refreshDeepl()
    else setDeepl(null)
  }, [settings?.deeplKeySet, refreshDeepl])

  const addUsage = useCallback((u: TranslateUsage) => {
    setSpend((s) => ({
      usd: s.usd + (u.costUsd ?? 0),
      deeplChars: s.deeplChars + (u.chars ?? 0),
      localTokens: s.localTokens + (u.engine === 'ollama' ? (u.inputTokens ?? 0) + (u.outputTokens ?? 0) : 0)
    }))
    // Lokálně odečteme, ať je počítadlo aktuální i bez dalšího dotazu na DeepL.
    if (u.costUsd) {
      const v = loadMonthUsd() + u.costUsd
      localStorage.setItem(monthKey(), String(v))
      setMonthUsd(v)
    }
    if (u.chars) setDeepl((d) => (d ? { ...d, count: d.count + u.chars! } : d))
  }, [])

  useEffect(() => {
    api().setDirty(dirty)
    document.title = doc ? `${dirty ? '● ' : ''}${doc.fileName} – Glosa` : 'Glosa'
  }, [dirty, doc?.fileName])

  const notify = useCallback((text: string, error = false) => {
    setToast({ text, error })
    setTimeout(() => setToast((t) => (t?.text === text ? null : t)), error ? 8000 : 3000)
  }, [])

  // ---------- Soubory ----------

  const confirmDiscard = () => !dirty || window.confirm('Máte neuložené změny. Pokračovat bez uložení?')

  const loaded = (d: PoDocument) => {
    opened.current++
    setFileRev((n) => n + 1)
    setBatch(null)
    setBatchError('')
    hist.current = { past: [], future: [], saved: d.entries, lastAt: 0 }
    setDoc(d)
    setDirty(false)
    setMtSugg({})
    setFilter('all')
    setSearch('')
    setSelectedId(d.entries.find((e) => statusOf(e) !== 'translated')?.id ?? d.entries[0]?.id ?? null)
    setRecent(rememberRecent(d))
    // Šablona .pot → nabídnout vytvoření překladu pro zvolený jazyk.
    if (d.isTemplate) setDialog('new')
    else {
      setDialog((x) => (x === 'settings' ? x : null)) // ostatní dialogy patří předchozímu souboru
      setView('editor')
    }
  }

  const open = async () => {
    if (!confirmDiscard()) return
    try {
      const d = await api().openFile()
      if (d) loaded(d)
    } catch (e) {
      notify(errMsg(e), true)
    }
  }

  const openPath = useCallback(
    async (p: string) => {
      try {
        loaded(await api().openPath(p))
      } catch (e) {
        notify(errMsg(e), true)
      }
    },
    [notify]
  )

  // Soubor otevřený z Průzkumníka, když už Glosa běží.
  useEffect(() => api().onOpenRequest((p) => confirmDiscard() && openPath(p)), [openPath, dirty])

  const save = async (saveAs = false) => {
    if (!doc) return
    const file = opened.current
    try {
      const r = await api().saveFile(doc, saveAs)
      if (!r || file !== opened.current) return
      const fileName = r.path.split(/[\\/]/).pop()!
      const saved = { path: r.path, fileName, isTemplate: false }
      // Co uživatel napsal během ukládání, zůstane a dál se počítá jako neuložené.
      setDoc((d) => (d ? { ...d, ...saved } : d))
      hist.current.saved = doc.entries
      setRecent(rememberRecent({ ...doc, ...saved }))
      setDirty(docRef.current?.entries !== doc.entries)
      notify(`Uloženo: ${fileName}${settings?.compileMoOnSave ? ' (+ .mo)' : ''}`)
    } catch (e) {
      notify(errMsg(e), true)
    }
  }

  // ---------- Odvozená data ----------

  const project = doc ? guessDomain(doc) : undefined

  // Termíny glosáře pro celý soubor, aby je hlídal i filtr „Upozornění“.
  useEffect(() => {
    setTerms(new Map())
    if (!doc) return
    let alive = true
    const ids = doc.entries.map((e) => e.id)
    api()
      .glossaryForAll(doc.entries.map(sourceText), doc.headers['Language'], project)
      .then((all) => alive && setTerms(new Map(all.flatMap((g, i) => (g.length ? [[ids[i], g] as const] : [])))))
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [fileRev, res, project])

  // Nezměněné řetězce se při psaní nekontrolují znovu.
  const checked = useMemo(() => new WeakMap<PoEntry, QaIssue[]>(), [terms])
  const issuesById = useMemo(() => {
    const m = new Map<number, QaIssue[]>()
    doc?.entries.forEach((e) => {
      let i = checked.get(e)
      if (!i) checked.set(e, (i = checkEntry(e, terms.get(e.id))))
      if (i.length) m.set(e.id, i)
    })
    return m
  }, [doc, checked])
  const errorIds = useMemo(
    () => new Set([...issuesById].filter(([, v]) => v.some((i) => i.level === 'error')).map(([k]) => k)),
    [issuesById]
  )

  const visible = useMemo(() => {
    if (!doc) return []
    const q = search.trim().toLowerCase()
    return doc.entries.filter((e) => {
      const st = statusOf(e)
      if (filter === 'untranslated' && st !== 'untranslated') return false
      if (filter === 'fuzzy' && st !== 'fuzzy') return false
      if (filter === 'translated' && st !== 'translated') return false
      if (filter === 'issues' && !issuesById.has(e.id)) return false
      if (q && !(e.msgid.toLowerCase().includes(q) || e.msgstr.some((s) => s.toLowerCase().includes(q)) || e.msgctxt?.toLowerCase().includes(q)))
        return false
      return true
    })
  }, [doc, filter, search, issuesById])

  const counts = useMemo(() => {
    const c = { total: 0, translated: 0, fuzzy: 0, untranslated: 0 }
    doc?.entries.forEach((e) => {
      c.total++
      c[statusOf(e)]++
    })
    return c
  }, [doc])

  const current = doc?.entries.find((e) => e.id === selectedId) ?? null
  // Glosář a paměť překladů pro aktuální řetězec.
  useEffect(() => {
    if (!current) {
      setGlossary([])
      setTmSugg([])
      return
    }
    let alive = true
    api().glossaryFor(sourceText(current), doc?.headers['Language'], project).then((g) => alive && setGlossary(g))
    api()
      .tmFor(current.msgid, current.msgctxt, doc?.headers['Language'])
      .then((m) => alive && setTmSugg(toSuggestions(m)))
    return () => {
      alive = false
    }
  }, [current?.id, current?.msgid, res, project])

  const suggestions = useMemo(() => [...(current ? mtSugg[current.id] ?? [] : []), ...tmSugg], [current?.id, mtSugg, tmSugg])
  const currentIssues = useMemo(() => (current ? checkEntry(current, glossary) : []), [current, glossary])

  // ---------- Úpravy ----------

  /** Uloží stav před změnou. Rychlé úpravy téhož řetězce (psaní) tvoří jeden krok. */
  const record = (id?: number) => {
    const d = docRef.current
    const h = hist.current
    if (!d) return
    const now = Date.now()
    if (id === undefined || id !== h.lastId || now - h.lastAt > 1500) {
      h.past.push({ entries: d.entries, sel: id ?? selRef.current })
      if (h.past.length > 500) h.past.shift()
    }
    h.future = []
    h.lastId = id
    h.lastAt = now
  }

  const travel = (from: Snap[], to: Snap[]) => {
    const d = docRef.current
    const s = from.pop()
    if (!d || !s) return
    to.push({ entries: d.entries, sel: s.sel })
    hist.current.lastId = undefined
    setDoc({ ...d, entries: s.entries })
    setSelectedId(s.sel)
    setDirty(s.entries !== hist.current.saved)
  }
  const undo = () => travel(hist.current.past, hist.current.future)
  const redo = () => travel(hist.current.future, hist.current.past)

  const updateEntry = useCallback((e: PoEntry) => {
    record(e.id)
    setDoc((d) => (d ? { ...d, entries: d.entries.map((x) => (x.id === e.id ? e : x)) } : d))
    setDirty(true)
  }, [])

  const applyForms = (forms: string[]) => {
    if (!current || !doc) return
    const n = current.msgid_plural ? doc.nplurals : 1
    const out = forms.slice(0, n)
    while (out.length < n) out.push(out[out.length - 1] ?? '')
    updateEntry({ ...current, msgstr: out })
  }

  const move = (dir: 1 | -1) => {
    if (!visible.length) return
    const idx = visible.findIndex((e) => e.id === selectedId)
    const next = visible[Math.min(visible.length - 1, Math.max(0, idx + dir))]
    if (next) setSelectedId(next.id)
  }

  const acceptAndNext = () => {
    if (current && current.fuzzy && current.msgstr.every((s) => s)) updateEntry({ ...current, fuzzy: false })
    const idx = visible.findIndex((e) => e.id === selectedId)
    const rest = [...visible.slice(idx + 1), ...visible.slice(0, idx)]
    const next = rest.find((e) => statusOf(e) !== 'translated' && e.id !== selectedId) ?? visible[idx + 1]
    if (next) setSelectedId(next.id)
  }

  // ---------- Strojový překlad ----------

  const engines = useMemo(
    () => [
      { id: 'deepl' as MtEngine, label: 'DeepL', enabled: !!settings?.deeplKeySet },
      { id: 'claude' as MtEngine, label: 'Claude', enabled: !!settings?.anthropicKeySet || !!settings?.claudeUseSystemAuth },
      { id: 'openai' as MtEngine, label: aiName(settings?.openaiUrl), enabled: !!settings?.openaiKeySet },
      { id: 'ollama' as MtEngine, label: 'Lokální AI', enabled: !!settings?.ollamaModel }
    ].filter((e) => (e.id === 'ollama' ? !ollamaOff(settings) : e.id === 'openai' ? e.enabled : true)),
    [settings]
  )
  const pluralForms = doc?.headers['Plural-Forms'] ?? ''

  const mtOne = async (engine: MtEngine) => {
    if (!current || !doc) return
    const entry = current
    const file = opened.current
    setMtBusy(engine)
    try {
      const resp = await api().translate(engine, [toItem(entry)], doc.nplurals, pluralForms, doc.headers['Language'], doc.fileName, project)
      addUsage(resp.usage)
      if (file !== opened.current) return
      const [r] = resp.results
      if (!r) throw new Error('Překladač nevrátil žádný výsledek.')
      const label = engines.find((e) => e.id === engine)!.label
      setMtSugg((m) => ({ ...m, [entry.id]: [{ label, forms: r.forms, kind: 'mt' }, ...(m[entry.id] ?? []).filter((s) => s.label !== label)] }))
      // Aktuální stav, ne ten před odesláním: co uživatel mezitím napsal, se nepřepíše.
      const now = docRef.current?.entries.find((x) => x.id === entry.id)
      if (now && !now.msgstr.some((s) => s)) updateEntry({ ...now, msgstr: r.forms })
    } catch (e) {
      notify(errMsg(e), true)
    } finally {
      setMtBusy(null)
    }
  }

  const runBatch = async (o: BatchOptions) => {
    if (!doc || !settings) return
    cancelBatch.current = false
    const file = opened.current
    setBatchError('')
    const targets = doc.entries.filter((e) => {
      const st = statusOf(e)
      return st === 'untranslated' || (o.includeFuzzy && st === 'fuzzy')
    })
    const prog = { done: 0, total: targets.length, tm: 0, usd: 0 }
    record() // celá dávka je jeden krok zpět
    setBatch({ ...prog })
    const apply = (updates: Map<number, { forms: string[]; fuzzy: boolean }>) => {
      setDoc((d) =>
        d
          ? {
              ...d,
              entries: d.entries.map((x) => {
                const u = updates.get(x.id)
                return u ? { ...x, msgstr: u.forms, fuzzy: u.fuzzy } : x
              })
            }
          : d
      )
      setDirty(true)
    }

    let remaining = targets
    if (o.tmThreshold > 0) {
      // Úsporný režim: co najdeme v paměti překladů, za to neplatíme.
      remaining = []
      const updates = new Map<number, { forms: string[]; fuzzy: boolean }>()
      for (const e of targets) {
        if (cancelBatch.current) break
        const [top] = await api().tmFor(e.msgid, e.msgctxt, doc.headers['Language'])
        const n = e.msgid_plural ? doc.nplurals : 1
        if (top && top.score >= o.tmThreshold && top.target.length === n && top.target.every((s) => s)) {
          // Neúplná shoda se vždy označí jako nejasná, aby ji překladatel zkontroloval.
          updates.set(e.id, { forms: top.target, fuzzy: top.score < 100 })
          prog.tm++
          prog.done++
        } else remaining.push(e)
      }
      if (file !== opened.current) return
      apply(updates)
      api().logMemory(updates.size, doc.fileName)
      setBatch({ ...prog })
    }

    const size = o.engine === 'deepl' ? Math.max(settings.batchSize, 50) : o.engine === 'ollama' ? settings.ollamaBatchSize : settings.batchSize
    for (let i = 0; i < remaining.length; i += size) {
      if (cancelBatch.current) break
      const chunk = remaining.slice(i, i + size)
      try {
        const resp = await api().translate(o.engine, chunk.map(toItem), doc.nplurals, pluralForms, doc.headers['Language'], doc.fileName, project)
        addUsage(resp.usage)
        if (file !== opened.current) return
        prog.usd += resp.usage.costUsd ?? 0
        apply(new Map(resp.results.map((r) => [r.id, { forms: r.forms, fuzzy: o.markFuzzy }])))
        prog.done += chunk.length
        setBatch({ ...prog })
      } catch (e) {
        if (file === opened.current) setBatchError(errMsg(e))
        return
      }
    }
    if (o.engine === 'deepl') refreshDeepl()
    if (cancelBatch.current) setBatchError('Zastaveno uživatelem.')
    setBatch({ ...prog, done: cancelBatch.current ? prog.done : prog.total })
  }

  const batchEstimate = useMemo(() => {
    if (!doc || !settings) return null
    const chars = (fuzzy: boolean) =>
      doc.entries
        .filter((e) => statusOf(e) === 'untranslated' || (fuzzy && statusOf(e) === 'fuzzy'))
        .reduce((a, e) => a + e.msgid.length + (e.msgid_plural?.length ?? 0), 0)
    return {
      chars,
      claudeCost: (c: number) => estimateClaudeCost(settings.claudeModel, c, Math.max(1, Math.ceil(c / 60 / settings.batchSize))),
      deeplLeft: deepl ? deepl.limit - deepl.count : null
    }
  }, [doc, settings, deepl])

  // ---------- Klávesové zkratky ----------

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (!modKey(e) || dialog) return
      const k = e.key.toLowerCase()
      // Ve vyhledávání zůstává obyčejné Zpět; jinde (i v poli překladu) se vrací změny souboru.
      if ((k === 'z' || k === 'y') && doc && e.target !== searchRef.current) {
        e.preventDefault()
        if (k === 'y' || e.shiftKey) redo()
        else undo()
      } else if (k === 's') {
        e.preventDefault()
        save(e.shiftKey)
      } else if (k === 'o') {
        e.preventDefault()
        open()
      } else if (k === 'f' && doc) {
        e.preventDefault()
        setView('editor')
        setTimeout(() => searchRef.current?.focus())
      } else if (k === 'e' && doc) {
        e.preventDefault()
        setDialog('export')
      } else if (e.key === 'ArrowDown') {
        e.preventDefault()
        move(1)
      } else if (e.key === 'ArrowUp') {
        e.preventDefault()
        move(-1)
      } else if (k === 'u' && current) {
        e.preventDefault()
        updateEntry({ ...current, fuzzy: !current.fuzzy })
      } else if (k === 'b' && current) {
        e.preventDefault()
        applyForms([current.msgid, current.msgid_plural ?? current.msgid])
      } else if (/^[1-4]$/.test(e.key) && suggestions[Number(e.key) - 1]) {
        e.preventDefault()
        applyForms(suggestions[Number(e.key) - 1].forms)
      }
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  })

  // ---------- Vykreslení ----------

  const pct = counts.total ? Math.round((counts.translated / counts.total) * 100) : 0
  const tmTotal = res?.tmSources.reduce((a, s) => a + s.count, 0) ?? 0
  const lang = doc?.headers['Language'] ?? ''
  const filters: [Filter, string, number][] = [
    ['all', 'Vše', counts.total],
    ['untranslated', 'Nepřeložené', counts.untranslated],
    ['fuzzy', 'Ke kontrole', counts.fuzzy],
    ['issues', 'Upozornění', issuesById.size]
  ]
  const pos = current ? visible.findIndex((e) => e.id === current.id) : -1

  return (
    <div
      className="app"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault()
        const f = e.dataTransfer.files[0]
        if (f && /\.(pot?|mo)$/i.test(f.name) && confirmDiscard()) openPath(api().getPathForFile(f))
      }}
    >
      <nav className="rail" aria-label="Hlavní navigace">
        <div className="logo">
          G<span>losa</span>
        </div>
        <button className={view === 'home' ? 'on' : ''} onClick={() => setView('home')} aria-label="Domů" title="Domů">
          <Icon name="home" size={18} />
          <span className="label">Domů</span>
        </button>
        <button
          className={view === 'editor' ? 'on' : ''}
          onClick={() => setView('editor')}
          disabled={!doc}
          aria-label="Editor"
          title={doc ? `Editor – ${doc.fileName}` : 'Editor (nejdřív otevřete soubor)'}
        >
          <Icon name="editor" size={18} />
          <span className="label">Editor</span>
        </button>
        <button
          className={view === 'resources' ? 'on' : ''}
          onClick={() => {
            setResTab(undefined)
            setView('resources')
          }}
          aria-label="Zdroje a AI"
          title="Zdroje a AI"
        >
          <Icon name="resources" size={18} />
          <span className="label">Zdroje a AI</span>
        </button>
        <button className={view === 'wporg' ? 'on' : ''} onClick={() => setView('wporg')} aria-label="Přehled WordPress.org" title="Přehled WordPress.org">
          <Icon name="globe" size={18} />
          <span className="label">Přehled WordPress.org</span>
        </button>
        <span className="spacer" />
        {srv?.mode === 'server' && (
          <button
            className="srv"
            onClick={() => {
              setResTab({ tab: 'server' })
              setView('resources')
            }}
            aria-label="Můj server"
            title={
              srv.online
                ? `Server je dostupný (${srv.via === 'lan' ? 'domácí síť' : 'Cloudflare'})`
                : `Server je nedostupný – pracujete s místní kopií${srv.error ? ` (${srv.error})` : ''}`
            }
          >
            <Icon name="server" size={18} />
            <span className="label">Můj server</span>
            <span className={`dot ${srv.online ? (srv.pending ? 'wait' : 'on') : 'off'}`} />
          </button>
        )}
        {upd && (upd.status === 'ready' || upd.status === 'available' || upd.status === 'downloading') && (
          <button
            className="srv update-pill"
            onClick={() => (upd.status === 'ready' ? installNow(dirty) : setDialog('settings'))}
            title={describeUpdate(upd)}
            aria-label={describeUpdate(upd)}
          >
            <Icon name="download" size={18} />
            <span className="label">Aktualizace</span>
            <span className={`dot ${upd.status === 'ready' ? 'on' : 'wait'}`} />
          </button>
        )}
        <button onClick={() => setDialog('settings')} aria-label="Nastavení" title="Nastavení">
          <Icon name="settings" size={18} />
          <span className="label">Nastavení</span>
        </button>
      </nav>

      <div className="view">
        {view === 'home' && (
          <Home
            recent={recent}
            res={res}
            settings={settings}
            deepl={deepl}
            monthUsd={monthUsd}
            engines={engines}
            onOpen={open}
            onOpenWporg={() => confirmDiscard() && setDialog('wporg-open')}
            onOpenPath={(p) => confirmDiscard() && openPath(p)}
            onForget={(p) => setRecent(forgetRecent(p))}
            onResources={() => setView('resources')}
          />
        )}

        {view === 'resources' && settings && (
          <ResourcesPage
            locale={settings.locale}
            settings={settings}
            deepl={deepl}
            monthUsd={monthUsd}
            onChanged={setRes}
            onOpenSettings={() => setDialog('settings')}
            serverState={srv}
            initialTab={resTab?.tab}
          />
        )}

        {view === 'wporg' && settings && (
          <WporgPage
            locale={settings.locale}
            confirmDiscard={confirmDiscard}
            onOpened={(d, ai) => {
              loaded(d)
              if (ai) setDialog('batch')
            }}
          />
        )}

        {view === 'editor' && doc && (
          <>
            <section className="list-col" aria-label="Seznam řetězců">
              <div className="list-head">
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="file-title" title={doc.path ?? doc.fileName}>
                      {dirty && <span style={{ color: 'var(--accent)' }}>● </span>}
                      {doc.fileName}
                    </div>
                    <div className="file-sub">
                      {doc.isTemplate ? 'Šablona' : 'Překlad'} · {strings(counts.total)} · {pct} %
                    </div>
                  </div>
                  {lang && <span className="lang-chip">{lang}</span>}
                </div>
                <div className="bar">
                  <div className="g" style={{ width: `${pct}%` }} />
                  <div className="a" style={{ width: `${counts.total ? (counts.fuzzy / counts.total) * 100 : 0}%` }} />
                </div>
                <div className="filters" role="tablist" aria-label="Filtr">
                  {filters.map(([k, l, n]) => (
                    <button key={k} role="tab" aria-selected={filter === k} className={`chip ${filter === k ? 'on' : ''}`} onClick={() => setFilter(k)}>
                      {l}
                      <span className="n">{n.toLocaleString('cs-CZ')}</span>
                    </button>
                  ))}
                </div>
                <label className="search-box">
                  <Icon name="search" size={16} />
                  <input ref={searchRef} aria-label="Hledat" placeholder="Hledat v originálu i překladu…" value={search} onChange={(e) => setSearch(e.target.value)} />
                  <kbd>{MOD} F</kbd>
                </label>
              </div>
              <EntryList entries={visible} selectedId={selectedId} errorIds={errorIds} onSelect={setSelectedId} />
            </section>

            <main className="center-col">
              <header className="topbar">
                <span className="muted">{pos >= 0 ? `Řetězec ${pos + 1} z ${visible.length}` : `${visible.length} řetězců`}</span>
                <span className="spacer" />
                <button className="btn" onClick={() => setDialog('batch')} disabled={!counts.untranslated && !counts.fuzzy}>
                  <Icon name="bolt" size={16} /> Přeložit zbývající
                </button>
                <button className="btn" onClick={() => setDialog('export')} title={`${MOD}+E`}>
                  Export
                </button>
                {doc.headers['X-Glosa-Wporg'] && (
                  <button
                    className="btn icon"
                    onClick={() => setDialog('wporg-submit')}
                    aria-label="Odeslat na WordPress.org"
                    title="Odeslat hotové řetězce jako návrhy na translate.wordpress.org"
                  >
                    <Icon name="upload" size={17} />
                  </button>
                )}
                <button className="btn" onClick={() => save(true)} title={`Uložit jako (${MOD}+Shift+S)`}>
                  Uložit jako…
                </button>
                <button className="btn primary" onClick={() => save(false)} title={`${MOD}+S`}>
                  Uložit
                </button>
              </header>
              {current ? (
                <EditorPanel
                  entry={current}
                  labels={pluralLabels(lang || settings?.locale || 'cs', doc.nplurals)}
                  glossary={glossary}
                  issues={currentIssues}
                  engines={engines}
                  busy={mtBusy}
                  onChange={updateEntry}
                  onMt={mtOne}
                  onNext={acceptAndNext}
                  registerInsert={(fn) => (insertFn.current = fn)}
                />
              ) : (
                <div className="editor muted">Vyberte řetězec vlevo.</div>
              )}
              <footer className="statusbar">
                <span>
                  Přeloženo {counts.translated.toLocaleString('cs-CZ')} / {counts.total.toLocaleString('cs-CZ')} · {pct} %
                </span>
                <SpendInfo spend={spend} deepl={deepl} />
                <span className="spacer" />
                <span className="keys">{`${MOD}+Enter potvrdit · ${MOD}+1–4 návrh · ${MOD}+↑↓ pohyb`}</span>
              </footer>
            </main>

            <SidePanel
              glossary={glossary}
              suggestions={suggestions}
              tmLoaded={tmTotal > 0}
              onApply={(s) => applyForms(s.forms)}
              onInsert={(t) => insertFn.current(t)}
              draft={current ? { source: current.msgid, target: current.msgstr[0] ?? '' } : undefined}
              onTermAdded={(r) => {
                setRes(r)
                setToast({ text: 'Termín přidán do vlastního glosáře.' })
              }}
            />
          </>
        )}
      </div>

      {toast && (
        <div className={`toast ${toast.error ? 'error' : ''}`} role="status" onClick={() => setToast(null)}>
          {toast.text}
        </div>
      )}

      {dialog === 'settings' && settings && (
        <SettingsDialog
          settings={settings}
          dirty={dirty}
          onClose={() => setDialog(null)}
          onSaved={(s) => {
            setSettings(s)
            api().serverState().then(setSrv)
            api().resourceStatus().then(setRes)
            notify('Nastavení uloženo.')
          }}
        />
      )}
      {dialog === 'new' && doc && settings && (
        <NewTranslationDialog
          doc={doc}
          defaultLocale={settings.locale}
          glossaryCount={res?.glossaryCount ?? 0}
          onClose={() => {
            setDialog(null)
            setView('editor')
          }}
          onDone={(d, sum, next) => {
            hist.current = { past: [], future: [], saved: null, lastAt: 0 }
            setDoc(d)
            setFileRev((n) => n + 1)
            setDirty(true)
            setSelectedId(d.entries.find((e) => statusOf(e) !== 'translated')?.id ?? d.entries[0]?.id ?? null)
            api().resourceStatus().then(setRes)
            setView('editor')
            notify(`Převzato ${sum.filled} z ${sum.total} řetězců.`)
            setDialog(next === 'batch' ? 'batch' : null)
          }}
        />
      )}
      {dialog === 'batch' && doc && (
        <BatchDialog
          fileName={doc.fileName}
          counts={counts}
          engines={engines}
          settings={settings}
          monthUsd={monthUsd}
          estimate={batchEstimate}
          defaultThreshold={settings?.tmThreshold ?? 100}
          progress={batch}
          error={batchError}
          onStart={runBatch}
          onCancel={() => (cancelBatch.current = true)}
          onOpenSettings={() => setDialog('settings')}
          onClose={() => {
            setDialog(null)
            setBatch(null)
            setBatchError('')
            if (batch) setFilter('fuzzy')
          }}
        />
      )}
      {dialog === 'wporg-open' && (
        <WporgOpenDialog
          onClose={() => setDialog(null)}
          onOpened={(d) => {
            setDialog(null)
            loaded(d)
          }}
        />
      )}
      {dialog === 'wporg-submit' && doc && <WporgSubmitDialog doc={doc} onClose={() => setDialog(null)} onDone={(m) => notify(m)} />}
      {dialog === 'export' && doc && <ExportDialog doc={doc} fuzzyCount={counts.fuzzy} onClose={() => setDialog(null)} onDone={(m) => notify(m)} />}
    </div>
  )
}

function SpendInfo({ spend, deepl }: { spend: { usd: number; deeplChars: number; localTokens: number }; deepl: DeeplUsage | null }) {
  const parts: React.ReactNode[] = []
  if (deepl) {
    const left = deepl.limit - deepl.count
    const pct = deepl.limit ? deepl.count / deepl.limit : 0
    parts.push(
      <span key="d" className={pct > 0.9 ? 'warn' : ''} title={`Využito ${deepl.count.toLocaleString('cs-CZ')} z ${deepl.limit.toLocaleString('cs-CZ')} znaků tento měsíc`}>
        DeepL: zbývá {left.toLocaleString('cs-CZ')} znaků
      </span>
    )
  }
  if (spend.usd > 0) parts.push(<span key="u" title="Odhad útraty za placenou AI v tomto spuštění aplikace">AI útrata: ${spend.usd.toFixed(spend.usd < 1 ? 3 : 2)}</span>)
  if (spend.localTokens > 0) parts.push(<span key="l">Lokální AI: {spend.localTokens.toLocaleString('cs-CZ')} tokenů zdarma</span>)
  return <>{parts}</>
}
