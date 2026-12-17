/**
 * Filesystem-backed KV plus an HTTP server for running the sync handler
 * without Cloudflare. Shared by the CLI dev server and the test suite, so
 * neither has to spawn a child process.
 */

import { createServer } from 'node:http'
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createHandler, MAX_BODY_BYTES } from './handler.js'

/** Keys are hex/colon safe; encode anyway so a stray value cannot escape the dir. */
function fileFor(dataDir, key) {
  return join(dataDir, `${encodeURIComponent(key)}.json`)
}

/** A KV adapter over one directory of JSON files. */
export function createLocalKv(dataDir) {
  return {
    async get(key) {
      try {
        return await readFile(fileFor(dataDir, key), 'utf8')
      } catch {
        return null
      }
    },
    async put(key, value) {
      await mkdir(dataDir, { recursive: true })
      await writeFile(fileFor(dataDir, key), value, 'utf8')
    },
    async delete(key) {
      await rm(fileFor(dataDir, key), { force: true })
    },
    async list(prefix) {
      let entries
      try {
        entries = await readdir(dataDir)
      } catch {
        return []
      }
      const names = []
      for (const entry of entries) {
        if (!entry.endsWith('.json')) continue
        let key
        try {
          key = decodeURIComponent(entry.slice(0, -'.json'.length))
        } catch {
          continue
        }
        if (key.startsWith(prefix)) names.push(key)
      }
      return names
    },
  }
}

/**
 * Start the sync service on a loopback port.
 * @param {{port: number, dataDir: string, host?: string}} options
 * @returns {Promise<{server: import('node:http').Server, close: () => Promise<void>, url: string}>}
 */
export async function startLocalServer({ port, dataDir, host = '127.0.0.1' }) {
  await mkdir(dataDir, { recursive: true })
  const handle = createHandler(createLocalKv(dataDir))
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', `http://${req.headers.host ?? host}`)
      let body
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        const chunks = []
        let total = 0
        for await (const chunk of req) {
          total += chunk.length
          if (total > MAX_BODY_BYTES) {
            res.writeHead(413, { 'content-type': 'application/json; charset=utf-8' })
            res.end(JSON.stringify({ ok: false, error: { code: 'too-large', message: `body exceeds ${MAX_BODY_BYTES} bytes` } }))
            return
          }
          chunks.push(chunk)
        }
        body = Buffer.concat(chunks)
      }
      const request = new Request(url, {
        method: req.method,
        headers: req.headers,
        body: body === undefined || body.length === 0 ? undefined : body,
      })
      const response = await handle(request)
      res.writeHead(response.status, Object.fromEntries(response.headers))
      res.end(Buffer.from(await response.arrayBuffer()))
    } catch (error) {
      res.writeHead(500, { 'content-type': 'application/json; charset=utf-8' })
      res.end(JSON.stringify({ ok: false, error: { code: 'internal', message: String(error) } }))
    }
  })
  await new Promise((resolveDone, reject) => {
    server.once('error', reject)
    server.listen(port, host, resolveDone)
  })
  const address = server.address()
  const actualPort = address !== null && typeof address === 'object' ? address.port : port
  const displayHost = host.includes(':') && !host.startsWith('[') ? `[${host}]` : host
  return {
    server,
    url: `http://${displayHost}:${actualPort}`,
    close: () => new Promise((resolveDone) => server.close(() => resolveDone())),
  }
}
