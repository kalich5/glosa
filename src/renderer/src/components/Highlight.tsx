import type { GlossaryHit } from '@shared/types'
import { TOKEN_RE } from '@shared/qa'

/** Highlights glossary terms and placeholders in the text. */
export function Highlight({ text, glossary }: { text: string; glossary: GlossaryHit[] }) {
  type Mark = { s: number; e: number; kind: 'term' | 'ph'; title?: string }
  const marks: Mark[] = []
  for (const m of text.matchAll(TOKEN_RE)) marks.push({ s: m.index!, e: m.index! + m[0].length, kind: 'ph' })
  const lower = text.toLowerCase()
  for (const g of glossary) {
    const needle = g.matched.toLowerCase()
    let from = 0
    let idx: number
    while ((idx = lower.indexOf(needle, from)) >= 0) {
      marks.push({ s: idx, e: idx + needle.length, kind: 'term', title: `${g.source} → ${g.target}` })
      from = idx + needle.length
    }
  }
  marks.sort((a, b) => a.s - b.s || b.e - a.e)
  const out: React.ReactNode[] = []
  let pos = 0
  for (const m of marks) {
    if (m.s < pos) continue
    if (m.s > pos) out.push(text.slice(pos, m.s))
    out.push(
      <mark key={m.s} className={m.kind} title={m.title}>
        {text.slice(m.s, m.e)}
      </mark>
    )
    pos = m.e
  }
  out.push(text.slice(pos))
  return <>{out}</>
}
