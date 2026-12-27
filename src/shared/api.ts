import type { DeeplUsage, MtEngine, Settings } from './types'

/** Nastavení překladačů, která drží server (klíče jsou jen v jeho .env). */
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
    /** subscription = Claude Code s předplatným, api = placené API, null = nenastaveno */
    claudeVia: 'subscription' | 'api' | null
    openai: boolean
    /** Chybí u serveru před verzí 0.3.4. */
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

/** Událost, kterou posílá aplikace (uložení, export…); může přijít i se zpožděním z offline fronty. */
export interface ClientEvent {
  ts: string
  /** memory = řetězce převzaté z paměti překladů (bez placeného překladače). */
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
  /** Řetězce převzaté z paměti překladů. */
  memory: number
}

export interface DeviceInfo {
  id: number
  name: string
  createdAt: string
  lastSeen: string | null
  revoked: boolean
}
