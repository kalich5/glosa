// UI translations. English is the source language; catalogs are regular .po files compiled to JSON by scripts/i18n.mjs.
import cs from './cs.json'

type Catalog = Record<string, string | string[]>

/** Languages of the user interface. The code is also a valid BCP 47 tag for Intl. */
export const UI_LANGUAGES: { code: string; name: string; catalog: Catalog }[] = [
  { code: 'en', name: 'English', catalog: {} },
  { code: 'cs', name: 'Čeština', catalog: cs }
]

let current: () => string = () => 'en'

/** The server serves several devices at once, so it supplies the language per request. */
export function setLanguageSource(source: () => string): void {
  current = source
}

export function setLanguage(code: string): void {
  current = () => code
}

/** Language tag for formatting numbers and dates. */
export const uiLocale = (): string => current()

const catalog = (): Catalog => UI_LANGUAGES.find((l) => l.code === current())?.catalog ?? {}

/** First supported language from the list of preferences (e.g. ["cs-CZ", "en-US"]). */
export function matchLanguage(preferred: readonly string[]): string {
  for (const p of preferred) {
    const base = p.toLowerCase().split(/[-_]/)[0]
    const hit = UI_LANGUAGES.find((l) => l.code === base)
    if (hit) return hit.code
  }
  return 'en'
}

type Arg = string | number | undefined

/** Replaces %s in order and %1$s by position. A doubled %% stands for a single percent sign before s. */
export function format(msg: string, args: Arg[]): string {
  let i = 0
  return msg.replace(/%%(?=[sd])|%(?:(\d+)\$)?s/g, (m, pos?: string) => (m === '%%' ? '%' : String(args[pos ? Number(pos) - 1 : i++] ?? '')))
}

/** Marks a text for translation without translating it (constants evaluated before the language is known). */
export const N_ = (msg: string): string => msg

export function __(msg: string, ...args: Arg[]): string {
  const t = catalog()[msg]
  return format(typeof t === 'string' ? t : msg, args)
}

/** The same English text with a different meaning; the context is only for translators. */
export function _x(msg: string, context: string, ...args: Arg[]): string {
  const t = catalog()[context + '\u0004' + msg]
  return format(typeof t === 'string' ? t : msg, args)
}

const CATEGORIES: Record<number, string[]> = { 1: ['other'], 2: ['one', 'other'], 3: ['one', 'few', 'other'], 4: ['one', 'two', 'few', 'other'] }

/** Index of the plural form; its order matches the Plural-Forms header of the .po files. */
export function pluralIndex(lang: string, n: number, forms: number): number {
  const i = CATEGORIES[forms]?.indexOf(new Intl.PluralRules(lang).select(n)) ?? -1
  return i < 0 ? forms - 1 : i
}

/** Count with a noun. The first %s is the formatted number. */
export function _n(one: string, many: string, n: number, ...args: Arg[]): string {
  const t = catalog()[one]
  const forms = Array.isArray(t) ? t : [one, many]
  return format(forms[pluralIndex(Array.isArray(t) ? current() : 'en', n, forms.length)], [n.toLocaleString(current()), ...args])
}
