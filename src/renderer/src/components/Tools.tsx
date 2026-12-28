// Tools for the whole file: update from a template, find and replace, typography.
import { useEffect, useMemo, useState } from 'react'
import type { MergeStats, PoDocument, PoEntry, Recovery } from '@shared/types'
import { replacer } from '@shared/replace'
import { fixTypography } from '@shared/typography'
import { __, _n } from '@shared/i18n'
import { dateTime, num, strings } from '../util'
import { Modal } from './Dialogs'

export interface Change {
  id: number
  source: string
  before: string[]
  after: string[]
  note?: string
}

/** Longer lists would only slow the window down; what is not shown is not changed. */
const LIMIT = 500

function changes(entries: PoEntry[], fix: (t: string) => string): Change[] {
  return entries.flatMap((e) => {
    const after = e.msgstr.map(fix)
    return after.some((t, i) => t !== e.msgstr[i]) ? [{ id: e.id, source: e.msgid, before: e.msgstr, after }] : []
  })
}

/** List of proposed changes with checkboxes: before and after. */
export function ChangeList({ rows, picked, onPick }: { rows: Change[]; picked: Set<number>; onPick: (ids: number[], on: boolean) => void }) {
  const all = rows.every((r) => picked.has(r.id))
  return (
    <div className="changes">
      <label className="field check">
        <input type="checkbox" checked={all} onChange={() => onPick(rows.map((r) => r.id), !all)} />
        <span>{__('Select all')}</span>
      </label>
      {rows.map((r) => (
        <label key={r.id} className="change">
          <input type="checkbox" checked={picked.has(r.id)} onChange={(e) => onPick([r.id], e.target.checked)} />
          <span>
            <small className="muted">{r.source}</small>
            {r.after.map((t, i) =>
              t === r.before[i] ? null : (
                <span key={i}>
                  {r.before[i] && <del>{r.before[i]}</del>}
                  <ins>{t}</ins>
                </span>
              )
            )}
            {r.note && <small className="muted">{r.note}</small>}
          </span>
        </label>
      ))}
    </div>
  )
}

type Apply = (rows: Change[]) => void

function ChangesDialog({ title, sub, rows, search, empty, children, onApply, onClose }: { title: string; sub?: string; rows: Change[]; search?: string; empty: string; children?: React.ReactNode; onApply: Apply; onClose: () => void }) {
  const [off, setOff] = useState<Set<number>>(new Set())
  // Unchecked rows belong to one search only.
  useEffect(() => setOff(new Set()), [search])
  const shown = rows.slice(0, LIMIT)
  const picked = new Set(shown.filter((r) => !off.has(r.id)).map((r) => r.id))
  return (
    <Modal
      title={title}
      sub={sub}
      onClose={onClose}
      wide
      footer={
        <>
          <span className="spacer" />
          <button className="btn" onClick={onClose}>
            {__('Cancel')}
          </button>
          <button className="btn primary" disabled={!picked.size} onClick={() => onApply(shown.filter((r) => picked.has(r.id)))}>
            {_n('Change %s string', 'Change %s strings', picked.size)}
          </button>
        </>
      }
    >
      {children}
      {rows.length > LIMIT && <div className="muted">{__('The first %1$s of %2$s are shown. Change them and run the tool again for the others.', num(LIMIT), num(rows.length))}</div>}
      {shown.length > 0 ? (
        <ChangeList
          rows={shown}
          picked={picked}
          onPick={(ids, on) =>
            setOff((s) => {
              const n = new Set(s)
              for (const id of ids) on ? n.delete(id) : n.add(id)
              return n
            })
          }
        />
      ) : (
        empty && <div className="muted">{empty}</div>
      )}
    </Modal>
  )
}

export function ReplaceDialog({ entries, onApply, onClose }: { entries: PoEntry[]; onApply: Apply; onClose: () => void }) {
  const [o, setO] = useState({ find: '', to: '', matchCase: true, wholeWords: false })
  const rows = useMemo(() => (o.find ? changes(entries, replacer(o)) : []), [entries, o])
  return (
    <ChangesDialog
      search={JSON.stringify([o.find, o.matchCase, o.wholeWords])}
      title={__('Find and replace')}
      sub={__('Searches the translations of the whole file, never the source texts.')}
      rows={rows}
      empty={o.find ? __('Nothing to replace.') : ''}
      onApply={onApply}
      onClose={onClose}
    >
      <ReplaceForm value={o} onChange={setO} />
    </ChangesDialog>
  )
}

function ReplaceForm({ value: o, onChange }: { value: Parameters<typeof replacer>[0]; onChange: (o: Parameters<typeof replacer>[0]) => void }) {
  return (
    <div className="replace-form">
      <label className="field">
        <span>{__('Find')}</span>
        <input autoFocus value={o.find} onChange={(e) => onChange({ ...o, find: e.target.value })} />
      </label>
      <label className="field">
        <span>{__('Replace with')}</span>
        <input value={o.to} onChange={(e) => onChange({ ...o, to: e.target.value })} />
      </label>
      <label className="field check">
        <input type="checkbox" checked={o.matchCase} onChange={(e) => onChange({ ...o, matchCase: e.target.checked })} />
        <span>{__('Match case')}</span>
      </label>
      <label className="field check">
        <input type="checkbox" checked={o.wholeWords} onChange={(e) => onChange({ ...o, wholeWords: e.target.checked })} />
        <span>{__('Whole words only')}</span>
      </label>
    </div>
  )
}

export function TypographyDialog({ entries, onApply, onClose }: { entries: PoEntry[]; onApply: Apply; onClose: () => void }) {
  const rows = useMemo(() => changes(entries, fixTypography), [entries])
  return (
    <ChangesDialog
      title={__('Czech typography')}
      sub={__('Quotation marks „ “, the character … and non-breaking spaces before % and after one-letter words. Placeholders, tags, shortcodes and addresses stay as they are.')}
      rows={rows}
      empty={__('Everything is fine, there is nothing to correct.')}
      onApply={onApply}
      onClose={onClose}
    />
  )
}

export function MergeDialog({ name, stats, doc, onApply, onClose }: { name: string; stats: MergeStats; doc: PoDocument; onApply: () => void; onClose: () => void }) {
  const rows: [string, number][] = [
    [__('Unchanged strings'), stats.kept],
    [__('New strings'), stats.added],
    [__('of them with a similar older translation (needs review)'), stats.similar],
    [__('Changed plural (needs review)'), stats.changed],
    [__('Removed strings'), stats.removed]
  ]
  return (
    <Modal
      title={__('Update from a template')}
      sub={`${doc.fileName} ← ${name}`}
      onClose={onClose}
      footer={
        <>
          <span className="spacer" />
          <button className="btn" onClick={onClose}>
            {__('Cancel')}
          </button>
          <button className="btn primary" onClick={onApply} disabled={!stats.total}>
            {__('Update')}
          </button>
        </>
      }
    >
      {stats.kept + stats.changed < stats.total / 2 && <div className="issue warning">{__('Most strings of the template are not in this file. Is it a template of the same project?')}</div>}
      <table className="data">
        <tbody>
          {rows.map(([label, n]) => (
            <tr key={label}>
              <td>{label}</td>
              <td className="num">{num(n)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="muted">
        {__('After the update the file will have %s. Translations of removed strings stay at the end of the file as obsolete. The file on the disk changes only after you save it; the update cannot be undone with Ctrl+Z.', strings(stats.total))}
      </div>
    </Modal>
  )
}

export function RecoveryDialog({ found, onRestore, onDiscard }: { found: Recovery; onRestore: () => void; onDiscard: () => void }) {
  return (
    <Modal
      title={__('Restore unsaved work?')}
      sub={__('%1$s · last change %2$s', found.doc.fileName, dateTime(found.at))}
      onClose={onDiscard}
      closeDisabled
      footer={
        <>
          <span className="spacer" />
          <button className="btn" onClick={onDiscard}>
            {__('Discard it')}
          </button>
          <button className="btn primary" onClick={onRestore}>
            {__('Restore')}
          </button>
        </>
      }
    >
      <div>{__('Last time Glosa did not close properly and the translation was not saved.')}</div>
      {found.changed && <div className="issue warning">{__('The file on the disk was changed later. If you restore the work and save it, that change will be overwritten.')}</div>}
    </Modal>
  )
}
