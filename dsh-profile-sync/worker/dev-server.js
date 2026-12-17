#!/usr/bin/env node
/**
 * Local development / self-hosting server for the DSH profile sync service.
 *
 * It runs the exact same handler the Cloudflare Worker runs, backed by a
 * directory of JSON files instead of KV. Use it to try the plugin end-to-end
 * before deploying, or host it yourself on any machine that runs Node.
 *
 *   node worker/dev-server.js [--port 8787] [--host 127.0.0.1] [--data ./worker-data]
 *
 * Binding a non-loopback host (for example --host 0.0.0.0 for another machine
 * on your LAN) sends the sync key over plain HTTP unless you put HTTPS in
 * front; the server prints that warning at startup.
 */

import { networkInterfaces } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { startLocalServer } from './src/local-server.js'

const here = dirname(fileURLToPath(import.meta.url))

function parseArgs(argv) {
  const options = { port: 8787, data: join(here, 'worker-data'), host: '127.0.0.1' }
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    if (arg === '--port') {
      const port = Number(argv[++index])
      if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('--port must be an integer 0-65535')
      options.port = port
    } else if (arg === '--data') {
      const value = argv[++index]
      if (typeof value !== 'string' || value.trim() === '') throw new Error('--data requires a directory path')
      options.data = resolve(value)
    } else if (arg === '--host') {
      options.host = String(argv[++index] ?? '').trim()
      if (options.host === '') throw new Error('--host requires an address, e.g. 127.0.0.1 or 0.0.0.0')
    } else {
      throw new Error(`unknown argument: ${arg}`)
    }
  }
  return options
}

function lanAddresses() {
  const found = []
  for (const entries of Object.values(networkInterfaces())) {
    for (const entry of entries ?? []) {
      if (entry.family === 'IPv4' && !entry.internal) found.push(entry.address)
    }
  }
  return found
}

let options
try {
  options = parseArgs(process.argv.slice(2))
} catch (error) {
  console.error(`[dsh-profile-sync] ${error.message}`)
  process.exit(2)
}

const { url, close } = await startLocalServer({ port: options.port, dataDir: options.data, host: options.host })
const actualPort = new URL(url).port
const loopbackOnly = options.host === '127.0.0.1' || options.host === 'localhost' || options.host === '::1'
if (loopbackOnly) {
  console.log(`[dsh-profile-sync] dev server: ${url}`)
} else {
  const optionsHost = options.host
  console.log(`[dsh-profile-sync] dev server listening on ${optionsHost}:${actualPort}`)
  for (const ip of options.host === '0.0.0.0' ? lanAddresses() : [options.host]) {
    const display = ip.includes(':') && !ip.startsWith('[') ? `[${ip}]` : ip
    console.log(`[dsh-profile-sync] reachable at: http://${display}:${actualPort}`)
  }
  console.warn('[dsh-profile-sync] WARNING: plain HTTP exposes the sync key on the network. Use HTTPS (Caddy/Nginx) or Tailscale for untrusted networks.')
}
console.log(`[dsh-profile-sync] data dir:   ${options.data}`)
void close
