import type { DeeplUsage, MtEngine, Settings } from './types'

/** Translator settings kept by the server (keys are only in its .env). */
export type ServerSettings = Pick<
  Settings,
  'locale' | 'targetLanguageName' | 'stylePrompt' | 'deeplFormality' | 'deeplGlossary' | 'deeplGlossaryWporg' | 'claudeModel' | 'claudeEffort' | 'openaiModel' | 'ollamaModel' | 'tmThreshold'
>

export const SERVER_SETTING_KEYS: (keyof ServerSettings)[] = [
  'locale',
  'targetLanguageName',
  'stylePrompt',
  'deeplFormality',
  'deeplGlossary',
  'deeplGlossaryWporg',
  'claudeModel',
  'claudeEffort',
  'openaiModel',
  'ollamaModel',
  'tmThreshold'
]

export interface ServerStatus {
  version: string
  device: { id: number; name: string }
  via: 'tunnel' | 'lan'
  engines: {
    deepl: boolean
    claude: boolean
    /** subscription = Claude Code with a subscription, api = paid API, null = not set up */
    claudeVia: 'subscription' | 'api' | null
    openai: boolean
    /** Missing on a server older than version 0.3.4. */
    openaiUrl?: string
    ollama: { enabled: boolean; ok: boolean; model: string; models: string[]; error?: string }
  }
  deepl: DeeplUsage | null
  monthUsd: number
  settings: ServerSettings
}

export type EventType = 'translate' | 'save' | 'export' | 'tm' | 'glossary' | 'settings' | 'auth' | 'error' | 'wporg' | 'memory'

export interface LogEntry {
  id: number
  ts: string
  device: string | null
  type: EventType
  engine?: MtEngine | null
  model?: string | null
  items?: number | null
  chars?: number | null
  inTokens?: number | null
  outTokens?: number | null
  costUsd?: number | null
  ms?: number | null
  file?: string | null
  ok: boolean
  message?: string | null
}

/** Event sent by the app (save, export…); it may arrive late from the offline queue. */
export interface ClientEvent {
  ts: string
  /** memory = strings reused from the translation memory (without a paid translator). */
  type: 'save' | 'export' | 'wporg' | 'memory'
  file?: string
  items?: number
  message?: string
}

export interface UsageRow {
  engine: MtEngine
  requests: number
  items: number
  chars: number
  inTokens: number
  outTokens: number
  costUsd: number
}

export interface UsageSummary {
  month: string
  rows: UsageRow[]
  /** Strings reused from the translation memory. */
  memory: number
}

export interface DeviceInfo {
  id: number
  name: string
  createdAt: string
  lastSeen: string | null
  revoked: boolean
}
