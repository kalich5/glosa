import { aiName } from '@shared/aiServices'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { DeeplUsage, GlossaryHit, MergeStats, MtEngine, PoDocument, PoEntry, QaIssue, Recovery, ResourceStatus, ServerState, Settings, TranslateItem, TranslateUsage } from '@shared/types'
import { estimateClaudeCost } from '@shared/pricing'
import { guessDomain } from '@shared/locales'
import { checkEntry, isCzech } from '@shared/qa'
import { MOD, api, applyLanguage, errMsg, modKey, num, ollamaOff, pluralLabels, sourceText, statusOf, strings } from './util'
import { EntryList } from './components/EntryList'
import { EditorPanel } from './components/EditorPanel'
import { WporgOpenDialog, WporgSubmitDialog } from './components/WporgDialog'
import { WporgPage } from './components/WporgPage'
import { describeUpdate, installNow, useUpdateState } from './components/Updates'
import { SidePanel, type Suggestion, toSuggestions } from './components/SidePanel'
import { NewTranslationDialog } from './components/NewTranslation'
import { BatchDialog, type BatchOptions, ExportDialog, ResourcesPage, SettingsDialog } from './components/Dialogs'
import { type Change, MergeDialog, RecoveryDialog, ReplaceDialog, TypographyDialog } from './components/Tools'
import { ProofreadDialog } from './components/Proofread'
import { Home } from './components/Home'
import { Icon } from './icons'
import { forgetRecent, loadRecent, rememberRecent, type RecentFile } from './recent'
import { __ } from '@shared/i18n'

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

const finished = (e: PoEntry) => !e.fuzzy && e.msgstr.every((s) => s)

type Snap = { entries: PoEntry[]; sel: number | null }

export default function App() {
  const [doc, setDoc] = useState<PoDocument | null>(null)
  const [dirty, setDirty] = useState(false)
  const [selectedId, setSelectedId] = useState<number | null>(null)
  // Undo/redo across the whole file: snapshots of strings (they share unchanged entries, so they are cheap).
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
  const [dialog, setDialog] = useState<'settings' | 'batch' | 'new' | 'export' | 'wporg-open' | 'wporg-submit' | 'replace' | 'typography' | 'proofread' | null>(null)
  const [merge, setMerge] = useState<{ name: string; doc: PoDocument; stats: MergeStats; from: PoDocument } | null>(null)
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
  // Sequence number of the opened file: a translation that arrives after another file was opened is dropped.
  const opened = useRef(0)
  // Changes only with a new set of sources, not while typing a translation.
  const [fileRev, setFileRev] = useState(0)
  const [terms, setTerms] = useState<Map<number, GlossaryHit[]>>(new Map())
  const insertFn = useRef<(t: string) => void>(() => {})
  const searchRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    api().getSettings().then(setSettings)
    api().resourceStatus().then(setRes)
    api().serverState().then(setSrv)
  }, [])

  // After a synchronization with the server, refresh the settings (key states, models) and the counts in the glossary and memory.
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
    // Subtract locally so that the counter is up to date without another request to DeepL.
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

  // Unsaved work is kept aside every few seconds for the case of a crash.
  const [recovery, setRecovery] = useState<Recovery | null>(null)
  useEffect(() => {
    api().recoveryLoad().then(setRecovery)
  }, [])
  const dirtyRef = useRef(dirty)
  dirtyRef.current = dirty
  const keepTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const wasDirty = useRef(false)
  useEffect(() => {
    if (dirty && doc)
      keepTimer.current ??= setTimeout(() => {
        keepTimer.current = undefined
        if (dirtyRef.current && docRef.current) api().recoverySave(docRef.current).catch(() => undefined)
      }, 3000)
    else if (wasDirty.current) api().recoveryClear()
    wasDirty.current = dirty
  }, [doc, dirty])

  const notify = useCallback((text: string, error = false) => {
    setToast({ text, error })
    setTimeout(() => setToast((t) => (t?.text === text ? null : t)), error ? 8000 : 3000)
  }, [])

  // ---------- Files ----------

  const confirmDiscard = () => !dirty || window.confirm(__('You have unsaved changes. Continue without saving?'))

  const loaded = (d: PoDocument, restored = false) => {
    opened.current++
    setFileRev((n) => n + 1)
    setBatch(null)
    setBatchError('')
    hist.current = { past: [], future: [], saved: restored ? null : d.entries, lastAt: 0 }
    setDoc(d)
    setDirty(restored)
    setMtSugg({})
    setFilter('all')
    setSearch('')
    setSelectedId(d.entries.find((e) => statusOf(e) !== 'translated')?.id ?? d.entries[0]?.id ?? null)
    setRecent(rememberRecent(d))
    // A .pot template → offer to create a translation for the selected language.
    if (d.isTemplate && !restored) setDialog('new')
    else {
      setMerge(null)
      setDialog((x) => (x === 'settings' ? x : null)) // other dialogs belong to the previous file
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

  // A file opened from the file manager while Glosa is already running.
  useEffect(() => api().onOpenRequest((p) => confirmDiscard() && openPath(p)), [openPath, dirty])

  const save = async (saveAs = false) => {
    if (!doc) return
    const file = opened.current
    try {
      const r = await api().saveFile(doc, saveAs)
      if (!r || file !== opened.current) return
      const fileName = r.path.split(/[\\/]/).pop()!
      const saved = { path: r.path, fileName, isTemplate: false, merged: undefined }
      // What the user typed while saving stays and still counts as unsaved.
      setDoc((d) => (d ? { ...d, ...saved } : d))
      hist.current.saved = doc.entries
      setRecent(rememberRecent({ ...doc, ...saved }))
      setDirty(docRef.current?.entries !== doc.entries)
      notify(__('Saved: %1$s%2$s', fileName, settings?.compileMoOnSave ? ' (+ .mo)' : ''))
    } catch (e) {
      notify(errMsg(e), true)
    }
  }

  // ---------- Derived data ----------

  const project = doc ? guessDomain(doc) : undefined

  // Glossary terms for the whole file, so that the "Warnings" filter watches them too.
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

  // Unchanged strings are not checked again while typing.
  const target = doc?.headers['Language'] || settings?.locale || 'cs'
  const labels = useMemo(() => (doc ? pluralLabels(target, doc.nplurals) : []), [target, doc?.nplurals, settings?.uiLang])
  const checked = useMemo(() => new WeakMap<PoEntry, QaIssue[]>(), [terms, labels, target])
  const issuesById = useMemo(() => {
    const m = new Map<number, QaIssue[]>()
    doc?.entries.forEach((e) => {
      let i = checked.get(e)
      if (!i) checked.set(e, (i = checkEntry(e, terms.get(e.id), labels, target)))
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
  // Glossary and translation memory for the current string.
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
  const currentIssues = useMemo(() => (current ? checkEntry(current, glossary, labels, target) : []), [current, glossary, labels, target])

  // ---------- Editing ----------

  /** Stores the state before a change. Quick edits of the same string (typing) form one step. */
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

  const applyMany = (updates: Map<number, { forms: string[]; fuzzy?: boolean }>) => {
    setDoc((d) =>
      d
        ? {
            ...d,
            entries: d.entries.map((x) => {
              const u = updates.get(x.id)
              return u ? { ...x, msgstr: u.forms, fuzzy: u.fuzzy ?? x.fuzzy } : x
            })
          }
        : d
    )
    setDirty(true)
  }

  /** Changes picked in a tool: one undo step. */
  const applyChanges = (rows: Change[]) => {
    record()
    applyMany(new Map(rows.map((r) => [r.id, { forms: r.after }])))
    setDialog(null)
    notify(__('Changed: %s', strings(rows.length)))
  }

  const same = useMemo(
    () => (doc && current ? doc.entries.filter((e) => e.id !== current.id && e.msgid === current.msgid && e.msgid_plural === current.msgid_plural && statusOf(e) === 'untranslated') : []),
    [doc, current]
  )
  const fillSame = () => {
    if (!current) return
    record()
    // Another context may need another translation, so a translator has to look at the copies.
    applyMany(new Map(same.map((e) => [e.id, { forms: current.msgstr, fuzzy: true }])))
    notify(__('Filled in and marked for review: %s', strings(same.length)))
  }

  const pickTemplate = async () => {
    const from = docRef.current
    if (!from) return
    try {
      const r = await api().mergeTemplate(from)
      if (r && docRef.current === from) setMerge({ ...r, from })
    } catch (e) {
      notify(errMsg(e), true)
    }
  }
  const applyMerge = () => {
    if (!merge) return
    opened.current++ // a translation on its way belongs to the old string numbers
    hist.current = { past: [], future: [], saved: null, lastAt: 0 }
    setDoc(merge.doc)
    setFileRev((n) => n + 1)
    setDirty(true)
    setMtSugg({})
    setFilter('all')
    setSearch('')
    setSelectedId(merge.doc.entries.find((e) => statusOf(e) !== 'translated')?.id ?? merge.doc.entries[0]?.id ?? null)
    setMerge(null)
    notify(__('Updated from the template %s.', merge.name))
  }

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

  // ---------- Machine translation ----------

  const engines = useMemo(
    () => [
      { id: 'deepl' as MtEngine, label: 'DeepL', enabled: !!settings?.deeplKeySet },
      { id: 'claude' as MtEngine, label: 'Claude', enabled: !!settings?.anthropicKeySet || !!settings?.claudeUseSystemAuth },
      { id: 'openai' as MtEngine, label: aiName(settings?.openaiUrl), enabled: !!settings?.openaiKeySet },
      { id: 'ollama' as MtEngine, label: __('Local AI'), enabled: !!settings?.ollamaModel }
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
      if (!r) throw new Error(__('The translator returned no result.'))
      const label = engines.find((e) => e.id === engine)!.label
      setMtSugg((m) => ({ ...m, [entry.id]: [{ label, forms: r.forms, kind: 'mt' }, ...(m[entry.id] ?? []).filter((s) => s.label !== label)] }))
      // The current state, not the one before sending: what the user typed meanwhile is not overwritten.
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
    record() // the whole batch is one undo step
    setBatch({ ...prog })
    let remaining = targets
    if (o.tmThreshold > 0) {
      // Saving mode: what is found in the translation memory is not paid for.
      remaining = []
      const updates = new Map<number, { forms: string[]; fuzzy: boolean }>()
      for (const e of targets) {
        if (cancelBatch.current) break
        const [top] = await api().tmFor(e.msgid, e.msgctxt, doc.headers['Language'])
        const n = e.msgid_plural ? doc.nplurals : 1
        if (top && top.score >= o.tmThreshold && top.target.length === n && top.target.every((s) => s)) {
          // An incomplete match is always marked as fuzzy so that a translator checks it.
          updates.set(e.id, { forms: top.target, fuzzy: top.score < 100 })
          prog.tm++
          prog.done++
        } else remaining.push(e)
      }
      if (file !== opened.current) return
      applyMany(updates)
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
        applyMany(new Map(resp.results.map((r) => [r.id, { forms: r.forms, fuzzy: o.markFuzzy }])))
        prog.done += chunk.length
        setBatch({ ...prog })
      } catch (e) {
        if (file === opened.current) setBatchError(errMsg(e))
        return
      }
    }
    if (o.engine === 'deepl') refreshDeepl()
    if (cancelBatch.current) setBatchError(__('Stopped by the user.'))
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

  // ---------- Keyboard shortcuts ----------

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (!modKey(e) || dialog || merge || recovery) return
      const k = e.key.toLowerCase()
      // The search field keeps the ordinary Undo; elsewhere (also in the translation field) file changes are undone.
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
      } else if (k === 'h' && doc) {
        e.preventDefault()
        setView('editor')
        setDialog('replace')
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

  // ---------- Rendering ----------

  const pct = counts.total ? Math.round((counts.translated / counts.total) * 100) : 0
  const tmTotal = res?.tmSources.reduce((a, s) => a + s.count, 0) ?? 0
  const lang = doc?.headers['Language'] ?? ''
  const filters: [Filter, string, number][] = [
    ['all', __('All'), counts.total],
    ['untranslated', __('Untranslated'), counts.untranslated],
    ['fuzzy', __('Needs review'), counts.fuzzy],
    ['issues', __('Warnings'), issuesById.size]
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
      <nav className="rail" aria-label={__('Main navigation')}>
        <div className="logo">
          G<span>losa</span>
        </div>
        <button className={view === 'home' ? 'on' : ''} onClick={() => setView('home')} aria-label={__('Home')} title={__('Home')}>
          <Icon name="home" size={18} />
          <span className="label">{__('Home')}</span>
        </button>
        <button
          className={view === 'editor' ? 'on' : ''}
          onClick={() => setView('editor')}
          disabled={!doc}
          aria-label={__('Editor')}
          title={doc ? __('Editor – %s', doc.fileName) : __('Editor (open a file first)')}
        >
          <Icon name="editor" size={18} />
          <span className="label">{__('Editor')}</span>
        </button>
        <button
          className={view === 'resources' ? 'on' : ''}
          onClick={() => {
            setResTab(undefined)
            setView('resources')
          }}
          aria-label={__('Resources and AI')}
          title={__('Resources and AI')}
        >
          <Icon name="resources" size={18} />
          <span className="label">{__('Resources and AI')}</span>
        </button>
        <button className={view === 'wporg' ? 'on' : ''} onClick={() => setView('wporg')} aria-label={__('WordPress.org overview')} title={__('WordPress.org overview')}>
          <Icon name="globe" size={18} />
          <span className="label">{__('WordPress.org overview')}</span>
        </button>
        <span className="spacer" />
        {srv?.mode === 'server' && (
          <button
            className="srv"
            onClick={() => {
              setResTab({ tab: 'server' })
              setView('resources')
            }}
            aria-label={__('My server')}
            title={
              srv.online
                ? __('The server is available (%s)', srv.via === 'lan' ? __('home network') : 'Cloudflare')
                : __('The server is unavailable – you are working with the local copy%s', srv.error ? ` (${srv.error})` : '')
            }
          >
            <Icon name="server" size={18} />
            <span className="label">{__('My server')}</span>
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
            <span className="label">{__('Updates')}</span>
            <span className={`dot ${upd.status === 'ready' ? 'on' : 'wait'}`} />
          </button>
        )}
        <button onClick={() => setDialog('settings')} aria-label={__('Settings')} title={__('Settings')}>
          <Icon name="settings" size={18} />
          <span className="label">{__('Settings')}</span>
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
            <section className="list-col" aria-label={__('List of strings')}>
              <div className="list-head">
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="file-title" title={doc.path ?? doc.fileName}>
                      {dirty && <span style={{ color: 'var(--accent)' }}>● </span>}
                      {doc.fileName}
                    </div>
                    <div className="file-sub">
                      {doc.isTemplate ? __('Template') : __('Translation')} · {strings(counts.total)} · {pct} %
                    </div>
                  </div>
                  {lang && <span className="lang-chip">{lang}</span>}
                </div>
                <div className="bar">
                  <div className="g" style={{ width: `${pct}%` }} />
                  <div className="a" style={{ width: `${counts.total ? (counts.fuzzy / counts.total) * 100 : 0}%` }} />
                </div>
                <div className="filters" role="tablist" aria-label={__('Filter')}>
                  {filters.map(([k, l, n]) => (
                    <button key={k} role="tab" aria-selected={filter === k} className={`chip ${filter === k ? 'on' : ''}`} onClick={() => setFilter(k)}>
                      {l}
                      <span className="n">{num(n)}</span>
                    </button>
                  ))}
                </div>
                <label className="search-box">
                  <Icon name="search" size={16} />
                  <input ref={searchRef} aria-label={__('Search')} placeholder={__('Search in source and translation…')} value={search} onChange={(e) => setSearch(e.target.value)} />
                  <kbd>{MOD} F</kbd>
                </label>
              </div>
              <EntryList entries={visible} selectedId={selectedId} errorIds={errorIds} onSelect={setSelectedId} />
            </section>

            <main className="center-col">
              <header className="topbar">
                <span className="muted">{pos >= 0 ? __('String %1$s of %2$s', pos + 1, visible.length) : strings(visible.length)}</span>
                <span className="spacer" />
                <button className="btn" onClick={() => setDialog('batch')} disabled={!counts.untranslated && !counts.fuzzy} title={__('Translate remaining')}>
                  <Icon name="bolt" size={16} />{' '}{__('Translate remaining')}
                </button>
                {doc.headers['X-Glosa-Wporg'] && (
                  <button
                    className="btn icon"
                    onClick={() => setDialog('wporg-submit')}
                    aria-label={__('Submit to WordPress.org')}
                    title={__('Submit finished strings as suggestions to translate.wordpress.org')}
                  >
                    <Icon name="upload" size={17} />
                  </button>
                )}
                <button className="btn icon tools-btn" popoverTarget="tools" aria-label={__('Tools')} title={__('Tools')}>
                  <Icon name="more" size={17} />
                </button>
                <div id="tools" popover="auto" className="menu">
                  <button popoverTarget="tools" onClick={() => setDialog('export')}>
                    {__('Export…')} <kbd>{MOD}+E</kbd>
                  </button>
                  <button popoverTarget="tools" onClick={pickTemplate} disabled={doc.isTemplate}>
                    {__('Update from a template…')}
                  </button>
                  <button popoverTarget="tools" onClick={() => setDialog('replace')}>
                    {__('Find and replace…')} <kbd>{MOD}+H</kbd>
                  </button>
                  {isCzech(target) && (
                    <button popoverTarget="tools" onClick={() => setDialog('typography')}>
                      {__('Czech typography…')}
                    </button>
                  )}
                  <button popoverTarget="tools" onClick={() => setDialog('proofread')} disabled={!counts.translated}>
                    {__('Proofread with AI…')}
                  </button>
                </div>
                <button className="btn" onClick={() => save(true)} title={__('Save as (%s+Shift+S)', MOD)}>
                  {__('Save as…')}
                </button>
                <button className="btn primary" onClick={() => save(false)} title={`${MOD}+S`}>
                  {__('Save')}
                </button>
              </header>
              {current ? (
                <EditorPanel
                  entry={current}
                  labels={labels}
                  glossary={glossary}
                  issues={currentIssues}
                  engines={engines}
                  busy={mtBusy}
                  onChange={updateEntry}
                  onMt={mtOne}
                  onNext={acceptAndNext}
                  same={same.length}
                  onFillSame={fillSame}
                  registerInsert={(fn) => (insertFn.current = fn)}
                />
              ) : (
                <div className="editor muted">{__('Select a string on the left.')}</div>
              )}
              <footer className="statusbar">
                <span>
                  {__('Translated %1$s / %2$s · %3$s %', num(counts.translated), num(counts.total), pct)}
                </span>
                <SpendInfo spend={spend} deepl={deepl} />
                <span className="spacer" />
                <span className="keys">{__('%1$s+Enter confirm · %2$s+1–4 suggestion · %3$s+↑↓ move', MOD, MOD, MOD)}</span>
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
                setToast({ text: __('The term was added to the custom glossary.') })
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
            applyLanguage(s.uiLang)
            setSettings(s)
            api().serverState().then(setSrv)
            api().resourceStatus().then(setRes)
            notify(__('Settings saved.'))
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
            notify(__('Reused %1$s of %2$s strings.', sum.filled, sum.total))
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
      {dialog === 'replace' && doc && <ReplaceDialog entries={doc.entries} onApply={applyChanges} onClose={() => setDialog(null)} />}
      {dialog === 'typography' && doc && <TypographyDialog entries={doc.entries} onApply={applyChanges} onClose={() => setDialog(null)} />}
      {dialog === 'proofread' && doc && settings && (
        <ProofreadDialog
          all={doc.entries.filter(finished)}
          filtered={visible.filter(finished)}
          engines={engines.filter((e) => e.enabled && e.id !== 'deepl')}
          price={(engine, list) => {
            if (engine !== 'claude' || settings.claudeSubscription) return undefined
            // The existing translation is sent too, so the text is about twice as long.
            const chars = 2 * list.reduce((a, e) => a + sourceText(e).length, 0)
            return estimateClaudeCost(settings.claudeModel, chars, Math.max(1, Math.ceil(list.length / settings.batchSize)))
          }}
          batchSize={(engine) => (engine === 'ollama' ? settings.ollamaBatchSize : settings.batchSize)}
          send={async (engine, items) => {
            const r = await api().translate(engine, items, doc.nplurals, pluralForms, doc.headers['Language'], doc.fileName, project)
            addUsage(r.usage)
            return r
          }}
          onApply={applyChanges}
          onOpenSettings={() => setDialog('settings')}
          onClose={() => setDialog(null)}
        />
      )}
      {recovery && (
        <RecoveryDialog
          found={recovery}
          onRestore={() => {
            loaded(recovery.doc, true)
            setRecovery(null)
          }}
          onDiscard={() => {
            api().recoveryClear()
            setRecovery(null)
          }}
        />
      )}
      {merge && doc && <MergeDialog name={merge.name} stats={merge.stats} doc={merge.from} onApply={applyMerge} onClose={() => setMerge(null)} />}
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
      <span key="d" className={pct > 0.9 ? 'warn' : ''} title={__('Used %1$s of %2$s characters this month', num(deepl.count), num(deepl.limit))}>
        {__('DeepL: %s characters left', num(left))}
      </span>
    )
  }
  if (spend.usd > 0) parts.push(<span key="u" title={__('Estimated spending on paid AI since the app was started')}>{__('AI spending: $%s', spend.usd.toFixed(spend.usd < 1 ? 3 : 2))}</span>)
  if (spend.localTokens > 0) parts.push(<span key="l">{__('Local AI: %s tokens free', num(spend.localTokens))}</span>)
  return <>{parts}</>
}
