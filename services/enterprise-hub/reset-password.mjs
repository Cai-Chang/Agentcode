/**
 * Server-side emergency password reset CLI for Enterprise Hub (especially super_admin recovery).
 * Usage: node reset-password.mjs <username> <newPassword> [dbPath]
 * @module enterprise-hub/reset-password
 */

import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { hashPassword } from './auth.mjs'
import { openHubDatabase } from './db.mjs'
import { writeAudit } from './permissions.mjs'

const [, , username, newPassword, customDbPath] = process.argv
if (!username || !newPassword || newPassword.length < 4) {
  console.error('Usage: node reset-password.mjs <username> <newPassword (min 4 chars)> [dbPath]')
  process.exit(1)
}

const dbPath = customDbPath
  || process.env.HUB_DB_PATH
  || path.join(path.dirname(fileURLToPath(import.meta.url)), 'data', 'enterprise-hub.sqlite')

const db = openHubDatabase(dbPath)
const row = db.prepare('SELECT id, username, display_name, role FROM users WHERE username = ?').get(username)
if (!row) {
  console.error(`User not found: ${username}`)
  process.exit(2)
}

db.prepare(`
  UPDATE users SET password_hash = ?, status = 'active', token_version = token_version + 1
  WHERE id = ?
`).run(hashPassword(newPassword), row.id)

writeAudit(db, {
  actorId: 'cli-emergency',
  action: 'user.password_reset_cli',
  targetType: 'user',
  targetId: row.id,
  result: 'ok',
  meta: { username: row.username },
})

console.log(`Password reset succeeded for ${row.display_name} (${row.username}, role=${row.role}). All old sessions revoked.`)
