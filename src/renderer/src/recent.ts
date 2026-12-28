import type { PoDocument } from '@shared/types'
import { statusOf } from './util'

export interface RecentFile {
  path: string
  fileName: string
  language: string
  total: number
  translated: number
  fuzzy: number
  untranslated: number
  openedAt: string
}

const KEY = 'glosa.recent'

export function loadRecent(): RecentFile[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(v) ? v : []
  } catch {
    return []
  }
}

/** Adds a file to the list of recent ones (only files with a path on the disk, not templates). */
export function rememberRecent(doc: PoDocument): RecentFile[] {
  if (!doc.path || doc.isTemplate) return loadRecent()
  const c = { translated: 0, fuzzy: 0, untranslated: 0 }
  doc.entries.forEach((e) => c[statusOf(e)]++)
  const item: RecentFile = {
    path: doc.path,
    fileName: doc.fileName,
    language: doc.headers['Language'] ?? '',
    total: doc.entries.length,
    ...c,
    openedAt: new Date().toISOString()
  }
  const list = [item, ...loadRecent().filter((r) => r.path !== doc.path)].slice(0, 12)
  localStorage.setItem(KEY, JSON.stringify(list))
  return list
}

export function forgetRecent(path: string): RecentFile[] {
  const list = loadRecent().filter((r) => r.path !== path)
  localStorage.setItem(KEY, JSON.stringify(list))
  return list
}
