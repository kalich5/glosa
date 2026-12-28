// Unsaved work kept aside, so that it survives a crash or a power failure. Stays only on this computer.
import { app } from 'electron'
import { readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { PoDocument, Recovery } from '@shared/types'
import { loadAny } from '../core/po'

const file = () => join(app.getPath('userData'), 'recovery.json')

export function saveRecovery(doc: PoDocument): void {
  const tmp = file() + '.tmp'
  writeFileSync(tmp, JSON.stringify({ at: Date.now(), doc }))
  renameSync(tmp, file())
}

export const clearRecovery = (): void => rmSync(file(), { force: true })

export async function loadRecovery(): Promise<Recovery | null> {
  let r: { at: number; doc: PoDocument }
  try {
    r = JSON.parse(readFileSync(file(), 'utf8'))
    if (!Array.isArray(r.doc?.entries)) return null
  } catch {
    return null
  }
  let changed = false
  if (r.doc.path)
    try {
      changed = statSync(r.doc.path).mtimeMs > r.at
      // Header comments and obsolete entries are read from the file itself.
      await loadAny(r.doc.path, r.doc.nplurals)
    } catch {
      /* the file was moved or deleted: the work can still be saved */
    }
  return { ...r, changed }
}
