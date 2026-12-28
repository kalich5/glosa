import { mkdirSync } from 'node:fs'
import { __ } from '@shared/i18n'

let dir = ''

/** Data folder (glossary, translation memory). Both the desktop app and the server set it at start. */
export function setDataDir(d: string): void {
  mkdirSync(d, { recursive: true })
  dir = d
}

export function dataDir(): string {
  if (!dir) throw new Error(__('The data folder is not set.'))
  return dir
}
