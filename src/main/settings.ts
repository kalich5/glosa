import { app, safeStorage } from 'electron'
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import type { SecretName, SecretUpdate, Settings } from '@shared/types'

import { OPENAI_URL, sameService } from '@shared/aiServices'
import { DEFAULT_STYLE } from '@shared/defaults'
import { upgradeSettings } from '../core/legacySettings'
import { __, matchLanguage } from '@shared/i18n'
export { DEFAULT_STYLE }

type Flags = 'uiLang' | 'deeplKeySet' | 'anthropicKeySet' | 'openaiKeySet' | 'deviceKeySet' | 'cfAccessSet'

const defaults: Omit<Settings, Flags> = {
  locale: 'cs',
  targetLanguageName: 'Czech',
  deeplFormality: 'default',
  deeplGlossary: true,
  deeplGlossaryWporg: false,
  claudeModel: 'claude-opus-5-5',
  claudeEffort: 'low',
  openaiModel: 'gpt-5',
  openaiUrl: OPENAI_URL,
  stylePrompt: DEFAULT_STYLE,
  batchSize: 25,
  compileMoOnSave: true,
  claudeUseSystemAuth: false,
  ollamaUrl: 'http://localhost:11434',
  ollamaModel: '',
  ollamaBatchSize: 10,
  tmThreshold: 100,
  autoUpdate: true,
  theme: 'system',
  uiLanguage: 'system',
  mode: 'local',
  serverUrl: '',
  serverLanUrl: ''
}

type Stored = typeof defaults & { secrets?: Record<string, string> }

export function dataDir(): string {
  const d = app.getPath('userData')
  mkdirSync(d, { recursive: true })
  return d
}

function file(): string {
  return join(dataDir(), 'settings.json')
}

function read(): Stored {
  if (!existsSync(file())) return { ...defaults }
  try {
    // Installations from before the language choice were Czech only and stay Czech.
    return upgradeSettings({ ...defaults, uiLanguage: 'cs', ...JSON.parse(readFileSync(file(), 'utf8')) })
  } catch {
    return { ...defaults }
  }
}

function write(s: Stored): void {
  writeFileSync(file(), JSON.stringify(s, null, 2))
}

/** Without system encryption the key is not stored. On Linux without a keyring, Chromium encrypts only with a publicly known password. */
function encrypt(v: string): string {
  if (!safeStorage.isEncryptionAvailable() || (process.platform === 'linux' && safeStorage.getSelectedStorageBackend() === 'basic_text'))
    throw new Error(__('The key cannot be stored safely: the system has no available keyring. On Linux, install and unlock GNOME Keyring or KWallet and start Glosa again. Nothing was saved.'))
  return 'enc:' + safeStorage.encryptString(v).toString('base64')
}

function decrypt(v: string | undefined): string | undefined {
  if (!v?.startsWith('enc:')) return undefined
  try {
    return safeStorage.decryptString(Buffer.from(v.slice(4), 'base64'))
  } catch {
    // A locked or replaced keyring: the key is missing, but the app has to start.
    return undefined
  }
}

export function getSecret(name: SecretName): string | undefined {
  return decrypt(read().secrets?.[name])
}

/**
 * In the "My server" mode, translator settings and key availability come from the server
 * (the last known state is in the local copy, so it applies offline too).
 */
let serverOverlay: Partial<Settings> | null = null
export function setServerOverlay(o: Partial<Settings> | null): void {
  serverOverlay = o
}

/** Settings stored only on this computer (without data from the server). */
export function getLocalSettings(): Settings {
  const s = read()
  const { secrets, ...rest } = s
  return {
    ...rest,
    uiLang: rest.uiLanguage === 'system' ? matchLanguage(app.getPreferredSystemLanguages()) : rest.uiLanguage,
    deeplKeySet: !!secrets?.deeplKey,
    anthropicKeySet: !!secrets?.anthropicKey,
    openaiKeySet: !!secrets?.openaiKey,
    deviceKeySet: !!secrets?.deviceKey,
    cfAccessSet: !!secrets?.cfAccessClientId && !!secrets?.cfAccessClientSecret
  }
}

export function getSettings(): Settings {
  const s = getLocalSettings()
  if (s.mode !== 'server' || !serverOverlay) return s
  // The system sign-in of Claude on this computer plays no role in server mode.
  return { ...s, ...serverOverlay, claudeUseSystemAuth: false }
}

export function saveSettings(patch: Partial<Settings>, secrets: SecretUpdate): Settings {
  const s = read()
  const { uiLang: _u, deeplKeySet: _a, anthropicKeySet: _b, openaiKeySet: _c, deviceKeySet: _d, cfAccessSet: _e, ...clean } = patch
  s.secrets ??= {}
  // A stored key belongs to the original service, it is never sent to a new address.
  if (clean.openaiUrl !== undefined && !sameService(clean.openaiUrl, s.openaiUrl)) delete s.secrets.openaiKey
  Object.assign(s, clean)
  for (const [k, v] of Object.entries(secrets)) {
    if (v === undefined) continue
    if (v === '') delete s.secrets[k]
    else s.secrets[k] = encrypt(v.trim())
  }
  write(s)
  return getSettings()
}
