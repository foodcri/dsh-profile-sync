/**
 * Pure snapshot/apply helpers for the DSH profile sync plugin.
 *
 * Kept free of Cordis and of the network so it can be unit-tested directly:
 * the host module supplies paths, the Worker supplies bytes.
 */

import { createHash } from 'node:crypto'
import { copyFile, mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'

/** Files that make up "the profile": config, bundle selection and dependencies. */
export const SYNCED_FILES = ['package.json', 'cordis.patch.yml', 'pnpm-workspace.yaml']

/** The snapshot schema this build reads and writes. */
export const SNAPSHOT_SCHEMA = 1

/** Hex SHA-256 of a UTF-8 string. */
export function hashText(text) {
  return createHash('sha256').update(text, 'utf8').digest('hex')
}

/** Whether the file exists and is a regular file. */
async function exists(path) {
  try {
    return (await stat(path)).isFile()
  } catch {
    return false
  }
}

/**
 * Read the synced files of a profile directory.
 * @param {string} profileDir
 * @returns {Promise<Record<string, string | null>>}
 */
export async function readProfileFiles(profileDir) {
  const files = {}
  for (const name of SYNCED_FILES) {
    const path = join(profileDir, name)
    files[name] = (await exists(path)) ? await readFile(path, 'utf8') : null
  }
  return files
}

/**
 * The digest of one set of files: order-independent, content-addressed.
 * `null` entries (a file absent on this machine) are part of the digest so a
 * missing optional file is still a difference.
 */
export function digestOf(files) {
  const lines = Object.keys(files)
    .sort()
    .map((name) => `${name}:${files[name] === null ? '-' : hashText(files[name])}`)
  return hashText(lines.join('\n'))
}

/** Group one bundle's declarations out of a profile package.json. */
export function bundlesOf(packageJsonText) {
  if (typeof packageJsonText !== 'string') return { dependencies: {}, selected: [] }
  let parsed
  try {
    parsed = JSON.parse(packageJsonText)
  } catch {
    return { dependencies: {}, selected: [] }
  }
  const dependencies = parsed?.dependencies && typeof parsed.dependencies === 'object' ? parsed.dependencies : {}
  const selected = Array.isArray(parsed?.dsh?.profile?.bundles)
    ? parsed.dsh.profile.bundles.filter((name) => typeof name === 'string')
    : []
  return { dependencies, selected }
}

/**
 * Build the payload a machine uploads.
 * @param {{profileDir: string, profile: string, device: {id: string, name: string, platform: string}}} input
 */
export async function buildSnapshot({ profileDir, profile, device }) {
  const contents = await readProfileFiles(profileDir)
  const files = {}
  for (const [name, text] of Object.entries(contents)) {
    if (text === null) continue
    files[name] = { sha256: hashText(text), size: Buffer.byteLength(text, 'utf8'), content: text }
  }
  const { dependencies, selected } = bundlesOf(contents['package.json'])
  return {
    schema: SNAPSHOT_SCHEMA,
    digest: digestOf(contents),
    profile,
    createdAt: new Date().toISOString(),
    device,
    files,
    bundles: selected.map((name) => ({
      name,
      version: typeof dependencies[name] === 'string' ? dependencies[name] : null,
    })),
  }
}

/** Names whose content differs between two file maps (local text map vs snapshot). */
export function diffAgainst(snapshot, localFiles) {
  const changed = []
  const added = []
  const removed = []
  const remote = snapshot?.files ?? {}
  for (const [name, entry] of Object.entries(remote)) {
    const localText = localFiles[name]
    if (localText === null || localText === undefined) added.push(name)
    else if (hashText(localText) !== entry.sha256) changed.push(name)
  }
  for (const name of Object.keys(localFiles)) {
    if (!(name in remote) && localFiles[name] !== null) removed.push(name)
  }
  return { changed, added, removed }
}

/**
 * Copy the current synced files of a profile into a backup directory.
 * @returns {Promise<string>} the backup directory
 */
export async function backupProfileFiles(profileDir, backupRoot) {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const target = join(backupRoot, stamp)
  await mkdir(target, { recursive: true })
  for (const name of SYNCED_FILES) {
    const source = join(profileDir, name)
    if (!(await exists(source))) continue
    await copyFile(source, join(target, name))
  }
  return target
}

/**
 * Write one snapshot's files into a profile directory.
 * Only names this plugin syncs are ever written; the backup happens first in
 * the caller so a failed write is recoverable.
 * @returns {Promise<{written: string[], removed: string[]}>}
 */
export async function applySnapshot({ profileDir, snapshot }) {
  const written = []
  const removed = []
  const files = snapshot?.files ?? {}
  for (const name of Object.keys(files)) {
    if (!SYNCED_FILES.includes(name)) continue
    const path = join(profileDir, name)
    const content = files[name].content
    await mkdir(dirname(path), { recursive: true })
    await writeFile(path, content, 'utf8')
    written.push(name)
  }
  for (const name of SYNCED_FILES) {
    if (name in files) continue
    const path = join(profileDir, name)
    if (!(await exists(path))) continue
    // A file the snapshot no longer carries is left alone on purpose: deleting
    // a profile file is never a safe automatic action, so report it instead.
    removed.push(name)
  }
  return { written, removed }
}

/**
 * The sync state of this machine relative to the stored snapshot.
 * @param {{localDigest: string, lastDigest?: string, lastRevision?: number, remoteRevision?: number, remoteExists: boolean}} input
 */
export function syncStateOf(input) {
  const { localDigest, lastDigest, lastRevision, remoteRevision, remoteExists } = input
  if (!remoteExists && lastDigest === undefined) return 'empty'
  if (remoteExists && lastDigest === undefined) return 'never-synced'
  const localChanged = localDigest !== lastDigest
  const remoteChanged = remoteExists && remoteRevision !== lastRevision
  if (localChanged && remoteChanged) return 'diverged'
  if (localChanged) return 'local-ahead'
  if (remoteChanged) return 'remote-ahead'
  return 'in-sync'
}

/** Per-file hashes of one file map; `null` entries are skipped (absent). */
export function hashesOf(files) {
  const result = {}
  for (const [name, text] of Object.entries(files)) {
    if (text === null || text === undefined) continue
    result[name] = hashText(text)
  }
  return result
}

/**
 * Attribute every synced file against the last successful sync, so a conflict
 * report can say which side touched what.
 *
 * `lastHashes` comes from the last sync record; when it is missing (a machine
 * that never synced) every difference is reported as `unknown` because there is
 * no common ancestor to attribute it against.
 *
 * @param {{ localFiles: Record<string, string|null>, snapshot: {files?: Record<string, {sha256: string}>} | null, lastHashes?: Record<string, string> }} input
 * @returns {Array<{name: string, status: string, localSha: string|null, remoteSha: string|null}>}
 */
export function classifyFiles({ localFiles, snapshot, lastHashes }) {
  const names = new Set([...Object.keys(localFiles), ...Object.keys(snapshot?.files ?? {})])
  if (lastHashes !== undefined) for (const name of Object.keys(lastHashes)) names.add(name)
  const rows = []
  for (const name of [...names].sort()) {
    const localText = localFiles[name]
    const localSha = localText === null || localText === undefined ? null : hashText(localText)
    const remoteSha = snapshot?.files?.[name]?.sha256 ?? null
    let status
    if (localSha === remoteSha) status = 'same'
    else if (localSha === null) status = 'added'
    else if (remoteSha === null) status = 'removed'
    else if (lastHashes === undefined || lastHashes[name] === undefined) status = 'unknown'
    else if (localSha !== lastHashes[name] && remoteSha !== lastHashes[name]) status = 'both'
    else if (localSha !== lastHashes[name]) status = 'local-only'
    else status = 'remote-only'
    rows.push({ name, status, localSha, remoteSha })
  }
  return rows
}

/**
 * A compact unified diff between two texts, capped so one large patch file
 * cannot flood the panel.
 * @param {string} oldText
 * @param {string} newText
 * @param {{context?: number, maxLines?: number}} [options]
 * @returns {{text: string, added: number, removed: number, truncated: boolean}}
 */
export function unifiedDiff(oldText, newText, options = {}) {
  const context = options.context ?? 2
  const maxLines = options.maxLines ?? 260
  const left = String(oldText ?? '').split('\n')
  const right = String(newText ?? '').split('\n')
  if (left.length * right.length > 4_000_000) {
    return {
      text: `（文件过大，未展开差异：本地 ${left.length} 行 / 远端 ${right.length} 行）`,
      added: 0,
      removed: 0,
      truncated: true,
    }
  }

  const width = right.length + 1
  const table = new Int32Array((left.length + 1) * width)
  for (let i = left.length - 1; i >= 0; i -= 1) {
    for (let j = right.length - 1; j >= 0; j -= 1) {
      table[i * width + j] =
        left[i] === right[j]
          ? table[(i + 1) * width + j + 1] + 1
          : Math.max(table[(i + 1) * width + j], table[i * width + j + 1])
    }
  }

  /** type ' ' | '-' | '+' with the 1-based line numbers it occupies. */
  const ops = []
  let i = 0
  let j = 0
  let oldLine = 1
  let newLine = 1
  while (i < left.length && j < right.length) {
    if (left[i] === right[j]) {
      ops.push({ type: ' ', text: left[i], oldLine, newLine })
      i += 1
      j += 1
      oldLine += 1
      newLine += 1
    } else if (table[(i + 1) * width + j] >= table[i * width + j + 1]) {
      ops.push({ type: '-', text: left[i], oldLine, newLine })
      i += 1
      oldLine += 1
    } else {
      ops.push({ type: '+', text: right[j], oldLine, newLine })
      j += 1
      newLine += 1
    }
  }
  while (i < left.length) {
    ops.push({ type: '-', text: left[i], oldLine, newLine })
    i += 1
    oldLine += 1
  }
  while (j < right.length) {
    ops.push({ type: '+', text: right[j], oldLine, newLine })
    j += 1
    newLine += 1
  }

  const added = ops.filter((op) => op.type === '+').length
  const removed = ops.filter((op) => op.type === '-').length
  const changed = ops.map((op, index) => (op.type === ' ' ? -1 : index)).filter((index) => index >= 0)
  if (changed.length === 0) return { text: '', added: 0, removed: 0, truncated: false }

  const ranges = []
  for (const index of changed) {
    const start = Math.max(0, index - context)
    const end = Math.min(ops.length - 1, index + context)
    const last = ranges[ranges.length - 1]
    if (last !== undefined && start <= last.end + 1) last.end = Math.max(last.end, end)
    else ranges.push({ start, end })
  }

  const out = []
  let lines = 0
  let truncated = false
  for (const range of ranges) {
    if (lines >= maxLines) {
      truncated = true
      break
    }
    const slice = ops.slice(range.start, range.end + 1)
    const first = slice[0]
    const oldCount = slice.filter((op) => op.type !== '+').length
    const newCount = slice.filter((op) => op.type !== '-').length
    out.push(`@@ -${first.oldLine},${oldCount} +${first.newLine},${newCount} @@`)
    lines += 1
    for (const op of slice) {
      if (lines >= maxLines) {
        truncated = true
        out.push('… （差异过长，已截断）')
        break
      }
      out.push(`${op.type}${op.text}`)
      lines += 1
    }
  }
  if (truncated && out[out.length - 1] !== '… （差异过长，已截断）') out.push('… （差异过长，已截断）')
  return { text: out.join('\n'), added, removed, truncated }
}

/**
 * The file one machine hands to another (or to a friend): the snapshot plus a
 * self-describing envelope so a stray JSON file is not silently imported.
 * `tier` records how much the file carries: `full` (every synced file),
 * `team` (no patch layer) or `public` (plugin list only).
 */
export function exportEnvelope(snapshot, tier = 'full') {
  return {
    format: 'dsh-profile-sync',
    version: 1,
    tier,
    exportedAt: new Date().toISOString(),
    snapshot,
  }
}

/** The three export tiers this plugin writes. */
export const EXPORT_TIERS = ['full', 'team', 'public']

/**
 * A public-tier export: nothing but plugin names and versions, so it can be
 * posted anywhere without leaking a profile name, a device id or any config.
 */
export function pluginListEnvelope(plugins) {
  return {
    format: 'dsh-profile-sync',
    version: 1,
    tier: 'public',
    exportedAt: new Date().toISOString(),
    plugins,
  }
}

/**
 * Validate an exported file (or a bare snapshot) and normalize it for applying.
 *
 * Unknown file names are dropped instead of written: an import must never be
 * able to place arbitrary files into a profile directory. A `public` tier
 * export carries a plugin list instead of files and returns `kind: 'plugin-list'`.
 * @param {string} text
 * @returns {{ snapshot: object, ignored: string[], kind?: undefined } | { kind: 'plugin-list', plugins: object[], exportedAt?: string, problem?: undefined } | { problem: string }}
 */
export function parseSnapshotFile(text) {
  let parsed
  try {
    parsed = JSON.parse(String(text ?? ''))
  } catch {
    return { problem: '文件不是合法的 JSON' }
  }
  if (parsed !== null && typeof parsed === 'object' && parsed.tier === 'public') {
    const raw = Array.isArray(parsed.plugins) ? parsed.plugins : []
    const plugins = []
    for (const item of raw) {
      if (item === null || typeof item !== 'object' || typeof item.name !== 'string' || item.name === '') continue
      plugins.push({ name: item.name, version: typeof item.version === 'string' ? item.version : '' })
    }
    if (plugins.length === 0) return { problem: '公开清单里没有插件' }
    return {
      kind: 'plugin-list',
      plugins,
      exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : undefined,
    }
  }
  const candidate = parsed !== null && typeof parsed === 'object' && parsed.snapshot !== undefined ? parsed.snapshot : parsed
  if (candidate === null || typeof candidate !== 'object') return { problem: '文件里没有快照内容' }
  if (candidate.schema !== SNAPSHOT_SCHEMA) {
    return { problem: `快照版本不认识（schema=${String(candidate.schema)}，需要 ${SNAPSHOT_SCHEMA}）` }
  }
  if (candidate.files === null || typeof candidate.files !== 'object') return { problem: '快照缺少 files' }

  const files = {}
  const ignored = []
  for (const [name, entry] of Object.entries(candidate.files)) {
    if (!SYNCED_FILES.includes(name)) {
      ignored.push(name)
      continue
    }
    if (entry === null || typeof entry !== 'object' || typeof entry.content !== 'string') {
      return { problem: `快照里的 ${name} 内容不合法` }
    }
    files[name] = {
      sha256: hashText(entry.content),
      size: Buffer.byteLength(entry.content, 'utf8'),
      content: entry.content,
    }
  }
  if (Object.keys(files).length === 0) return { problem: '快照里没有可导入的文件' }

  const contents = Object.fromEntries(Object.entries(files).map(([name, entry]) => [name, entry.content]))
  const snapshot = {
    schema: SNAPSHOT_SCHEMA,
    digest: digestOf(contents),
    profile: typeof candidate.profile === 'string' ? candidate.profile : 'unknown',
    createdAt: typeof candidate.createdAt === 'string' ? candidate.createdAt : new Date().toISOString(),
    device: candidate.device !== null && typeof candidate.device === 'object' ? candidate.device : undefined,
    files,
    bundles: Array.isArray(candidate.bundles)
      ? candidate.bundles.filter((item) => item !== null && typeof item === 'object' && typeof item.name === 'string')
      : [],
  }
  return {
    snapshot,
    ignored,
    tier: typeof parsed.tier === 'string' && EXPORT_TIERS.includes(parsed.tier) ? parsed.tier : 'full',
  }
}

/**
 * Environment variable names that a snapshot's patch layer references for
 * provider credentials (`apiKeyEnv: NAME`). Only the names are returned; values
 * live in `~/.dsh/.credentials.yaml` and never travel with a snapshot.
 *
 * This is a line scan, not a YAML parse: it deliberately over-approximates a
 * little so a malformed patch cannot hide a required key from the checklist.
 * @param {string | undefined} text
 * @returns {string[]}
 */
export function apiKeyEnvNames(text) {
  if (typeof text !== 'string' || text === '') return []
  const names = new Set()
  const re = /^\s*apiKeyEnv:\s*["']?([A-Za-z_][A-Za-z0-9_]*)["']?\s*$/gm
  for (const match of text.matchAll(re)) names.add(match[1])
  return [...names]
}

