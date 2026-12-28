// Typy sdílené mezi hlavním procesem a UI.
import type { DeviceInfo, LogEntry, ServerStatus, UsageSummary } from './api'


export interface PoEntry {
  /** Pořadové číslo v souboru, slouží jako identifikátor. */
  id: number
  msgctxt?: string
  msgid: string
  msgid_plural?: string
  msgstr: string[]
  fuzzy: boolean
  /** Ostatní příznaky kromě fuzzy (např. php-format). */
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
}

export interface GlossaryTerm {
  source: string
  target: string
  pos?: string
  description?: string
}

export interface GlossaryHit extends GlossaryTerm {
  matched: string
  /** Název glosáře, odkud termín je. */
  origin?: string
  /** false = jen nápověda, kontrola kvality ho nehlídá (např. terminologie Microsoftu). */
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
  locale: string // kód GlotPress, např. "cs"
  targetLanguageName: string // název jazyka pro LLM, např. "čeština"
  deeplKeySet: boolean
  anthropicKeySet: boolean
  openaiKeySet: boolean
  deeplFormality: 'default' | 'more' | 'less' | 'prefer_more' | 'prefer_less'
  /** Posílat vlastní glosář do DeepL (glosář DeepL se vytvoří a aktualizuje automaticky). */
  deeplGlossary: boolean
  /** Přidat do glosáře DeepL i glosář WordPress.org. */
  deeplGlossaryWporg: boolean
  claudeModel: string
  claudeEffort: 'low' | 'medium' | 'high'
  openaiModel: string
  /** Adresa rozhraní OpenAI nebo jiné služby se stejným rozhraním. */
  openaiUrl: string
  stylePrompt: string
  batchSize: number
  compileMoOnSave: boolean
  /** Když není zadán klíč, použije se ANTHROPIC_API_KEY nebo přihlášení `ant auth login`. */
  claudeUseSystemAuth: boolean
  ollamaUrl: string
  ollamaModel: string
  ollamaBatchSize: number
  /** Úsporný režim: shody z paměti od této hranice (%) se použijí bez placeného překladu. */
  tmThreshold: number
  /** Sama kontrolovat novou verzi na GitHubu (po startu a každých 6 hodin). */
  autoUpdate: boolean
  /** Vzhled aplikace; platí jen na tomto počítači. */
  theme: 'system' | 'light' | 'dark'
  /** Language of the app itself: 'system' or a code from UI_LANGUAGES; applies only to this computer. */
  uiLanguage: string
  /** The language actually used (computed from uiLanguage). */
  uiLang: string
  /** local = vše na tomto počítači; server = překladače, glosář a logy na vlastním serveru. */
  mode: 'local' | 'server'
  /** Veřejná adresa serveru za Cloudflare tunelem, např. https://glosa.example.cz */
  serverUrl: string
  /** Volitelná adresa v domácí síti (rychlejší, bez Cloudflare), např. http://192.168.1.10:8788 */
  serverLanUrl: string
  deviceKeySet: boolean
  cfAccessSet: boolean
  /** Jen v režimu serveru: server má zapnutou lokální AI (OLLAMA_URL). */
  serverOllama?: boolean
  /** Jen v režimu serveru: Claude jde přes Claude Code a předplatné (ne přes placené API). */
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

/** Stav spojení se serverem, jak ho vidí aplikace. */
export interface ServerState {
  mode: 'local' | 'server'
  online: boolean
  via?: 'tunnel' | 'lan'
  lastSync: string | null
  error?: string
  /** Počet událostí a příspěvků čekajících na odeslání (offline fronta). */
  pending: number
}

export interface SyncResult {
  glossary: boolean
  tmUpdated: number
  tmRemoved: number
  status: ResourceStatus
}

export interface TmSource {
  id: string // např. "wp-core", "plugin:woocommerce", "file:..."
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
}

export interface TranslateResult {
  id: number
  forms: string[]
}

export interface TranslateUsage {
  engine: MtEngine
  inputTokens?: number
  outputTokens?: number
  chars?: number
  /** Odhad ceny v USD (jen u placených služeb se známým ceníkem). */
  costUsd?: number
}

export interface TranslateResponse {
  results: TranslateResult[]
  usage: TranslateUsage
}

/** Údaje pro test spojení; prázdné klíče = použít uložené. */
export interface ServerConnTest {
  serverUrl: string
  serverLanUrl: string
  deviceKey?: string
  cfAccessClientId?: string
  cfAccessClientSecret?: string
}

/** Stav glosáře v DeepL pro aktuální jazyk. */
export interface DeeplGlossaryInfo {
  enabled: boolean
  /** Kolik termínů by se nahrálo (vlastní + případně WordPress.org). */
  entries: number
  state: { id?: string; count: number; at: string; error?: string } | null
}

export interface DeeplUsage {
  count: number
  limit: number
}

export interface QaIssue {
  level: 'error' | 'warning'
  message: string
}

export interface UpdateState {
  status: 'disabled' | 'idle' | 'checking' | 'none' | 'available' | 'downloading' | 'ready' | 'error'
  current: string
  /** Přenosná verze, balíček .deb nebo macOS: aktualizaci si stáhnete ručně. */
  portable: boolean
  version?: string
  percent?: number
  message?: string
  /** Stránka vydání na GitHubu. */
  url?: string
  checkedAt?: string
}

export interface WporgStatus {
  loggedIn: boolean
  user?: string
}

/** S čekajícími návrhy; nedokončené (nejméně zbývá, nejvíc hotové, nejvíc zbývá); nejpoužívanější. */
export type WporgList = 'waiting' | 'remaining' | 'percent' | 'most' | 'top'

export interface WporgHistoryItem {
  msgctxt?: string
  msgid: string
  msgid_plural?: string
  msgstr: string[]
  /** Jak se to na WordPress.org uložilo. */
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
  /** Hláška WordPress.org po odeslání. */
  message?: string
  /** false = víme jen počet odeslaných, ne které se změnily. */
  known: boolean
  total: number
  current: number
  waiting: number
  rejected: number
}

/** Jedna varianta překladu stejného originálu napříč WordPress.org. */
export interface WporgVariant {
  text: string
  count: number
  /** Používá ji jádro WordPressu. */
  core: boolean
  examples: { project: string; url: string }[]
}

export interface WporgProjectRow {
  /** Např. wp-plugins/akismet */
  path: string
  name: string
  /** V seznamech waiting a remaining včetně řetězců ke kontrole (fuzzy), web je sčítá. */
  waiting: number
  untranslated: number
  percent: number
}

export interface WporgPart {
  /** Např. wp-plugins/akismet/stable */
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
  /** GlotPress u návrhu hlásí varování. */
  warning: boolean
  /** Jednorázové kódy tlačítek; chybí, když přihlášený nemá právo. */
  approve?: string
  reject?: string
}

export interface WporgResult {
  sent: number
  message: string
  /** Stránka projektu (u návrhů filtrovaná na čekající). */
  url: string
}

export interface GlosaApi {
  openFile(): Promise<PoDocument | null>
  openPath(path: string): Promise<PoDocument>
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
  /** Závazné termíny pro všechny řetězce souboru najednou (pro kontrolu kvality). */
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
  wporgSuggestions(path: string, page: number): Promise<{ items: WporgSuggestion[]; more: boolean }>
  wporgReview(path: string, item: WporgSuggestion, status: 'current' | 'rejected'): Promise<void>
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
  /** Statistika: kolik řetězců se převzalo z paměti překladů (zapíše se jen v režimu Můj server). */
  logMemory(n: number, file: string): Promise<void>
  /** Stáhne zálohu serveru do zvoleného souboru; null = zrušeno. */
  serverBackup(): Promise<string | null>
  /** Nahradí data serveru zálohou ze zvoleného souboru; null = zrušeno. */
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
}
