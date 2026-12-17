// Ochrana zástupných symbolů a HTML při strojovém překladu.

import { TOKEN_RE } from '@shared/qa'

const escXml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const unescXml = (s: string) =>
  s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&')

/** Převede text na XML, kde jsou zástupné symboly nahrazeny prázdnými značkami <x i="n"/>. */
export function protect(s: string): { xml: string; tokens: string[] } {
  const tokens: string[] = []
  let xml = ''
  let last = 0
  for (const m of s.matchAll(TOKEN_RE)) {
    xml += escXml(s.slice(last, m.index))
    xml += `<x i="${tokens.length}"/>`
    tokens.push(m[0])
    last = m.index! + m[0].length
  }
  xml += escXml(s.slice(last))
  return { xml, tokens }
}

export function restore(xml: string, tokens: string[]): string {
  const parts = xml.split(/<x\s+i="(\d+)"\s*\/>/)
  let out = ''
  for (let i = 0; i < parts.length; i++) {
    out += i % 2 === 0 ? unescXml(parts[i]) : (tokens[Number(parts[i])] ?? '')
  }
  return out
}
