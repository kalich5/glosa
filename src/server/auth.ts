import { createRemoteJWKSet, jwtVerify } from 'jose'
import type { MiddlewareHandler } from 'hono'
import { accessEnabled, config } from './config'
import { deviceByToken, logEvent } from './db'
import { __ } from '@shared/i18n'

export type Via = 'tunnel' | 'lan'
export type AppEnv = { Bindings: { via: Via }; Variables: { device: { id: number; name: string } } }

let jwks: ReturnType<typeof createRemoteJWKSet> | null = null

/** Ověří JWT, který Cloudflare Access přidá ke každému povolenému požadavku. */
async function verifyAccess(token: string | undefined): Promise<boolean> {
  if (!token) return false
  jwks ??= createRemoteJWKSet(new URL(config.cfCertsUrl || `https://${config.cfTeam}/cdn-cgi/access/certs`))
  try {
    await jwtVerify(token, jwks, { issuer: `https://${config.cfTeam}`, audience: config.cfAud })
    return true
  } catch {
    return false
  }
}

const deny = (msg: string, status: 401 | 403) => new Response(JSON.stringify({ error: msg }), { status, headers: { 'content-type': 'application/json' } })

/**
 * Dvě vrstvy:
 * 1. Požadavek přes tunel musí nést platný JWT od Cloudflare Access (pokud je Access nastaven).
 * 2. Každý požadavek musí nést klíč zařízení (Authorization: Bearer glosa_…), který lze zvlášť zneplatnit.
 */
export const auth: MiddlewareHandler<AppEnv> = async (c, next) => {
  const via = c.env?.via ?? 'tunnel'
  const ip = c.req.header('cf-connecting-ip') ?? c.req.header('x-forwarded-for') ?? ''
  if (via === 'tunnel' && accessEnabled() && !(await verifyAccess(c.req.header('cf-access-jwt-assertion')))) {
    logEvent({ type: 'auth', ok: false, message: __('Rejected: Cloudflare Access verification is missing or invalid %s', ip).trim() })
    return deny(__('Cloudflare Access verification is missing or invalid.'), 403)
  }
  const m = (c.req.header('authorization') ?? '').match(/^Bearer\s+(glosa_[A-Za-z0-9_-]{20,})$/)
  const device = m ? deviceByToken(m[1]) : null
  if (!device) {
    logEvent({ type: 'auth', ok: false, message: __('Rejected: invalid device key %s', ip).trim() })
    return deny(__('Invalid or revoked device key.'), 401)
  }
  c.set('device', device)
  await next()
}
