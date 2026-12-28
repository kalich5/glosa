export interface ReplaceOptions {
  find: string
  to: string
  matchCase: boolean
  wholeWords: boolean
}

/** Returns a function that replaces plain text (no regular expressions for the user). */
export function replacer({ find, to, matchCase, wholeWords }: ReplaceOptions): (text: string) => string {
  if (!find) return (t) => t
  const word = '[\\p{L}\\p{N}_]'
  const plain = find.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&')
  const re = new RegExp(wholeWords ? `(?<!${word})${plain}(?!${word})` : plain, matchCase ? 'gu' : 'giu')
  return (t) => t.replace(re, () => to)
}
