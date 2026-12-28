import { createHash } from 'node:crypto'
import { DEFAULT_STYLE } from '@shared/defaults'

// SHA-256 of the Czech default style that versions up to 0.4.1 stored together with the other settings.
const OLD_STYLE = '8b3cf53505472d1d8335e9a97f7dcb9155c61508efab0085483189c2a6aaa5e1'

/** Values that were only the old Czech defaults are replaced by the current ones; the user's own text stays. */
export function upgradeSettings<T extends { stylePrompt?: unknown; targetLanguageName?: unknown }>(s: T): T {
  const out = { ...s }
  if (typeof s.stylePrompt === 'string' && createHash('sha256').update(s.stylePrompt).digest('hex') === OLD_STYLE) out.stylePrompt = DEFAULT_STYLE
  if (s.targetLanguageName === 'čeština') out.targetLanguageName = 'Czech'
  return out
}
