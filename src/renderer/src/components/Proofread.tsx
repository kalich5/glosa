import { useEffect, useRef, useState } from 'react'
import type { MtEngine, PoEntry, TranslateItem, TranslateResponse } from '@shared/types'
import { checkEntry } from '@shared/qa'
import { __, _n } from '@shared/i18n'
import { errMsg, num, strings, usd } from '../util'
import { Modal } from './Dialogs'
import { type Change, ChangeList } from './Tools'

/** AI goes through finished translations and proposes corrections; only the ones the user picks are applied. */
export function ProofreadDialog({
  all,
  filtered,
  engines,
  price,
  batchSize,
  send,
  onApply,
  onOpenSettings,
  onClose
}: {
  all: PoEntry[]
  /** Finished strings in the current filter and search. */
  filtered: PoEntry[]
  engines: { id: MtEngine; label: string }[]
  /** Estimated price in USD; undefined = free or unknown. */
  price: (engine: MtEngine, entries: PoEntry[]) => number | undefined
  batchSize: (engine: MtEngine) => number
  send: (engine: MtEngine, items: TranslateItem[]) => Promise<TranslateResponse>
  onApply: (rows: Change[]) => void
  onOpenSettings: () => void
  onClose: () => void
}) {
  const [engine, setEngine] = useState(engines[0]?.id)
  const [onlyFiltered, setOnlyFiltered] = useState(false)
  const [progress, setProgress] = useState<{ done: number; total: number; running: boolean } | null>(null)
  const [rows, setRows] = useState<Change[]>([])
  const [picked, setPicked] = useState<Set<number>>(new Set())
  const [err, setErr] = useState('')
  // Also set when the dialog closes, e.g. because another file was opened.
  const stop = useRef(false)
  useEffect(() => {
    stop.current = false
    return () => {
      stop.current = true
    }
  }, [])

  const entries = onlyFiltered ? filtered : all
  const cost = engine && price(engine, entries)

  const start = async () => {
    if (!engine) return
    const size = batchSize(engine)
    for (let i = 0; i < entries.length && !stop.current; i += size) {
      setProgress({ done: i, total: entries.length, running: true })
      const chunk = new Map(entries.slice(i, i + size).map((e) => [e.id, e]))
      try {
        const r = await send(
          engine,
          [...chunk.values()].map((e) => ({ id: e.id, msgctxt: e.msgctxt, msgid: e.msgid, msgid_plural: e.msgid_plural, comment: e.extractedComment, current: e.msgstr }))
        )
        if (!r.review) throw new Error(__('The server is older and cannot proofread yet. Update it first.'))
        setRows((old) => [
          ...old,
          ...r.results.flatMap((x) => {
            const e = chunk.get(x.id)
            // A proposal that damages placeholders is worse than none.
            if (!e || checkEntry({ ...e, msgstr: x.forms }).some((q) => q.level === 'error')) return []
            return [{ id: e.id, source: e.msgid, before: e.msgstr, after: x.forms, note: x.note }]
          })
        ])
      } catch (e) {
        setErr(errMsg(e))
        setProgress({ done: i, total: entries.length, running: false })
        return
      }
      setProgress({ done: Math.min(i + size, entries.length), total: entries.length, running: true })
    }
    setProgress((p) => p && { ...p, running: false })
  }

  const running = !!progress?.running
  return (
    <Modal
      title={__('Proofread with AI')}
      sub={__('AI looks for mistakes in finished translations. It changes nothing by itself, you pick the corrections.')}
      wide
      onClose={onClose}
      closeDisabled={running}
      footer={
        <>
          <span className="spacer" />
          {running ? (
            <button
              className="btn"
              onClick={() => {
                stop.current = true
                setProgress((p) => p && { ...p })
              }}
            >
              {__('Stop')}
            </button>
          ) : (
            <button className="btn" onClick={onClose}>
              {progress ? __('Close') : __('Cancel')}
            </button>
          )}
          {!progress && (
            <button className="btn primary" disabled={!engine || !entries.length} onClick={start}>
              {__('Proofread %s', strings(entries.length))}
            </button>
          )}
          {progress && !running && rows.length > 0 && (
            <button className="btn primary" disabled={!picked.size} onClick={() => onApply(rows.filter((r) => picked.has(r.id)))}>
              {_n('Change %s string', 'Change %s strings', picked.size)}
            </button>
          )}
        </>
      }
    >
      {!progress && !engines.length && (
        <div className="box">
          {__('No AI is set up. DeepL cannot proofread.')}{' '}
          <button className="link" onClick={onOpenSettings}>
            {__('Open Settings')}
          </button>
        </div>
      )}
      {!progress && engines.length > 0 && (
        <>
          <label className="field">
            <span>{__('Translator')}</span>
            <select value={engine} onChange={(e) => setEngine(e.target.value as MtEngine)}>
              {engines.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.label}
                </option>
              ))}
            </select>
          </label>
          {filtered.length < all.length && (
            <label className="field check">
              <input type="checkbox" checked={onlyFiltered} onChange={(e) => setOnlyFiltered(e.target.checked)} />
              <span>{__('Only strings in the current filter and search (%s)', num(filtered.length))}</span>
            </label>
          )}
          {cost !== undefined && <div className="muted">{__('Estimated price: at most about %s', usd(cost))}</div>}
        </>
      )}
      {progress && (
        <div role="status" className="muted">
          {__('Proofread %1$s of %2$s, proposals: %3$s', num(progress.done), num(progress.total), num(rows.length))}
          {running && stop.current ? ' · ' + __('Stopping…') : ''}
        </div>
      )}
      {err && <div className="error-box">{err}</div>}
      {rows.length > 0 && (
        <ChangeList
          rows={rows}
          picked={picked}
          onPick={(ids, on) =>
            setPicked((s) => {
              const n = new Set(s)
              for (const id of ids) on ? n.add(id) : n.delete(id)
              return n
            })
          }
        />
      )}
      {progress && !running && !err && !rows.length && <div className="muted">{__('AI found nothing to correct.')}</div>}
    </Modal>
  )
}
