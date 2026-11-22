#!/usr/bin/env node
/**
 * Local development / self-hosting server for the DSH profile sync service.
 *
 * It runs the exact same handler the Cloudflare Worker runs, backed by a
 * directory of JSON files instead of KV. Use it to try the plugin end-to-end
 * before deploying, or host it yourself on any machine that runs Node.
 *
 *   node worker/dev-server.js [--port 8787] [--data ./worker-data]
 */

import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { startLocalServer } from './src/local-server.js'

const here = dirname(fileURLToPath(import.meta.url))

function parseArgs(argv) {
  const options = { port: 8787, data: join(here, 'worker-data') }
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    if (arg === '--port') options.port = Number(argv[++index])
    else if (arg === '--data') options.data = resolve(argv[++index])
  }
  return options
}

const options = parseArgs(process.argv.slice(2))
const { url } = await startLocalServer({ port: options.port, dataDir: options.data })
console.log(`[dsh-profile-sync] dev server: ${url}`)
console.log(`[dsh-profile-sync] data dir:   ${options.data}`)
