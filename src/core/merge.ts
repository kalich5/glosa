import type { MergeStats, PoDocument, PoEntry } from '@shared/types'
import { entryText, field } from './pofile'
import { similarity } from './resources'

const key = (e: PoEntry) => (e.msgctxt ?? '') + '\u0004' + e.msgid
const hasText = (e: PoEntry) => e.msgstr.some((s) => s)

/**
 * Updates a translation from a new template (like msgmerge): the template decides which strings exist and in what order,
 * translations are kept, similar ones are offered for review and the removed ones go among the obsolete entries.
 */
export function mergePot(doc: PoDocument, pot: PoDocument): { doc: PoDocument; stats: MergeStats } {
  const wanted = new Set(pot.entries.map(key))
  const old = new Map(doc.entries.map((e) => [key(e), e]))
  const removed = doc.entries.filter((e) => !wanted.has(key(e)))
  const free = new Set(removed.filter(hasText))
  const added = pot.entries.filter((e) => !old.has(key(e))).length
  // shortcut: similar strings are searched only up to 2 million pairs (seconds); index them by words if larger updates need it.
  const compare = added * free.size <= 2_000_000
  const stats: MergeStats = { total: pot.entries.length, kept: 0, added, similar: 0, changed: 0, removed: removed.length }

  const entries = pot.entries.map((t, id): PoEntry => {
    const n = t.msgid_plural === undefined ? 1 : doc.nplurals
    const fit = (forms: string[]) => Array.from({ length: n }, (_, i) => forms[i] ?? '')
    const base = { ...t, id, fuzzy: false, previous: undefined, translatorComment: undefined, msgstr: fit([]) }
    const o = old.get(key(t))
    if (o) {
      const same = o.msgid_plural === t.msgid_plural
      const changed = !same && hasText(o)
      if (changed) stats.changed++
      else stats.kept++
      return {
        ...base,
        msgstr: fit(o.msgstr),
        translatorComment: o.translatorComment,
        fuzzy: o.fuzzy || changed,
        previous: changed && o.msgid_plural !== undefined ? field('msgid_plural', o.msgid_plural) : o.previous
      }
    }
    let best: PoEntry | undefined
    let score = 0.6
    if (compare)
      for (const r of free) {
        if ((r.msgid_plural === undefined) !== (t.msgid_plural === undefined)) continue
        const s = similarity(r.msgid, t.msgid)
        if (s >= score && (!best || s > score)) [best, score] = [r, s]
      }
    if (!best) return base
    free.delete(best)
    stats.similar++
    return { ...base, msgstr: fit(best.msgstr), translatorComment: best.translatorComment, fuzzy: true, previous: field('msgid', best.msgid) }
  })

  const headers = { ...doc.headers }
  for (const h of ['Project-Id-Version', 'Report-Msgid-Bugs-To', 'POT-Creation-Date']) if (pot.headers[h]) headers[h] = pot.headers[h]
  const obsolete = [...free].map((e) =>
    entryText({
      translator: e.translatorComment?.split('\n') ?? [],
      extracted: [],
      reference: [],
      flags: e.fuzzy ? ['fuzzy'] : [],
      previous: [],
      msgctxt: e.msgctxt,
      msgid: e.msgid,
      msgid_plural: e.msgid_plural,
      msgstr: e.msgstr
    })
      .split('\n')
      .map((l) => (l.startsWith('#') ? l : `#~ ${l}`))
      .join('\n')
  )
  return { doc: { ...doc, headers, entries, merged: { obsolete: [doc.merged?.obsolete, ...obsolete].filter(Boolean).join('\n\n') } }, stats }
}
