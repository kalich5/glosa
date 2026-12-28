import type { GlossaryHit, PoEntry, QaIssue } from './types'
import { __ } from '@shared/i18n'
import { typographyIssues } from './typography'

// A space after % is not taken as a flag: "50% off" is not a placeholder.
export const TOKEN_RE =
  /%(?:\d+\$)?[-+0#']*(?:\d+|\*)?(?:\.\d+)?[bcdeEfFgGiosuxX%]|\{\{?[\w.-]+\}?\}|<\/?[a-zA-Z][^<>]*>|&(?:[a-zA-Z]+|#\d+|#x[0-9a-fA-F]+);/g

const PRINTF_RE = /%(?:\d+\$)?[-+0#']*(?:\d+|\*)?(?:\.\d+)?[bcdeEfFgGiosuxX]/g
const TAG_RE = /<\/?([a-zA-Z][\w-]*)[^<>]*>/g
const BRACE_RE = /\{\{?[\w.-]+\}?\}/g

const sorted = (a: string[]) => [...a].sort().join('\u0001')

function printfSig(s: string): string {
  // Numbered ones (%1$s) can be reordered, unnumbered ones have to match in count and type.
  return sorted((s.match(PRINTF_RE) ?? []).map((t) => t.replace(/^(%(?:\d+\$)?)[-+0#'\d.]*/, '$1')))
}

function tagSig(s: string): string {
  return sorted([...s.matchAll(TAG_RE)].map((m) => (m[0].startsWith('</') ? '/' : '') + m[1].toLowerCase()))
}

function stem(w: string): string {
  return w.toLowerCase().slice(0, Math.max(3, Math.min(5, w.length - 2)))
}

/** This is how the Czech WordPress.org glossary marks words that are left out in Czech (please, sorry, your). */
export const NOT_TRANSLATED = /^nepřekládáme/i

export const isCzech = (lang: string) => /^cs\b|^cs_/i.test(lang)

export function checkEntry(e: PoEntry, glossary: GlossaryHit[] = [], forms: string[] = [], lang = ''): QaIssue[] {
  const issues: QaIssue[] = []
  if (!e.msgstr.some((s) => s)) return issues
  const sources = e.msgid_plural ? [e.msgid, e.msgid_plural] : [e.msgid]
  e.msgstr.forEach((t, i) => {
    const label = e.msgstr.length > 1 ? __(' (form %s)', forms[i] ?? i + 1) : ''
    if (!t) {
      issues.push({ level: 'warning', message: __('The translation is missing%s.', label) })
      return
    }
    const src = sources[Math.min(i, sources.length - 1)]
    // In plurals, the singular may leave out the number (%d → "one").
    const pf = printfSig(t)
    if (pf !== printfSig(src) && !(e.msgid_plural && sources.some((s) => printfSig(s) === pf))) {
      if (!(e.msgid_plural && i === 0 && pf === ''))
        issues.push({ level: 'error', message: __('Placeholders (%%s, %%d…) do not match the source%s.', label) })
    }
    if (tagSig(t) !== tagSig(src)) issues.push({ level: 'warning', message: __('HTML tags do not match the source%s.', label) })
    if (sorted(t.match(BRACE_RE) ?? []) !== sorted(src.match(BRACE_RE) ?? []))
      issues.push({ level: 'error', message: __('Variables {…} do not match the source%s.', label) })
    if (/^\s/.test(src) !== /^\s/.test(t) || /\s$/.test(src) !== /\s$/.test(t))
      issues.push({ level: 'warning', message: __('Leading or trailing spaces differ%s.', label) })
    const endS = src.trim().slice(-1)
    const endT = t.trim().slice(-1)
    if (/[.:!?…]/.test(endS) !== /[.:!?…]/.test(endT))
      issues.push({ level: 'warning', message: __('The final punctuation differs%s.', label) })
    if (i === 0 && t === src && src.includes(' ') && /[a-z]{4,}/i.test(src))
      issues.push({ level: 'warning', message: __('The translation is the same as the source.') })
  })
  if (isCzech(lang)) for (const message of new Set(e.msgstr.flatMap(typographyIssues))) issues.push({ level: 'warning', kind: 'typography', message })
  const all = e.msgstr.join(' ').toLowerCase()
  // The same term can be in the glossary several times (noun, verb…) – a match with one variant is enough.
  const bySource = new Map<string, GlossaryHit[]>()
  for (const g of glossary) {
    if (g.check === false || NOT_TRANSLATED.test(g.target)) continue // only a hint (e.g. Microsoft terminology)
    const k = g.source.toLowerCase()
    bySource.set(k, [...(bySource.get(k) ?? []), g])
  }
  for (const [src, group] of bySource) {
    const variants = group.flatMap((g) => g.target.split(/[,;/]/)).map((v) => v.trim()).filter(Boolean)
    if (variants.some((v) => v.toLowerCase() === src)) continue
    const ok = variants.some((v) => v.split(/\s+/).every((w) => all.includes(stem(w))))
    if (!ok) issues.push({ level: 'warning', kind: 'glossary', message: __('Glossary: “%1$s” → %2$s', group[0].source, [...new Set(variants)].map((v) => __('“%s”', v)).join(' / ')) })
  }
  return issues
}
