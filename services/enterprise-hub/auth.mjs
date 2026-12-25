/**
 * Password hashing and HS256 JWT token utilities built solely on node:crypto.
 * @module enterprise-hub/auth
 */

import crypto from 'node:crypto'

/**
 * Hash a plaintext password with a random 16-byte salt using scrypt.
 * @param {string} password
 * @returns {string}
 */
export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex')
  const derived = crypto.scryptSync(password, salt, 32).toString('hex')
  return `scrypt:${salt}:${derived}`
}

/**
 * Verify a plaintext password against a stored scrypt hash.
 * @param {string} password
 * @param {string} stored
 * @returns {boolean}
 */
export function verifyPassword(password, stored) {
  if (typeof stored !== 'string' || !stored.startsWith('scrypt:')) return false
  const parts = stored.split(':')
  if (parts.length !== 3) return false
  const [, salt, hex] = parts
  const expected = Buffer.from(hex, 'hex')
  const actual = crypto.scryptSync(password, salt, 32)
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual)
}

function base64UrlEncode(input) {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(input, 'utf8')
  return buf.toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_')
}

function base64UrlDecode(str) {
  const pad = str.length % 4 === 0 ? '' : '='.repeat(4 - (str.length % 4))
  return Buffer.from(str.replace(/-/g, '+').replace(/_/g, '/') + pad, 'base64').toString('utf8')
}

/**
 * Sign an HS256 JWT token.
 * @param {Record<string, unknown>} payload
 * @param {string} secret
 * @param {number} ttlSeconds
 * @returns {string}
 */
export function signJwt(payload, secret, ttlSeconds = 86400 * 7) {
  const now = Math.floor(Date.now() / 1000)
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))
  const body = base64UrlEncode(JSON.stringify({ ...payload, iat: now, exp: now + ttlSeconds }))
  const sig = base64UrlEncode(crypto.createHmac('sha256', secret).update(`${header}.${body}`).digest())
  return `${header}.${body}.${sig}`
}

/**
 * Verify an HS256 JWT token and return its payload, or null when invalid/expired.
 * @param {string} token
 * @param {string} secret
 * @returns {Record<string, unknown> | null}
 */
export function verifyJwt(token, secret) {
  if (typeof token !== 'string') return null
  const parts = token.split('.')
  if (parts.length !== 3) return null
  const [header, body, sig] = parts
  const expected = base64UrlEncode(crypto.createHmac('sha256', secret).update(`${header}.${body}`).digest())
  const a = Buffer.from(sig, 'utf8')
  const b = Buffer.from(expected, 'utf8')
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null
  try {
    const parsed = JSON.parse(base64UrlDecode(body))
    if (typeof parsed.exp !== 'number' || parsed.exp < Math.floor(Date.now() / 1000)) return null
    return parsed
  } catch {
    return null
  }
}
