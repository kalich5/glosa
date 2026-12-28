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
  document.documentElement.lang = code
}

/** Klávesa zkratek: na Macu Cmd, jinde Ctrl. */
export const MOD = MAC ? 'Cmd' : 'Ctrl'
export const modKey = (e: { ctrlKey: boolean; metaKey: boolean }): boolean => (MAC ? e.metaKey : e.ctrlKey)

export const api = (): GlosaApi => window.glosa

/** „1 řetězec“, „3 řetězce“, „5 řetězců“. */
export const strings = (n: number) => _n('%s string', '%s strings', n)
/** Číslo podle jazyka prostředí. */
export const num = (n: number) => n.toLocaleString(uiLocale())
export const day = (d: string | number | Date) => new Date(d).toLocaleDateString(uiLocale())
export const dateTime = (d: string | number | Date) => new Date(d).toLocaleString(uiLocale(), { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })
export const files = (n: number) => _n('%s file', '%s files', n)
const usdFormat = (digits: number) => new Intl.NumberFormat(uiLocale(), { style: 'currency', currency: 'USD', currencyDisplay: 'narrowSymbol', minimumFractionDigits: digits, maximumFractionDigits: digits })
/** Cena v dolarech; drobné částky se nezaokrouhlí na nulu. */
export const usd = (n: number) => usdFormat(2).format(n > 0 && n < 0.01 ? 0.01 : n)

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
  if (n === 3 && /^(cs|sk)/i.test(locale)) return ['1', '2–4', __('5 or more')]
  if (n === 2) return [__('Singular'), __('Plural')]
  return Array.from({ length: n }, (_, i) => __('Form %s', i))
}
