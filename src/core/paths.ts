import { mkdirSync } from 'node:fs'

let dir = ''

/** Složka s daty (glosář, paměť překladů). Desktop i server ji nastaví při startu. */
export function setDataDir(d: string): void {
  mkdirSync(d, { recursive: true })
  dir = d
}

export function dataDir(): string {
  if (!dir) throw new Error('Složka s daty není nastavena.')
  return dir
}
