// Types shared by the main process and the UI.
import type { DeviceInfo, LogEntry, ServerStatus, UsageSummary } from './api'


export interface PoEntry {
  /** Sequence number in the file, used as an identifier. */
  id: number
  msgctxt?: string
  msgid: string
  msgid_plural?: string
  msgstr: string[]
  fuzzy: boolean
  /** Other flags except fuzzy (e.g. php-format). */
  flags: string[]
  translatorComment?: string
  extractedComment?: string
  reference?: string
  previous?: string
}

export interface PoDocument {
  path: string | null
  fileName: string
  isTemplate: boolean
  headers: Record<string, string>
  nplurals: number
  entries: PoEntry[]
  /** Updated from a template and not saved yet: removed translations to add among the obsolete entries. */
  merged?: { obsolete: string }
}

/** Unsaved work from a run that did not end properly. */
export interface Recovery {
  at: number
  doc: PoDocument
  /** The file on the disk was changed later than this work. */
  changed: boolean
}

/** Result of an update from a template (numbers of strings). */
export interface MergeStats {
  total: number
  kept: number
  added: number
  /** New ones that got a similar older translation. */
  similar: number
  /** The plural changed. */
  changed: number
  removed: number
}

export interface GlossaryTerm {
  source: string
  target: string
  pos?: string
  description?: string
}

export interface GlossaryHit extends GlossaryTerm {
  matched: string
  /** Name of the glossary the term comes from. */
  origin?: string
  /** false = only a hint, the quality check does not watch it (e.g. Microsoft terminology). */
  check?: boolean
}

export interface GlossarySourceInfo {
  id: string
  label: string
  locale: string
  updatedAt: string
  check: boolean
  editable: boolean
  count: number
}

export interface TmMatch {
  source: string
  target: string[]
  context?: string
  origin: string
  score: number
}

export type ExportFormat = 'po' | 'mo' | 'json' | 'php' | 'csv'

export type MtEngine = 'deepl' | 'claude' | 'openai' | 'ollama'

export interface Settings {
  locale: string // GlotPress code, e.g. "cs"
  targetLanguageName: string // language name for the LLM, e.g. "Czech"
  deeplKeySet: boolean
  anthropicKeySet: boolean
  openaiKeySet: boolean
  deeplFormality: 'default' | 'more' | 'less' | 'prefer_more' | 'prefer_less'
  /** Send the custom glossary to DeepL (the DeepL glossary is created and updated automatically). */
  deeplGlossary: boolean
  /** Add the WordPress.org glossary to the DeepL glossary too. */
  deeplGlossaryWporg: boolean
  claudeModel: string
  claudeEffort: 'low' | 'medium' | 'high'
  openaiModel: string
  /** Address of the OpenAI interface or of another service with the same interface. */
  openaiUrl: string
  stylePrompt: string
  batchSize: number
  compileMoOnSave: boolean
  /** Without a key, ANTHROPIC_API_KEY or the `ant auth login` sign-in is used. */
  claudeUseSystemAuth: boolean
  ollamaUrl: string
  ollamaModel: string
  ollamaBatchSize: number
  /** Saving mode: memory matches from this threshold (%) are used without a paid translation. */
  tmThreshold: number
  /** Check for a new version on GitHub automatically (after start and every 6 hours). */
  autoUpdate: boolean
  /** Appearance of the app; applies only to this computer. */
  theme: 'system' | 'light' | 'dark'
  /** Language of the app itself: 'system' or a code from UI_LANGUAGES; applies only to this computer. */
  uiLanguage: string
  /** The language actually used (computed from uiLanguage). */
  uiLang: string
  /** local = everything on this computer; server = translators, glossary and logs on the user's own server. */
  mode: 'local' | 'server'
  /** Public address of the server behind a Cloudflare tunnel, e.g. https://glosa.example.com */
  serverUrl: string
  /** Optional address in the home network (faster, without Cloudflare), e.g. http://192.168.1.10:8788 */
  serverLanUrl: string
  deviceKeySet: boolean
  cfAccessSet: boolean
  /** Only in server mode: the server has the local AI turned on (OLLAMA_URL). */
  serverOllama?: boolean
  /** Only in server mode: Claude runs through Claude Code and the subscription (not the paid API). */
  claudeSubscription?: boolean
}

export interface SecretUpdate {
  deeplKey?: string
  anthropicKey?: string
  openaiKey?: string
  deviceKey?: string
  cfAccessClientId?: string
  cfAccessClientSecret?: string
}

export type SecretName = keyof SecretUpdate

/** State of the connection to the server as the app sees it. */
export interface ServerState {
  mode: 'local' | 'server'
  online: boolean
  via?: 'tunnel' | 'lan'
  lastSync: string | null
  error?: string
  /** Number of events and contributions waiting to be sent (offline queue). */
  pending: number
}

export interface SyncResult {
  glossary: boolean
  tmUpdated: number
  tmRemoved: number
  status: ResourceStatus
}

export interface TmSource {
  id: string // e.g. "wp-core", "plugin:woocommerce", "file:..."
  label: string
  count: number
  updatedAt: string
}

export interface ResourceStatus {
  glossaryCount: number
  glossaryUpdatedAt: string | null
  glossarySources: GlossarySourceInfo[]
  tmSources: TmSource[]
}

export interface TranslateItem {
  id: number
  msgctxt?: string
  msgid: string
  msgid_plural?: string
  comment?: string
  /** Existing translation: the AI proofreads it instead of translating. */
  current?: string[]
}

export interface TranslateResult {
  id: number
  forms: string[]
  /** Why the proofreader proposes the change. */
  note?: string
}

export interface TranslateUsage {
  engine: MtEngine
  inputTokens?: number
  outputTokens?: number
  chars?: number
  /** Estimated price in USD (only for paid services with known pricing). */
  costUsd?: number
}

export interface TranslateResponse {
  /** Proofreading: only strings with a proposed change. Missing on a server that cannot proofread yet. */
  review?: true
  results: TranslateResult[]
  usage: TranslateUsage
}

/** Data for the connection test; empty keys = use the stored ones. */
export interface ServerConnTest {
  serverUrl: string
  serverLanUrl: string
  deviceKey?: string
  cfAccessClientId?: string
  cfAccessClientSecret?: string
}

/** State of the glossary in DeepL for the current language. */
export interface DeeplGlossaryInfo {
  enabled: boolean
  /** How many terms would be uploaded (custom + possibly WordPress.org). */
  entries: number
  state: { id?: string; count: number; at: string; error?: string } | null
}

export interface DeeplUsage {
  count: number
  limit: number
}

export interface QaIssue {
  level: 'error' | 'warning'
  kind?: 'glossary' | 'typography'
  message: string
}

export interface UpdateState {
  status: 'disabled' | 'idle' | 'checking' | 'none' | 'available' | 'downloading' | 'ready' | 'error'
  current: string
  /** Portable version, .deb package or macOS: the update has to be downloaded by hand. */
  portable: boolean
  version?: string
  percent?: number
  message?: string
  /** Release page on GitHub. */
  url?: string
  checkedAt?: string
}

export interface WporgStatus {
  loggedIn: boolean
  user?: string
}

/** With waiting suggestions; unfinished (least left, most complete, most left); most popular. */
export type WporgList = 'waiting' | 'remaining' | 'percent' | 'most' | 'top'

export interface WporgHistoryItem {
  msgctxt?: string
  msgid: string
  msgid_plural?: string
  msgstr: string[]
  /** How it was saved on WordPress.org. */
  status: 'current' | 'waiting' | 'rejected'
  author?: string
}

export interface WporgHistoryEntry {
  id: number
  at: string
  action: 'submit' | 'review'
  path: string
  locale: string
  user?: string
  /** Message from WordPress.org after submitting. */
  message?: string
  /** false = only the number of submitted strings is known, not which ones changed. */
  known: boolean
  total: number
  current: number
  waiting: number
  rejected: number
}

/** One translation variant of the same source across WordPress.org. */
export interface WporgVariant {
  text: string
  count: number
  /** Used by the WordPress core. */
  core: boolean
  examples: { project: string; url: string }[]
}

export interface WporgProjectRow {
  /** E.g. wp-plugins/akismet */
  path: string
  name: string
  /** In the waiting and remaining lists including strings that need review (fuzzy), the web adds them up. */
  waiting: number
  untranslated: number
  percent: number
}

export interface WporgPart {
  /** E.g. wp-plugins/akismet/stable */
  path: string
  name: string
  untranslated: number
  fuzzy: number
  waiting: number
}

export interface WporgSuggestion {
  id: string
  originalId: string
  msgctxt?: string
  msgid: string
  msgid_plural?: string
  msgstr: string[]
  comment?: string
  author?: string
  /** GlotPress reports a warning for the suggestion. */
  warning: boolean
  /** One-time codes of the buttons; missing when the signed-in user has no permission. */
  approve?: string
  reject?: string
}

/** Where WordPress.org accepts a reason for a rejection; missing when the signed-in user cannot give one. */
export interface WporgFeedbackForm {
  url: string
  nonce: string
  locale: string
  reasons: { id: string; name: string; explanation: string }[]
}

export interface WporgFeedback {
  form: WporgFeedbackForm
  reasons: string[]
  comment: string
}

/** An approved translation in which the quality check found something. */
export interface WporgFinding {
  msgctxt?: string
  msgid: string
  msgid_plural?: string
  msgstr: string[]
  issues: QaIssue[]
}

export interface WporgResult {
  sent: number
  message: string
  /** Project page (filtered to waiting ones for suggestions). */
  url: string
}

export interface GlosaApi {
  openFile(): Promise<PoDocument | null>
  openPath(path: string): Promise<PoDocument>
  /** Lets the user pick a template and returns the updated document; null = cancelled. */
  mergeTemplate(doc: PoDocument): Promise<{ name: string; doc: PoDocument; stats: MergeStats } | null>
  saveFile(doc: PoDocument, saveAs: boolean): Promise<{ path: string } | null>
  getSettings(): Promise<Settings>
  saveSettings(s: Partial<Settings>, secrets: SecretUpdate): Promise<Settings>
  resourceStatus(): Promise<ResourceStatus>
  downloadGlossary(): Promise<ResourceStatus>
  downloadPluginGlossary(slug: string): Promise<ResourceStatus>
  downloadTm(kind: 'core' | 'plugin' | 'theme', slug?: string, lang?: string): Promise<ResourceStatus>
  importTmFile(): Promise<ResourceStatus>
  removeTmSource(id: string): Promise<ResourceStatus>
  glossaryFor(text: string, lang?: string, project?: string): Promise<GlossaryHit[]>
  /** Binding terms for all strings of the file at once (for the quality check). */
  glossaryForAll(texts: string[], lang?: string, project?: string): Promise<GlossaryHit[][]>
  importGlossaryFile(): Promise<{ status: ResourceStatus; added: number }>
  removeGlossarySource(id: string): Promise<ResourceStatus>
  ownGlossary(): Promise<GlossaryTerm[]>
  saveOwnGlossary(terms: GlossaryTerm[]): Promise<ResourceStatus>
  exportOwnGlossary(): Promise<string | null>
  wporgStatus(): Promise<WporgStatus>
  wporgLogin(): Promise<WporgStatus>
  wporgLogout(): Promise<WporgStatus>
  wporgOpen(input: string, kind: 'plugin' | 'theme' | 'core', track: 'stable' | 'dev'): Promise<PoDocument>
  wporgSubmit(doc: PoDocument, project?: { path: string; locale: string }, approve?: boolean): Promise<WporgResult>
  wporgCanApprove(project: { path: string; locale: string }): Promise<boolean>
  wporgProjects(list: WporgList, kind: 'plugins' | 'themes', page: number, search: string): Promise<{ rows: WporgProjectRow[]; more: boolean }>
  wporgParts(path: string): Promise<WporgPart[]>
  wporgSuggestions(path: string, page: number): Promise<{ items: WporgSuggestion[]; more: boolean; feedback?: WporgFeedbackForm }>
  wporgReview(path: string, item: WporgSuggestion, status: 'current' | 'rejected', feedback?: WporgFeedback): Promise<{ feedbackError?: string }>
  /** Quality check of the approved translations of a project part; nothing changes on the web. */
  wporgAudit(path: string): Promise<{ checked: number; found: WporgFinding[] }>
  wporgConsistency(text: string): Promise<WporgVariant[]>
  wporgHistory(search: string): Promise<WporgHistoryEntry[]>
  wporgHistoryItems(id: number): Promise<WporgHistoryItem[]>
  tmFor(msgid: string, msgctxt?: string, lang?: string): Promise<TmMatch[]>
  translate(engine: MtEngine, items: TranslateItem[], nplurals: number, pluralForms: string, lang?: string, file?: string, project?: string): Promise<TranslateResponse>
  exportPlan(doc: PoDocument): Promise<{ dir: string; base: string }>
  pickFolder(defaultPath?: string): Promise<string | null>
  exportFiles(doc: PoDocument, formats: ExportFormat[], dir?: string | null): Promise<{ dir: string; files: string[] }>
  deeplUsage(): Promise<DeeplUsage>
  deeplGlossary(upload?: boolean): Promise<DeeplGlossaryInfo>
  ollamaModels(url?: string): Promise<string[]>
  serverState(): Promise<ServerState>
  serverStatus(fresh?: boolean): Promise<ServerStatus>
  serverTest(conn: ServerConnTest): Promise<{ via: 'tunnel' | 'lan'; device: string; version: string; lanError?: string }>
  serverSync(): Promise<SyncResult>
  serverLogs(limit?: number, type?: string): Promise<LogEntry[]>
  serverUsage(month?: string): Promise<UsageSummary>
  /** Statistics: how many strings were reused from the translation memory (recorded only in the My server mode). */
  logMemory(n: number, file: string): Promise<void>
  /** Downloads a server backup to the selected file; null = cancelled. */
  serverBackup(): Promise<string | null>
  /** Replaces the server data with a backup from the selected file; null = cancelled. */
  serverRestore(): Promise<{ glossaries: number; tm: number } | null>
  serverDevices(): Promise<DeviceInfo[]>
  serverRevoke(id: number): Promise<void>
  onServerState(cb: (s: ServerState) => void): () => void
  onOpenRequest(cb: (path: string) => void): () => void
  updateState(): Promise<UpdateState>
  checkUpdates(): Promise<UpdateState>
  installUpdate(): Promise<void>
  onUpdateState(cb: (s: UpdateState) => void): () => void
  getPathForFile(file: File): string
  setDirty(dirty: boolean): void
  recoverySave(doc: PoDocument): Promise<void>
  recoveryLoad(): Promise<Recovery | null>
  recoveryClear(): Promise<void>
}
