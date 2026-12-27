import { OPENAI_URL } from '@shared/aiServices'

/** Konfigurace serveru z proměnných prostředí (.env v docker-compose). */
const env = (k: string, d = '') => (process.env[k] ?? d).trim()

export const config = {
  dataDir: env('GLOSA_DATA_DIR', '/data'),
  host: env('GLOSA_HOST', '0.0.0.0'),
  /** Port pro Cloudflare tunel (uvnitř Docker sítě, nezveřejňuje se). */
  port: Number(env('GLOSA_PORT', '8787')),
  /** Volitelný port pro přímý přístup z domácí sítě (jen klíč zařízení, bez Cloudflare). */
  lanPort: Number(env('GLOSA_LAN_PORT', '0')) || 0,
  /** Tým Cloudflare Zero Trust, např. "mujtym.cloudflareaccess.com". */
  cfTeam: env('CF_ACCESS_TEAM_DOMAIN').replace(/^https?:\/\//, '').replace(/\/+$/, ''),
  /** Application Audience (AUD) tag aplikace v Cloudflare Access. */
  cfAud: env('CF_ACCESS_AUD'),
  /** Jen pro testy: jiná adresa veřejných klíčů Access. */
  cfCertsUrl: env('CF_ACCESS_CERTS_URL'),
  deeplKey: env('DEEPL_API_KEY') || undefined,
  anthropicKey: env('ANTHROPIC_API_KEY') || undefined,
  /** Token z `claude setup-token` (předplatné Claude Pro/Max) – má přednost před ANTHROPIC_API_KEY. */
  claudeCodeToken: env('CLAUDE_CODE_OAUTH_TOKEN') || undefined,
  claudeBin: env('CLAUDE_BIN', 'claude'),
  openaiKey: env('OPENAI_API_KEY') || undefined,
  /** Jiná služba se stejným rozhraním jako OpenAI (Gemini, Mistral, OpenRouter…). */
  openaiUrl: env('OPENAI_BASE_URL') || OPENAI_URL,
  /** Lokální AI je vypnutá; zapne se jen adresou jiného počítače s Ollamou (např. s grafickou kartou). */
  ollamaUrl: env('OLLAMA_URL').replace(/\/+$/, ''),
  logDays: Number(env('GLOSA_LOG_DAYS', '365')) || 365
}

export const accessEnabled = () => !!(config.cfTeam && config.cfAud)
