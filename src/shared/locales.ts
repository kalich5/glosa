import type { PoDocument } from './types'

// Jazyky: WordPress locale (do hlavičky a názvu souboru), kód na translate.wordpress.org a pravidla množného čísla.

export interface LocaleInfo {
  wp: string // cs_CZ
  gp: string // cs (translate.wordpress.org)
  name: string // název v daném jazyce
  ai: string // název jazyka pro AI (česky)
  deepl: string // kód cílového jazyka DeepL
  plural: string
}

const P = {
  cs: 'nplurals=3; plural=(n==1) ? 0 : (n>=2 && n<=4) ? 1 : 2;',
  pl: 'nplurals=3; plural=(n==1 ? 0 : n%10>=2 && n%10<=4 && (n%100<12 || n%100>14) ? 1 : 2);',
  ru: 'nplurals=3; plural=(n%10==1 && n%100!=11 ? 0 : n%10>=2 && n%10<=4 && (n%100<12 || n%100>14) ? 1 : 2);',
  two: 'nplurals=2; plural=n != 1;',
  fr: 'nplurals=2; plural=n > 1;',
  one: 'nplurals=1; plural=0;',
  sl: 'nplurals=4; plural=(n%100==1 ? 0 : n%100==2 ? 1 : n%100==3 || n%100==4 ? 2 : 3);'
}

export const LOCALES: LocaleInfo[] = [
  { wp: 'cs_CZ', gp: 'cs', name: 'Čeština', ai: 'čeština', deepl: 'CS', plural: P.cs },
  { wp: 'sk_SK', gp: 'sk', name: 'Slovenčina', ai: 'slovenština', deepl: 'SK', plural: P.cs },
  { wp: 'de_DE', gp: 'de', name: 'Deutsch', ai: 'němčina', deepl: 'DE', plural: P.two },
  { wp: 'en_GB', gp: 'en-gb', name: 'English (UK)', ai: 'britská angličtina', deepl: 'EN-GB', plural: P.two },
  { wp: 'pl_PL', gp: 'pl', name: 'Polski', ai: 'polština', deepl: 'PL', plural: P.pl },
  { wp: 'hu_HU', gp: 'hu', name: 'Magyar', ai: 'maďarština', deepl: 'HU', plural: P.two },
  { wp: 'fr_FR', gp: 'fr', name: 'Français', ai: 'francouzština', deepl: 'FR', plural: P.fr },
  { wp: 'es_ES', gp: 'es', name: 'Español', ai: 'španělština', deepl: 'ES', plural: P.two },
  { wp: 'it_IT', gp: 'it', name: 'Italiano', ai: 'italština', deepl: 'IT', plural: P.two },
  { wp: 'nl_NL', gp: 'nl', name: 'Nederlands', ai: 'nizozemština', deepl: 'NL', plural: P.two },
  { wp: 'pt_BR', gp: 'pt-br', name: 'Português do Brasil', ai: 'brazilská portugalština', deepl: 'PT-BR', plural: P.fr },
  { wp: 'pt_PT', gp: 'pt', name: 'Português', ai: 'portugalština', deepl: 'PT-PT', plural: P.two },
  { wp: 'uk', gp: 'uk', name: 'Українська', ai: 'ukrajinština', deepl: 'UK', plural: P.ru },
  { wp: 'ru_RU', gp: 'ru', name: 'Русский', ai: 'ruština', deepl: 'RU', plural: P.ru },
  { wp: 'sl_SI', gp: 'sl', name: 'Slovenščina', ai: 'slovinština', deepl: 'SL', plural: P.sl },
  { wp: 'hr', gp: 'hr', name: 'Hrvatski', ai: 'chorvatština', deepl: 'HR', plural: P.ru },
  { wp: 'ro_RO', gp: 'ro', name: 'Română', ai: 'rumunština', deepl: 'RO', plural: 'nplurals=3; plural=(n==1 ? 0 : (n==0 || (n%100 > 0 && n%100 < 20)) ? 1 : 2);' },
  { wp: 'sv_SE', gp: 'sv', name: 'Svenska', ai: 'švédština', deepl: 'SV', plural: P.two },
  { wp: 'da_DK', gp: 'da', name: 'Dansk', ai: 'dánština', deepl: 'DA', plural: P.two },
  { wp: 'fi', gp: 'fi', name: 'Suomi', ai: 'finština', deepl: 'FI', plural: P.two },
  { wp: 'ja', gp: 'ja', name: '日本語', ai: 'japonština', deepl: 'JA', plural: P.one },
  { wp: 'zh_CN', gp: 'zh-cn', name: '简体中文', ai: 'zjednodušená čínština', deepl: 'ZH-HANS', plural: P.one }
]

/** Najde jazyk podle WP locale (cs_CZ), kódu GlotPress (cs) nebo jen jazyka (cs-CZ, cs). */
export function findLocale(code: string | undefined): LocaleInfo | undefined {
  if (!code) return undefined
  const c = code.trim().toLowerCase().replace('-', '_')
  return (
    LOCALES.find((l) => l.wp.toLowerCase() === c) ??
    LOCALES.find((l) => l.gp.replace('-', '_') === c) ??
    LOCALES.find((l) => l.wp.toLowerCase().split('_')[0] === c.split('_')[0])
  )
}

export function npluralsOf(plural: string): number {
  return Number(plural.match(/nplurals\s*=\s*(\d+)/)?.[1] ?? 2)
}

/** Textová doména souboru (X-Domain, jinak název souboru bez jazyka); u pluginů z WordPress.org je to slug. */
export function guessDomain(doc: PoDocument): string {
  if (doc.headers['X-Domain']) return doc.headers['X-Domain']
  const base = doc.fileName.replace(/\.(po|pot|mo)$/i, '')
  const m = base.match(/^(.+)[-_]([a-z]{2,3}(?:_[A-Z]{2})?)$/)
  return (m && findLocale(m[2]) ? m[1] : base) || 'messages'
}
