import { OPENAI_URL } from '@shared/aiServices'

/** Server configuration from environment variables (.env in docker-compose). */
const env = (k: string, d = '') => (process.env[k] ?? d).trim()

export const config = {
  dataDir: env('GLOSA_DATA_DIR', '/data'),
  host: env('GLOSA_HOST', '0.0.0.0'),
  /** Port for the Cloudflare tunnel (inside the Docker network, not published). */
  port: Number(env('GLOSA_PORT', '8787')),
  /** Optional port for direct access from the home network (device key only, without Cloudflare). */
  lanPort: Number(env('GLOSA_LAN_PORT', '0')) || 0,
  /** Cloudflare Zero Trust team, e.g. "myteam.cloudflareaccess.com". */
  cfTeam: env('CF_ACCESS_TEAM_DOMAIN').replace(/^https?:\/\//, '').replace(/\/+$/, ''),
  /** Application Audience (AUD) tag aplikace v Cloudflare Access. */
  cfAud: env('CF_ACCESS_AUD'),
  /** Only for tests: another address of the Access public keys. */
  cfCertsUrl: env('CF_ACCESS_CERTS_URL'),
  deeplKey: env('DEEPL_API_KEY') || undefined,
  anthropicKey: env('ANTHROPIC_API_KEY') || undefined,
  /** Token from `claude setup-token` (Claude Pro/Max subscription) – takes precedence over ANTHROPIC_API_KEY. */
  claudeCodeToken: env('CLAUDE_CODE_OAUTH_TOKEN') || undefined,
  claudeBin: env('CLAUDE_BIN', 'claude'),
  openaiKey: env('OPENAI_API_KEY') || undefined,
  /** Another service with the same interface as OpenAI (Gemini, Mistral, OpenRouter…). */
  openaiUrl: env('OPENAI_BASE_URL') || OPENAI_URL,
  /** The local AI is off; it is turned on only by the address of another computer with Ollama (e.g. with a graphics card). */
  ollamaUrl: env('OLLAMA_URL').replace(/\/+$/, ''),
  logDays: Number(env('GLOSA_LOG_DAYS', '365')) || 365
}

export const accessEnabled = () => !!(config.cfTeam && config.cfAud)
