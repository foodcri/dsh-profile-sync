/**
 * Shared request handler for the DSH profile sync service.
 *
 * The same handler runs on Cloudflare Workers (KV binding) and on the local
 * Node dev server (filesystem-backed KV), so the plugin can be exercised
 * end-to-end without deploying anything.
 *
 * Auth model: the client derives a namespace from
 * `sha256("dsh-profile-sync:v1:" + accountId + ":" + syncKey)` and sends it in
 * `ns`. The server recomputes it from the bearer key and the `account` query
 * parameter, so holding a namespace id is not enough: the key must match. The
 * key itself is never stored.
 */

export const SCHEMA = 1
export const MAX_BODY_BYTES = 2 * 1024 * 1024
export const MAX_REVISIONS = 20
const SYNCED_FILES = ['package.json', 'cordis.patch.yml', 'pnpm-workspace.yaml']

const NS_PREFIX = 'dsh-profile-sync:v1:'

/** Hex-encoded SHA-256 of a UTF-8 string. */
export async function sha256Hex(text) {
  const bytes = new TextEncoder().encode(text)
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/** The namespace id for one account and one sync key. */
export async function namespaceFor(accountId, syncKey) {
  return (await sha256Hex(`${NS_PREFIX}${accountId}:${syncKey}`)).slice(0, 40)
}

/** Constant-time-ish string comparison. */
function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

function json(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    },
  })
}

function fail(status, code, message) {
  return json(status, { ok: false, error: { code, message } })
}

/** Read the bearer token from the Authorization header. */
function bearer(request) {
  const raw = request.headers.get('authorization') ?? ''
  const match = /^Bearer\s+(.+)$/i.exec(raw.trim())
  return match ? match[1].trim() : ''
}

/** Validate the size of a JSON request body. */
async function readJson(request) {
  const declared = Number(request.headers.get('content-length') ?? '')
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
    return { error: fail(413, 'too-large', `body exceeds ${MAX_BODY_BYTES} bytes`) }
  }
  let text
  try {
    text = await request.text()
  } catch {
    return { error: fail(400, 'bad-body', 'unreadable request body') }
  }
  if (new TextEncoder().encode(text).length > MAX_BODY_BYTES) {
    return { error: fail(413, 'too-large', `body exceeds ${MAX_BODY_BYTES} bytes`) }
  }
  try {
    return { value: text === '' ? {} : JSON.parse(text) }
  } catch {
    return { error: fail(400, 'bad-json', 'body is not valid JSON') }
  }
}

/** A compact snapshot description that carries no file contents. */
export function describeSnapshot(record) {
  if (record === null || typeof record !== 'object') return null
  const snapshot = record.snapshot ?? {}
  const files = snapshot.files ?? {}
  return {
    revision: record.revision,
    updatedAt: record.updatedAt,
    digest: snapshot.digest,
    profile: snapshot.profile,
    device: snapshot.device,
    files: Object.fromEntries(
      Object.entries(files).map(([name, entry]) => [
        name,
        { sha256: entry?.sha256, size: entry?.size },
      ]),
    ),
    bundles: Array.isArray(snapshot.bundles)
      ? snapshot.bundles.map((item) => ({ name: item?.name, version: item?.version }))
      : [],
  }
}

/**
 * Validate an incoming snapshot: the only thing the server needs to trust is
 * its shape, because the namespace already proves who wrote it.
 */
function validateSnapshot(snapshot) {
  if (snapshot === null || typeof snapshot !== 'object' || Array.isArray(snapshot)) return 'snapshot must be an object'
  if (snapshot.schema !== SCHEMA) return `snapshot.schema must be ${SCHEMA}`
  if (typeof snapshot.digest !== 'string' || !/^[0-9a-f]{64}$/.test(snapshot.digest)) {
    return 'snapshot.digest must be a 64-hex sha256'
  }
  if (snapshot.files === null || typeof snapshot.files !== 'object' || Array.isArray(snapshot.files)) {
    return 'snapshot.files must be an object'
  }
  const names = Object.keys(snapshot.files)
  if (names.length === 0) return 'snapshot.files must not be empty'
  for (const name of names) {
    if (!SYNCED_FILES.includes(name)) return `snapshot.files.${name} is not a synced file`
    const entry = snapshot.files[name]
    if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) {
      return `snapshot.files.${name} must be an object`
    }
    if (typeof entry.content !== 'string') return `snapshot.files.${name}.content must be a string`
    if (typeof entry.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(entry.sha256)) {
      return `snapshot.files.${name}.sha256 must be a 64-hex sha256`
    }
  }
  return undefined
}

/**
 * Build the request handler.
 * @param {{get(key: string): Promise<string|null>, put(key: string, value: string, options?: object): Promise<void>, delete(key: string): Promise<void>, list?(prefix: string): Promise<string[]>}} kv
 */
export function createHandler(kv) {
  // Serialize writes per namespace inside this process/isolate. Cloudflare KV
  // has no cross-isolate CAS, so this is best-effort there; the local server
  // gets real serialization.
  const writeLocks = new Map()
  async function withNamespaceLock(ns, operation) {
    const previous = writeLocks.get(ns) ?? Promise.resolve()
    let release
    const current = new Promise((resolve) => {
      release = resolve
    })
    const queued = previous.then(() => current)
    writeLocks.set(ns, queued)
    await previous.catch(() => {})
    try {
      return await operation()
    } finally {
      release()
      if (writeLocks.get(ns) === queued) writeLocks.delete(ns)
    }
  }

  async function readRecord(ns) {
    const raw = await kv.get(`snap:${ns}`)
    if (raw === null || raw === undefined) return null
    try {
      return JSON.parse(raw)
    } catch {
      return null
    }
  }

  return async function handle(request) {
    const url = new URL(request.url)
    const path = url.pathname.replace(/\/+$/, '') || '/'

    if (request.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: {
          'access-control-allow-origin': '*',
          'access-control-allow-headers': 'authorization, content-type',
          'access-control-allow-methods': 'GET, PUT, POST, OPTIONS',
        },
      })
    }

    if (path === '/health') {
      return json(200, { ok: true, service: 'dsh-profile-sync', schema: SCHEMA })
    }

    if (!path.startsWith('/v1/')) return fail(404, 'not-found', `unknown path ${path}`)

    const key = bearer(request)
    const account = url.searchParams.get('account') ?? ''
    const ns = url.searchParams.get('ns') ?? ''
    if (key === '' || account === '' || ns === '') {
      return fail(401, 'unauthorized', 'missing bearer key, account or ns')
    }
    const expected = await namespaceFor(account, key)
    if (!safeEqual(expected, ns)) return fail(401, 'unauthorized', 'namespace does not match this key')

    if (path === '/v1/status' && request.method === 'GET') {
      const record = await readRecord(ns)
      return json(200, { ok: true, exists: record !== null, snapshot: describeSnapshot(record) })
    }

    if (path === '/v1/snapshot' && request.method === 'GET') {
      const record = await readRecord(ns)
      if (record === null) return fail(404, 'empty', 'no snapshot stored for this namespace')
      return json(200, { ok: true, revision: record.revision, snapshot: record.snapshot })
    }

    if (path === '/v1/snapshot' && request.method === 'PUT') {
      const parsed = await readJson(request)
      if (parsed.error) return parsed.error
      const body = parsed.value ?? {}
      const problem = validateSnapshot(body.snapshot)
      if (problem !== undefined) return fail(400, 'bad-snapshot', problem)
      const baseRevision = Number.isInteger(body.baseRevision) ? body.baseRevision : -1
      return withNamespaceLock(ns, async () => {
        const current = await readRecord(ns)
        const currentRevision = current === null ? 0 : current.revision
        if (baseRevision !== currentRevision) {
          return json(409, {
            ok: false,
            error: {
              code: 'conflict',
              message: 'the stored snapshot changed since this push started',
              revision: currentRevision,
              digest: current?.snapshot?.digest,
              device: current?.snapshot?.device,
              updatedAt: current?.updatedAt,
            },
          })
        }
        const revision = currentRevision + 1
        const record = {
          revision,
          updatedAt: new Date().toISOString(),
          snapshot: body.snapshot,
        }
        await kv.put(`snap:${ns}`, JSON.stringify(record))
        // Unique history key: a lost concurrent write can never overwrite the
        // history entry of another revision/digest.
        const digest = String(body.snapshot.digest ?? '').slice(0, 12)
        await kv.put(`hist:${ns}:${String(revision).padStart(6, '0')}:${digest}`, JSON.stringify(record))
        if (typeof kv.list === 'function') {
          const keys = (await kv.list(`hist:${ns}:`)).sort()
          for (const key of keys.slice(0, Math.max(0, keys.length - MAX_REVISIONS))) await kv.delete(key)
        }
        return json(200, { ok: true, revision, updatedAt: record.updatedAt })
      })
    }

    if (path === '/v1/history' && request.method === 'GET') {
      const prefix = `hist:${ns}:`
      let keys = []
      if (typeof kv.list === 'function') keys = (await kv.list(prefix)).sort().reverse()
      const entries = []
      for (const key of keys.slice(0, 20)) {
        const raw = await kv.get(key)
        if (raw === null || raw === undefined) continue
        try {
          const record = JSON.parse(raw)
          entries.push({ revision: record.revision, updatedAt: record.updatedAt, digest: record.snapshot?.digest })
        } catch {
          // skip a corrupt history record
        }
      }
      return json(200, { ok: true, entries })
    }

    if (path === '/v1/snapshot' && request.method === 'DELETE') {
      await withNamespaceLock(ns, async () => {
        await kv.delete(`snap:${ns}`)
        if (typeof kv.list === 'function') {
          for (const key of await kv.list(`hist:${ns}:`)) await kv.delete(key)
        }
      })
      return json(200, { ok: true })
    }

    return fail(405, 'method-error', `${request.method} is not supported on ${path}`)
  }
}
