// History of work on translate.wordpress.org: what was submitted, approved and rejected. Only on this computer.
import { app } from 'electron'
import { appendFileSync, existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { WporgHistoryEntry, WporgHistoryItem } from '../shared/types'

interface Line {
  at: string
  action: 'submit' | 'review'
  path: string
  locale: string
  user?: string
  message?: string
  /** Number of strings when it was not possible to find out which ones changed (items is empty then). */
  sent?: number
  items: WporgHistoryItem[]
}

const file = () => join(app.getPath('userData'), 'wporg-historie.jsonl')

/** The change on the web is already done, so an error in writing the history must not report it as failed. */
export function remember(line: Omit<Line, 'at'>): void {
  try {
    appendFileSync(file(), JSON.stringify({ at: new Date().toISOString(), ...line }) + '\n', 'utf8')
  } catch (e) {
    console.error('Could not write the WordPress.org history:', e)
  }
}

// shortcut: the whole file is read; split it by years once it has tens of MB.
function groups(): (Line & { id: number })[] {
  if (!existsSync(file())) return []
  const out: (Line & { id: number })[] = []
  readFileSync(file(), 'utf8')
    .split('\n')
    .forEach((text, id) => {
      if (!text) return
      let l: Line
      try {
        l = JSON.parse(text)
      } catch {
        return // incomplete line (e.g. after a power failure)
      }
      // Approving one by one: decisions in the same project on the same day are one record.
      const p = out[out.length - 1]
      if (p && l.action === 'review' && p.action === 'review' && p.path === l.path && p.locale === l.locale && p.user === l.user && new Date(p.at).toDateString() === new Date(l.at).toDateString()) {
        p.items.push(...l.items)
        p.at = l.at
      } else out.push({ ...l, id })
    })
  return out
}

export function history(search: string): WporgHistoryEntry[] {
  const q = search.toLowerCase()
  const hit = (g: Line) => !q || g.path.toLowerCase().includes(q) || g.items.some((i) => [i.msgid, ...i.msgstr].some((t) => t.toLowerCase().includes(q)))
  return groups()
    .filter(hit)
    .reverse()
    .map(({ items, sent, ...g }) => {
      const n = (s: WporgHistoryItem['status']) => items.filter((i) => i.status === s).length
      return { ...g, known: sent === undefined, total: sent ?? items.length, current: n('current'), waiting: n('waiting'), rejected: n('rejected') }
    })
}

export const historyItems = (id: number): WporgHistoryItem[] => groups().find((g) => g.id === id)?.items ?? []
