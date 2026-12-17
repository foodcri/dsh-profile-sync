/**
 * Cloudflare Worker entry for the DSH profile sync service.
 *
 * Bindings: KV namespace `SYNC` (wrangler.toml).
 * The handler is cached per env object so its per-namespace write lock spans
 * requests in the same isolate (Cloudflare KV still has no cross-isolate CAS;
 * the lock is best-effort, see SECURITY/README).
 */
import { createHandler } from './handler.js'

const handlers = new WeakMap()

function kvFor(env) {
  const kv = env.SYNC
  return {
    get: (key) => kv.get(key),
    put: (key, value) => kv.put(key, value),
    delete: (key) => kv.delete(key),
    list: (prefix) => listAll(kv, prefix),
  }
}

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

function handlerFor(env) {
  let handler = handlers.get(env)
  if (handler === undefined) {
    handler = createHandler(kvFor(env))
    handlers.set(env, handler)
  }
  return handler
}

export default {
  async fetch(request, env) {
    return handlerFor(env)(request)
  },
}
