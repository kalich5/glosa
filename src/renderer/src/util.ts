import type { GlosaApi, PoEntry, Settings } from '@shared/types'

declare global {
  interface Window {
    glosa: GlosaApi
  }
}

const MAC = navigator.platform.startsWith('Mac')
/** Klávesa zkratek: na Macu Cmd, jinde Ctrl. */
export const MOD = MAC ? 'Cmd' : 'Ctrl'
export const modKey = (e: { ctrlKey: boolean; metaKey: boolean }): boolean => (MAC ? e.metaKey : e.ctrlKey)

export const api = (): GlosaApi => window.glosa

/** „1 řetězec“, „3 řetězce“, „5 řetězců“. */
export const strings = (n: number) => `${n.toLocaleString('cs-CZ')} ${n === 1 ? 'řetězec' : n >= 2 && n <= 4 ? 'řetězce' : 'řetězců'}`

/** Odstraní technický prefix, který Electron přidává k chybám z hlavního procesu. */
export function errMsg(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e)
  return m.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
}

/** Lokální AI se nenabízí: server ji nemá zapnutou, nebo na tomto PC není vybraný model. */
export const ollamaOff = (s: Settings | null | undefined): boolean => (s?.mode === 'server' ? !s.serverOllama : !s?.ollamaModel)

/** Originál, ve kterém se hledají termíny glosáře. */
export const sourceText = (e: { msgid: string; msgid_plural?: string }) => e.msgid + (e.msgid_plural ? ' ' + e.msgid_plural : '')

export type EntryStatus = 'translated' | 'fuzzy' | 'untranslated'

export function statusOf(e: PoEntry): EntryStatus {
  if (!e.msgstr.some((s) => s)) return 'untranslated'
  if (e.fuzzy) return 'fuzzy'
  return 'translated'
}

export function pluralLabels(locale: string, n: number): string[] {
  if (n === 3 && /^(cs|sk)/i.test(locale)) return ['1', '2–4', '5 a více']
  if (n === 2) return ['Jednotné číslo', 'Množné číslo']
  return Array.from({ length: n }, (_, i) => `Tvar ${i}`)
}
