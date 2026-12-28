// Czech typography: quotation marks, ellipsis, spaces before % and after one-letter words.
import { __ } from '@shared/i18n'

// Parts that must stay as they are: printf placeholders, variables, tags, entities, shortcodes, code and addresses.
const KEEP = /%%|%(?:\d+\$)?[-+0#']*(?:\d+|\*)?(?:\.\d+)?[bcdeEfFgGiosuxX]|\{\{?[\w.-]+\}?\}|<\/?[a-zA-Z!][^<>]*>|&(?:[a-zA-Z]+|#\d+|#x[0-9a-fA-F]+);|\[[^[\]]*\]|`[^`]*`|https?:\/\/[^\s"<>]+/g
const MARK = '\uE000-\uF8FF'
const NBSP = '\u00a0'

/** Every kept part becomes one character, so that the rules see "%s" as a word and quotes can go around tags. */
function masked(text: string, rule: (t: string) => string): string {
  const kept: string[] = []
  const t = text.replace(KEEP, (m) => {
    if (m === '%%' || kept.length >= 6000) return m
    return String.fromCharCode(0xe000 + kept.push(m) - 1)
  })
  return rule(t).replace(/[\uE000-\uF8FF]/g, (c) => kept[c.charCodeAt(0) - 0xe000] ?? c)
}

const quotes = (t: string) =>
  t
    .replace(/“([^“”„"]*)”/g, '„$1“')
    .replace(/„([^“”„"]*)["”]/g, '„$1“')
    .replace(new RegExp(`(^|[\\s(–—${MARK}])"(?=\\S)([^"„“”]*)(?<=\\S)"(?![\\p{L}\\p{N}])`, 'gu'), '$1„$2“')
const ellipsis = (t: string) => t.replace(/(?<!\.)\.{3}(?!\.)/g, '…')
const percent = (t: string) => t.replace(new RegExp(`([\\d${MARK}])(%%?)(?![\\p{L}\\p{N}%])`, 'gu'), `$1${NBSP}$2`)
const spaces = (t: string) =>
  t
    .replace(new RegExp(`(?<![\\p{L}\\p{N}${MARK}])([ksvzouai]) (?=\\S)`, 'giu'), `$1${NBSP}`)
    .replace(new RegExp(`([\\d${MARK}]) (%%?)(?![\\p{L}\\p{N}%])`, 'gu'), `$1${NBSP}$2`)

/** All corrections including the non-breaking spaces. */
export const fixTypography = (text: string): string => masked(text, (t) => spaces(percent(ellipsis(quotes(t)))))

/** What the quality check reports. Missing non-breaking spaces are not an error, only the correction adds them. */
export function typographyIssues(text: string): string[] {
  const breaks = (rule: (t: string) => string) => masked(text, rule) !== text
  return [
    ...(breaks(quotes) ? [__('Czech quotation marks are „ and “.')] : []),
    ...(breaks(ellipsis) ? [__('Use one character … instead of three dots.')] : []),
    ...(breaks(percent) ? [__('A space is missing before %.')] : [])
  ]
}
