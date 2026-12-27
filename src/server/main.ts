import { aiName } from '@shared/aiServices'
import { serve } from '@hono/node-server'
import { setDataDir } from '../core/paths'
import * as res from '../core/resources'
import { createApp, VERSION } from './app'
import { accessEnabled, config } from './config'
import * as db from './db'

function usage(): never {
  console.log(`Glosa server ${VERSION}

Použití:
  node server.js                      spustí server
  node server.js device add "Název"   vytvoří klíč pro nový počítač (zobrazí se jen jednou)
  node server.js device list          vypíše zařízení
  node server.js device revoke <id>   zneplatní klíč zařízení`)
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
    console.log(`Zařízení #${id} „${name}“ vytvořeno.\n\nKlíč zařízení (vložte do aplikace Glosa → Nastavení → Můj server):\n\n  ${token}\n\nKlíč se už znovu nezobrazí.`)
  } else if (sub === 'list') {
    for (const d of db.listDevices())
      console.log(`#${d.id}\t${d.revoked ? 'ZNEPLATNĚNO' : 'aktivní'}\t${d.name}\tvytvořeno ${d.createdAt.slice(0, 10)}\tnaposledy ${d.lastSeen?.slice(0, 16).replace('T', ' ') ?? '—'}`)
  } else if (sub === 'revoke') {
    const id = Number(rest[0])
    if (!id) usage()
    console.log(db.revokeDevice(id) ? `Zařízení #${id} zneplatněno.` : `Zařízení #${id} nenalezeno nebo už je zneplatněné.`)
  } else usage()
  process.exit(0)
} else if (cmd) usage()

res.loadGlossary()
res.loadTm()
db.pruneEvents(config.logDays)
setInterval(() => db.pruneEvents(config.logDays), 86400000).unref()

const app = createApp()

serve({ fetch: (req) => app.fetch(req, { via: 'tunnel' }), port: config.port, hostname: config.host }, (i) =>
  console.log(`Glosa server ${VERSION} poslouchá na ${i.address}:${i.port} (pro Cloudflare tunel)`)
)
if (config.lanPort)
  serve({ fetch: (req) => app.fetch(req, { via: 'lan' }), port: config.lanPort, hostname: config.host }, (i) =>
    console.log(`Přímý přístup z domácí sítě na portu ${i.port} (jen klíč zařízení)`)
  )

if (!accessEnabled())
  console.warn('POZOR: Cloudflare Access není nastaven (CF_ACCESS_TEAM_DOMAIN, CF_ACCESS_AUD). Požadavky chrání jen klíč zařízení.')
if (!db.listDevices().some((d) => !d.revoked))
  console.warn('Zatím není vytvořeno žádné zařízení. Spusťte: docker compose exec glosa node server.js device add "Můj počítač"')
  const claude = config.claudeCodeToken ? 'Claude Code (předplatné)' : config.anthropicKey ? 'Claude API' : ''
  const engines = [claude, config.deeplKey ? 'DeepL' : '', config.openaiKey ? aiName(config.openaiUrl) : '', config.ollamaUrl ? 'lokální AI' : ''].filter(Boolean)
  if (engines.length) console.log(`Překladače: ${engines.join(', ')}`)
  else console.warn('POZOR: Není nastaven žádný překladač (CLAUDE_CODE_OAUTH_TOKEN, DEEPL_API_KEY v .env).')
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => process.exit(0))
