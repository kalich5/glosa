import { aiName } from '@shared/aiServices'
import { serve } from '@hono/node-server'
import { setDataDir } from '../core/paths'
import * as res from '../core/resources'
import { createApp, VERSION } from './app'
import { accessEnabled, config } from './config'
import * as db from './db'

function usage(): never {
  console.log(`Glosa server ${VERSION}

Usage:
  node server.js                      starts the server
  node server.js device add "Name"    creates a key for a new computer (shown only once)
  node server.js device list          lists the devices
  node server.js device revoke <id>   revokes a device key`)
  process.exit(1)
}

setDataDir(config.dataDir)
db.openDb(config.dataDir)

const [cmd, sub, ...rest] = process.argv.slice(2)

if (cmd === 'device') {
  if (sub === 'add') {
    const name = rest.join(' ').trim()
    if (!name) usage()
    const { id, token } = db.addDevice(name)
    console.log(`Device #${id} “${name}” created.\n\nDevice key (enter it in the Glosa app → Settings → My server):\n\n  ${token}\n\nThe key will not be shown again.`)
  } else if (sub === 'list') {
    for (const d of db.listDevices())
      console.log(`#${d.id}\t${d.revoked ? 'REVOKED' : 'active'}\t${d.name}\tcreated ${d.createdAt.slice(0, 10)}\tlast seen ${d.lastSeen?.slice(0, 16).replace('T', ' ') ?? '—'}`)
  } else if (sub === 'revoke') {
    const id = Number(rest[0])
    if (!id) usage()
    console.log(db.revokeDevice(id) ? `Device #${id} revoked.` : `Device #${id} was not found or is already revoked.`)
  } else usage()
  process.exit(0)
} else if (cmd) usage()

res.loadGlossary()
res.loadTm()
db.pruneEvents(config.logDays)
setInterval(() => db.pruneEvents(config.logDays), 86400000).unref()

const app = createApp()

serve({ fetch: (req) => app.fetch(req, { via: 'tunnel' }), port: config.port, hostname: config.host }, (i) =>
  console.log(`Glosa server ${VERSION} is listening on ${i.address}:${i.port} (for the Cloudflare tunnel)`)
)
if (config.lanPort)
  serve({ fetch: (req) => app.fetch(req, { via: 'lan' }), port: config.lanPort, hostname: config.host }, (i) =>
    console.log(`Direct access from the home network on port ${i.port} (device key only)`)
  )

if (!accessEnabled())
  console.warn('WARNING: Cloudflare Access is not set up (CF_ACCESS_TEAM_DOMAIN, CF_ACCESS_AUD). Requests are protected only by the device key.')
if (!db.listDevices().some((d) => !d.revoked))
  console.warn('No device has been created yet. Run: docker compose exec glosa node server.js device add "My computer"')
  const claude = config.claudeCodeToken ? 'Claude Code (subscription)' : config.anthropicKey ? 'Claude API' : ''
  const engines = [claude, config.deeplKey ? 'DeepL' : '', config.openaiKey ? aiName(config.openaiUrl) : '', config.ollamaUrl ? 'local AI' : ''].filter(Boolean)
  if (engines.length) console.log(`Translators: ${engines.join(', ')}`)
  else console.warn('WARNING: No translator is set up (CLAUDE_CODE_OAUTH_TOKEN, DEEPL_API_KEY in .env).')
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => process.exit(0))
