import { useEffect, useRef, useState } from 'react'
import type { PoEntry } from '@shared/types'
import { statusOf, strings } from '../util'
import { __ } from '@shared/i18n'

const ROW = 60

interface Props {
  entries: PoEntry[]
  selectedId: number | null
  errorIds: Set<number>
  onSelect: (id: number) => void
}

/** Virtualized list of strings – renders only the visible cards even with tens of thousands of items. */
export function EntryList({ entries, selectedId, errorIds, onSelect }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  const [scroll, setScroll] = useState(0)
  const [height, setHeight] = useState(600)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(() => setHeight(el.clientHeight))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  useEffect(() => {
    const el = ref.current
    if (!el || selectedId === null) return
    const idx = entries.findIndex((e) => e.id === selectedId)
    if (idx < 0) return
    const top = idx * ROW
    if (top < el.scrollTop) el.scrollTop = top
    else if (top + ROW > el.scrollTop + el.clientHeight) el.scrollTop = top + ROW - el.clientHeight
  }, [selectedId, entries])

  const start = Math.max(0, Math.floor(scroll / ROW) - 8)
  const end = Math.min(entries.length, Math.ceil((scroll + height) / ROW) + 8)

  return (
    <div className="entry-list" ref={ref} onScroll={(e) => setScroll(e.currentTarget.scrollTop)} role="listbox" aria-label={__('Strings')}>
      <div style={{ height: entries.length * ROW + 12, position: 'relative' }}>
        {entries.slice(start, end).map((e, i) => {
          const st = statusOf(e)
          return (
            <button
              key={e.id}
              role="option"
              aria-selected={e.id === selectedId}
              className={`item ${st} ${e.id === selectedId ? 'selected' : ''}`}
              style={{ top: (start + i) * ROW, height: ROW - 4 }}
              onClick={() => onSelect(e.id)}
            >
              <span className={`dot ${errorIds.has(e.id) ? 'error' : st}`} />
              <span className="txt">
                <span className="src">
                  {e.msgctxt && <span className="ctx">{e.msgctxt}</span>}
                  {e.msgid}
                </span>
                <span className="tgt">{e.msgstr[0] || __('Not translated')}</span>
              </span>
            </button>
          )
        })}
      </div>
      {entries.length === 0 && <div className="empty">{__('No strings match the filter.')}</div>}
    </div>
  )
}
