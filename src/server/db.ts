import { DatabaseSync } from 'node:sqlite'
import { createHash, randomBytes } from 'node:crypto'
import { join } from 'node:path'
import type { ClientEvent, DeviceInfo, EventType, LogEntry, UsageSummary } from '@shared/api'
import type { MtEngine } from '@shared/types'

let db: DatabaseSync

export function openDb(dir: string): void {
  db = new DatabaseSync(join(dir, 'glosa.db'))
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS devices (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      token_hash TEXT NOT NULL UNIQUE,
      created_at TEXT NOT NULL,
      last_seen TEXT,
      revoked_at TEXT
    );
    CREATE TABLE IF NOT EXISTS events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ts TEXT NOT NULL,
      device_id INTEGER,
      type TEXT NOT NULL,
      engine TEXT, model TEXT,
      items INTEGER, chars INTEGER, in_tokens INTEGER, out_tokens INTEGER,
      cost_usd REAL, ms INTEGER,
      file TEXT, ok INTEGER NOT NULL DEFAULT 1, message TEXT
    );
    CREATE INDEX IF NOT EXISTS events_ts ON events(ts);
    CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  `)
}

const now = () => new Date().toISOString()
export const hashToken = (t: string) => createHash('sha256').update(t).digest('hex')

// ---------- Devices ----------

export function addDevice(name: string): { id: number; token: string } {
  const token = 'glosa_' + randomBytes(32).toString('base64url')
  const r = db.prepare('INSERT INTO devices (name, token_hash, created_at) VALUES (?, ?, ?)').run(name, hashToken(token), now())
  return { id: Number(r.lastInsertRowid), token }
}

export function deviceByToken(token: string): { id: number; name: string } | null {
  const row = db.prepare('SELECT id, name FROM devices WHERE token_hash = ? AND revoked_at IS NULL').get(hashToken(token)) as
    | { id: number; name: string }
    | undefined
  if (!row) return null
  db.prepare('UPDATE devices SET last_seen = ? WHERE id = ?').run(now(), row.id)
  return { id: Number(row.id), name: String(row.name) }
}

export function listDevices(): DeviceInfo[] {
  return (db.prepare('SELECT * FROM devices ORDER BY id').all() as Record<string, unknown>[]).map((r) => ({
    id: Number(r.id),
    name: String(r.name),
    createdAt: String(r.created_at),
    lastSeen: (r.last_seen as string) ?? null,
    revoked: !!r.revoked_at
  }))
}

export function revokeDevice(id: number): boolean {
  return Number(db.prepare('UPDATE devices SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL').run(now(), id).changes) > 0
}

// ---------- Settings ----------

export function getSettingValues(): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const r of db.prepare('SELECT key, value FROM settings').all() as { key: string; value: string }[]) {
    try {
      out[r.key] = JSON.parse(r.value)
    } catch {
      /* ignorujeme */
    }
  }
  return out
}

export function setSettingValues(v: Record<string, unknown>): void {
  const st = db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
  for (const [k, val] of Object.entries(v)) st.run(k, JSON.stringify(val))
}

// ---------- Logs ----------

export interface EventInput {
  ts?: string
  deviceId?: number | null
  type: EventType
  engine?: MtEngine
  model?: string
  items?: number
  chars?: number
  inTokens?: number
  outTokens?: number
  costUsd?: number
  ms?: number
  file?: string
  ok?: boolean
  message?: string
}

export function logEvent(e: EventInput): void {
  db.prepare(
    `INSERT INTO events (ts, device_id, type, engine, model, items, chars, in_tokens, out_tokens, cost_usd, ms, file, ok, message)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    e.ts ?? now(),
    e.deviceId ?? null,
    e.type,
    e.engine ?? null,
    e.model ?? null,
    e.items ?? null,
    e.chars ?? null,
    e.inTokens ?? null,
    e.outTokens ?? null,
    e.costUsd ?? null,
    e.ms ?? null,
    e.file?.slice(0, 300) ?? null,
    e.ok === false ? 0 : 1,
    e.message?.slice(0, 2000) ?? null
  )
}

export function logClientEvent(deviceId: number, e: ClientEvent): void {
  if (e.type !== 'save' && e.type !== 'export' && e.type !== 'wporg' && e.type !== 'memory') return
  const ts = typeof e.ts === 'string' && !Number.isNaN(Date.parse(e.ts)) ? new Date(e.ts).toISOString() : now()
  logEvent({ ts, deviceId, type: e.type, file: e.file, items: typeof e.items === 'number' ? e.items : undefined, message: e.message })
}

export function listEvents(limit: number, type?: string): LogEntry[] {
  const lim = Math.max(1, Math.min(1000, limit || 100))
  const sql = `SELECT e.*, d.name AS device FROM events e LEFT JOIN devices d ON d.id = e.device_id ${type ? 'WHERE e.type = ?' : ''} ORDER BY e.id DESC LIMIT ${lim}`
  const rows = (type ? db.prepare(sql).all(type) : db.prepare(sql).all()) as Record<string, unknown>[]
  return rows.map((r) => ({
    id: Number(r.id),
    ts: String(r.ts),
    device: (r.device as string) ?? null,
    type: r.type as EventType,
    engine: (r.engine as MtEngine) ?? null,
    model: (r.model as string) ?? null,
    items: r.items as number | null,
    chars: r.chars as number | null,
    inTokens: r.in_tokens as number | null,
    outTokens: r.out_tokens as number | null,
    costUsd: r.cost_usd as number | null,
    ms: r.ms as number | null,
    file: (r.file as string) ?? null,
    ok: !!r.ok,
    message: (r.message as string) ?? null
  }))
}

export function usage(month = now().slice(0, 7)): UsageSummary {
  const rows = db
    .prepare(
      `SELECT engine, COUNT(*) AS requests, SUM(COALESCE(items,0)) AS items, SUM(COALESCE(chars,0)) AS chars,
              SUM(COALESCE(in_tokens,0)) AS inTokens, SUM(COALESCE(out_tokens,0)) AS outTokens, SUM(COALESCE(cost_usd,0)) AS costUsd
       FROM events WHERE type = 'translate' AND ok = 1 AND substr(ts, 1, 7) = ? GROUP BY engine ORDER BY engine`
    )
    .all(month) as Record<string, unknown>[]
  const mem = db.prepare(`SELECT SUM(COALESCE(items,0)) AS n FROM events WHERE type = 'memory' AND substr(ts, 1, 7) = ?`).get(month) as { n: number | null }
  return {
    month,
    memory: Number(mem.n ?? 0),
    rows: rows.map((r) => ({
      engine: r.engine as MtEngine,
      requests: Number(r.requests),
      items: Number(r.items),
      chars: Number(r.chars),
      inTokens: Number(r.inTokens),
      outTokens: Number(r.outTokens),
      costUsd: Number(r.costUsd)
    }))
  }
}

/** Deletes old logs (365 days by default) so that the database does not grow forever. */
export function pruneEvents(days: number): void {
  const cutoff = new Date(Date.now() - days * 86400000).toISOString()
  db.prepare('DELETE FROM events WHERE ts < ?').run(cutoff)
}
