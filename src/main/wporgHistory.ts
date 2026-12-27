// Historie práce na translate.wordpress.org: co se odeslalo, schválilo a odmítlo. Jen v tomto počítači.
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
  /** Počet řetězců, když se nepodařilo zjistit, které se změnily (items je pak prázdné). */
  sent?: number
  items: WporgHistoryItem[]
}

const file = () => join(app.getPath('userData'), 'wporg-historie.jsonl')

/** Změna na webu už proběhla, chyba zápisu historie ji proto nesmí ohlásit jako neúspěšnou. */
export function remember(line: Omit<Line, 'at'>): void {
  try {
    appendFileSync(file(), JSON.stringify({ at: new Date().toISOString(), ...line }) + '\n', 'utf8')
  } catch (e) {
    console.error('Historii WordPress.org se nepodařilo zapsat:', e)
  }
}

// shortcut: čte se celý soubor; až bude mít desítky MB, rozdělit po letech.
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
        return // nedopsaný řádek (např. výpadek proudu)
      }
      // Schvalování po jednom: rozhodnutí u stejného projektu ze stejného dne jsou jeden záznam.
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
