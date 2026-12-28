import type { GlosaApi, PoEntry, Settings } from '@shared/types'
import { __, _n, setLanguage, uiLocale } from '@shared/i18n'

declare global {
  interface Window {
    glosa: GlosaApi
  }
}

const MAC = navigator.platform.startsWith('Mac')
/** Texts are translated while rendering, so a re-render after this call is enough. */
export function applyLanguage(code: string): void {
  setLanguage(code)
  if (!MAC) MOD = code === 'de' ? 'Strg' : 'Ctrl' // the label on German keyboards
  document.documentElement.lang = code
}

/** Shortcut key: Cmd on a Mac, Ctrl elsewhere. */
export let MOD = MAC ? 'Cmd' : 'Ctrl'
export const modKey = (e: { ctrlKey: boolean; metaKey: boolean }): boolean => (MAC ? e.metaKey : e.ctrlKey)

export const api = (): GlosaApi => window.glosa

/** "1 string", "3 strings". */
export const strings = (n: number) => _n('%s string', '%s strings', n)
/** Number formatted by the interface language. */
export const num = (n: number) => n.toLocaleString(uiLocale())
export const day = (d: string | number | Date) => new Date(d).toLocaleDateString(uiLocale())
export const dateTime = (d: string | number | Date) => new Date(d).toLocaleString(uiLocale(), { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })
export const files = (n: number) => _n('%s file', '%s files', n)
const usdFormat = (digits: number) => new Intl.NumberFormat(uiLocale(), { style: 'currency', currency: 'USD', currencyDisplay: 'narrowSymbol', minimumFractionDigits: digits, maximumFractionDigits: digits })
/** Price in dollars; small amounts are not rounded to zero. */
export const usd = (n: number) => usdFormat(2).format(n > 0 && n < 0.01 ? 0.01 : n)

/** Removes the technical prefix that Electron adds to errors from the main process. */
export function errMsg(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e)
  return m.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
}

/** The local AI is not offered: the server has it turned off, or no model is selected on this computer. */
export const ollamaOff = (s: Settings | null | undefined): boolean => (s?.mode === 'server' ? !s.serverOllama : !s?.ollamaModel)

/** The source text in which glossary terms are searched. */
export const sourceText = (e: { msgid: string; msgid_plural?: string }) => e.msgid + (e.msgid_plural ? ' ' + e.msgid_plural : '')

export type EntryStatus = 'translated' | 'fuzzy' | 'untranslated'

export function statusOf(e: PoEntry): EntryStatus {
  if (!e.msgstr.some((s) => s)) return 'untranslated'
  if (e.fuzzy) return 'fuzzy'
  return 'translated'
}

export function pluralLabels(locale: string, n: number): string[] {
  if (n === 3 && /^(cs|sk)/i.test(locale)) return ['1', '2–4', __('5 or more')]
  if (n === 2) return [__('Singular'), __('Plural')]
  return Array.from({ length: n }, (_, i) => __('Form %s', i))
}
