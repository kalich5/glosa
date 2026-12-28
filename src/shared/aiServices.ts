import { __ } from '@shared/i18n'
/** AI services with the same interface as OpenAI (chat/completions). A custom address can be entered by hand. */
export const OPENAI_URL = 'https://api.openai.com/v1'

export const AI_SERVICES: { name: string; url: string; site: string }[] = [
  { name: 'OpenAI', url: OPENAI_URL, site: 'platform.openai.com' },
  { name: 'Google Gemini', url: 'https://generativelanguage.googleapis.com/v1beta/openai', site: 'aistudio.google.com' },
  { name: 'Mistral', url: 'https://api.mistral.ai/v1', site: 'console.mistral.ai' },
  { name: 'OpenRouter', url: 'https://openrouter.ai/api/v1', site: 'openrouter.ai' },
  { name: 'Groq', url: 'https://api.groq.com/openai/v1', site: 'console.groq.com' },
  { name: 'DeepSeek', url: 'https://api.deepseek.com/v1', site: 'platform.deepseek.com' },
  { name: 'xAI Grok', url: 'https://api.x.ai/v1', site: 'console.x.ai' }
]

const origin = (url: string) => {
  try {
    return new URL(url).origin
  } catch {
    return ''
  }
}

/** A key belongs to one service; it must not be sent to another address. */
export const sameService = (a: string, b: string) => origin(a) !== '' && origin(a) === origin(b)

/** Service name for the user. */
export function aiName(url: string | undefined): string {
  if (!url) return 'OpenAI'
  return AI_SERVICES.find((s) => sameService(s.url, url))?.name ?? (origin(url).replace(/^https?:\/\//, '') || __('Custom AI'))
}

/** Unencrypted http only on this computer or in the home network (LM Studio etc.), otherwise the key would travel in plain text. */
export function aiUrlOk(url: string): boolean {
  try {
    const u = new URL(url)
    if (u.protocol === 'https:') return true
    return u.protocol === 'http:' && /^(localhost|127(\.\d+){3}|10(\.\d+){3}|192\.168(\.\d+){2}|172\.(1[6-9]|2\d|3[01])(\.\d+){2})$/.test(u.hostname)
  } catch {
    return false
  }
}
