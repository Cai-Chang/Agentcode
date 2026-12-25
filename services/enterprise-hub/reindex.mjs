/**
 * Clear stored vector blobs so Enterprise Hub re-embeds all active documents
 * with the newly configured Embedding model on next startup.
 * @module enterprise-hub/reindex
 */

import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { DatabaseSync } from 'node:sqlite'

const dbPath = process.argv[2]
  || process.env.HUB_DB_PATH
  || path.join(path.dirname(fileURLToPath(import.meta.url)), 'data', 'enterprise-hub.sqlite')

const db = new DatabaseSync(dbPath)
const res = db.prepare('UPDATE kb_chunks SET embedding_blob = NULL').run()
console.log(`Cleared ${res.changes} chunk embedding(s) in ${dbPath}.`)
