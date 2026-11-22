/**
 * Cloudflare Worker entry for the DSH profile sync service.
 *
 * Bindings: KV namespace `SYNC` (wrangler.toml).
 * The KV adapter below normalizes Cloudflare's cursive list API to the plain
 * string[] the shared handler expects.
 */
import { createHandler } from './handler.js'

async function listAll(kv, prefix) {
  const names = []
  let cursor
  for (let page = 0; page < 10; page += 1) {
    const result = await kv.list(cursor === undefined ? { prefix } : { prefix, cursor })
    for (const entry of result.keys) names.push(entry.name)
    if (result.list_complete) break
    cursor = result.cursor
  }
  return names
}

export default {
  async fetch(request, env) {
    const kv = {
      get: (key) => env.SYNC.get(key),
      put: (key, value) => env.SYNC.put(key, value),
      delete: (key) => env.SYNC.delete(key),
      list: (prefix) => listAll(env.SYNC, prefix),
    }
    return createHandler(kv)(request)
  },
}
