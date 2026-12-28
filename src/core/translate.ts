import type { DeeplGlossaryInfo, MtEngine, TranslateItem, TranslateResponse, TranslateResult, Settings } from '@shared/types'
import { aiName } from '@shared/aiServices'
import { claudeCost } from '@shared/pricing'
import { findLocale } from '@shared/locales'
import * as res from './resources'
import { DeeplError, deeplTranslate } from './mt/deepl'
import { deeplGlossaryState, ensureDeeplGlossary, forgetDeeplGlossary } from './mt/deeplGlossary'
import { deeplEntries } from './glossary'
import { ollamaTranslate } from './mt/ollama'
import { claudeTranslate } from './mt/claude'
import { claudeCodeTranslate } from './mt/claudecode'
import { openaiTranslate } from './mt/openai'
import type { EnrichedItem, LlmContext } from './mt/prompt'
import { __ } from '@shared/i18n'

/** Everything a translation needs: settings and keys. The desktop app takes them from its settings, the server from .env and the database. */
export type EngineConfig = Pick<
  Settings,
  | 'locale'
  | 'targetLanguageName'
  | 'stylePrompt'
  | 'deeplFormality'
  | 'deeplGlossary'
  | 'deeplGlossaryWporg'
  | 'claudeModel'
  | 'claudeEffort'
  | 'claudeUseSystemAuth'
  | 'openaiModel'
  | 'openaiUrl'
  | 'ollamaUrl'
  | 'ollamaModel'
> & {
  deeplKey?: string
  anthropicKey?: string
  openaiKey?: string
  /** Token from `claude setup-token`: Claude runs through Claude Code and the subscription instead of the paid API. */
  claudeCodeToken?: string
  claudeBin?: string
}

/** Uploads the custom glossary (and optionally WordPress.org) to DeepL if it has changed since last time. */
export function syncDeeplGlossary(c: EngineConfig, gpLocale: string, deeplTarget: string, force = false) {
  if (!c.deeplKey) throw new Error(__('The DeepL API key is missing.'))
  return ensureDeeplGlossary(c.deeplKey, deeplTarget, deeplEntries(gpLocale, c.deeplGlossaryWporg), force)
}

/** State of the glossary in DeepL; upload=true uploads it right away. */
export async function deeplGlossaryInfo(c: EngineConfig, upload: boolean): Promise<DeeplGlossaryInfo> {
  const loc = findLocale(c.locale)
  const target = loc?.deepl ?? c.locale.toUpperCase()
  const gp = loc?.gp ?? c.locale
  const entries = deeplEntries(gp, c.deeplGlossaryWporg).length
  if (upload) {
    if (!c.deeplKey) throw new Error(__('The DeepL API key is missing.'))
    await syncDeeplGlossary(c, gp, target, true)
  }
  return { enabled: c.deeplGlossary, entries, state: deeplGlossaryState(target) }
}

/** The model a translator will use (for logs and pricing). */
export function modelOf(engine: MtEngine, c: EngineConfig): string {
  return engine === 'claude' ? c.claudeModel : engine === 'openai' ? c.openaiModel : engine === 'ollama' ? c.ollamaModel : 'deepl'
}

export async function translate(
  c: EngineConfig,
  engine: MtEngine,
  items: TranslateItem[],
  nplurals: number,
  pluralForms: string,
  lang?: string,
  /** Text domain of the file: turns on the project glossary of the plugin. */
  project?: string
): Promise<TranslateResponse> {
  // The translation language is taken from the file header, otherwise from the settings.
  const loc = findLocale(lang) ?? findLocale(c.locale)
  const review = items.some((i) => i.current)
  if (review && engine === 'deepl') throw new Error(__('DeepL cannot proofread, choose an AI.'))
  let raw: TranslateResult[]
  let usage: TranslateResponse['usage'] = { engine }
  if (engine === 'deepl') {
    if (!c.deeplKey) throw new Error(__('The DeepL API key is missing.'))
    const target = loc?.deepl ?? c.locale.toUpperCase()
    const opts = { key: c.deeplKey, target, formality: c.deeplFormality }
    let glossaryId: string | undefined
    if (c.deeplGlossary) {
      // The DeepL glossary is updated only when the terms change; a glossary error does not stop the translation.
      glossaryId = (await syncDeeplGlossary(c, loc?.gp ?? c.locale, target).catch(() => undefined))?.id
    }
    let r: Awaited<ReturnType<typeof deeplTranslate>>
    try {
      r = await deeplTranslate(items, nplurals, { ...opts, glossaryId })
    } catch (e) {
      // Someone deleted the glossary in the DeepL account meanwhile → create it again, or translate without it.
      if (!glossaryId || !(e instanceof DeeplError) || (e.status !== 404 && e.status !== 400)) throw e
      forgetDeeplGlossary(target)
      glossaryId = (await syncDeeplGlossary(c, loc?.gp ?? c.locale, target).catch(() => undefined))?.id
      r = await deeplTranslate(items, nplurals, { ...opts, glossaryId })
    }
    raw = r.results
    usage.chars = r.chars
  } else {
    const enriched: EnrichedItem[] = items.map((it) => ({
      ...it,
      glossary: res.glossaryFor(it.msgid + (it.msgid_plural ? ' ' + it.msgid_plural : ''), loc?.gp ?? c.locale, project),
      tm: res.tmFor(it.msgid, it.msgctxt, 3, loc?.gp ?? c.locale).filter((m) => m.score >= 70 && m.score < 100)
    }))
    const ctx: LlmContext = {
      languageName: loc && loc.gp !== findLocale(c.locale)?.gp ? loc.ai : c.targetLanguageName,
      locale: loc?.wp ?? c.locale,
      stylePrompt: c.stylePrompt,
      pluralForms: pluralForms || 'nplurals=3; plural=(n==1) ? 0 : (n>=2 && n<=4) ? 1 : 2;',
      nplurals,
      review
    }
    let r: { results: TranslateResult[]; inputTokens: number; outputTokens: number }
    if (engine === 'claude' && c.claudeCodeToken) {
      r = await claudeCodeTranslate(enriched, ctx, { token: c.claudeCodeToken, model: c.claudeModel, effort: c.claudeEffort, bin: c.claudeBin })
      usage.costUsd = 0 // covered by the subscription
    } else if (engine === 'claude') {
      if (!c.anthropicKey && !c.claudeUseSystemAuth) throw new Error(__('The Claude API key is missing.'))
      r = await claudeTranslate(enriched, ctx, { key: c.anthropicKey, model: c.claudeModel, effort: c.claudeEffort })
      usage.costUsd = claudeCost(c.claudeModel, r.inputTokens, r.outputTokens)
    } else if (engine === 'openai') {
      if (!c.openaiKey) throw new Error(__('The API key for %s is missing.', aiName(c.openaiUrl)))
      r = await openaiTranslate(enriched, ctx, { key: c.openaiKey, model: c.openaiModel, url: c.openaiUrl })
    } else {
      if (!c.ollamaModel) throw new Error(__('No model is selected for the local AI (Ollama).'))
      r = await ollamaTranslate(enriched, ctx, { url: c.ollamaUrl, model: c.ollamaModel })
      usage.costUsd = 0
    }
    raw = r.results
    usage = { ...usage, inputTokens: r.inputTokens, outputTokens: r.outputTokens }
  }
  if (review) {
    // A proposal with a wrong number of forms or without a change is of no use.
    const current = new Map(items.map((i) => [i.id, i.current ?? []]))
    const results = raw.filter((r) => {
      const old = current.get(r.id)
      return old && r.forms?.length === old.length && r.forms.every(Boolean) && r.forms.some((f, i) => f !== old[i])
    })
    return { results, usage, review }
  }
  // Safeguard: pad/trim the forms to the right number and drop unknown ids.
  const byId = new Map(items.map((i) => [i.id, i]))
  const results = raw
    .filter((r) => byId.has(r.id))
    .map((r) => {
      const n = byId.get(r.id)!.msgid_plural ? nplurals : 1
      const forms = r.forms.slice(0, n)
      while (forms.length < n) forms.push(forms[forms.length - 1] ?? '')
      return { id: r.id, forms }
    })
  return { results, usage }
}
