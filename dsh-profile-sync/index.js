/**
 * dsh-profile-sync — host half.
 *
 * Keeps a DSH profile's declarative config (bundle selection, dependencies,
 * patch layer) in a small self-hosted sync service, keyed by the signed-in
 * DeepSeek account, so the same setup follows the account to another machine.
 *
 * The plugin owns no UI state of its own: every operation is one function that
 * both the settings panel (through the /profile-sync/api routes) and the agent
 * tool (profile_sync) call.
 */

import { createCipheriv, createDecipheriv, randomBytes, randomUUID, scryptSync } from 'node:crypto'
import { appendFile, mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises'
import { isIP } from 'node:net'
import { homedir, hostname } from 'node:os'
import { dirname, join } from 'node:path'

import {
  EXPORT_TIERS,
  PACKAGE_NAME,
  REGISTRY_SPEC,
  SYNCED_FILES,
  applySnapshot,
  backupProfileFiles,
  buildSnapshot,
  bundlesOf,
  classifyFiles,
  diffAgainst,
  digestOf,
  exportEnvelope,
  apiKeyEnvNames,
  hashesOf,
  hashText,
  isRegistryVersion,
  listBackups,
  parseSnapshotFile,
  pluginListEnvelope,
  readProfileFiles,
  syncStateOf,
  unifiedDiff,
} from './lib/core.js'

const PACKAGE = 'dsh-profile-sync'
const CREDENTIAL_KEY = `${PACKAGE}/sync-key`
const ROUTE_PREFIX = '/profile-sync/api'
const REQUEST_TIMEOUT_MS = 20_000
/** A status read happens on every panel mount, so it gets a shorter budget. */
const STATUS_PROBE_TIMEOUT_MS = 6_000

/** A typed failure the panel and the tool both surface verbatim. */
class SyncError extends Error {
  constructor(code, message, extra = {}) {
    super(message)
    this.code = code
    this.extra = extra
  }
}

// ── paths ────────────────────────────────────────────────────────────────────

/** The harness home that holds profiles, credentials and plugin state. */
function dshHome() {
  return process.env.DSH_HOME && process.env.DSH_HOME !== '' ? process.env.DSH_HOME : join(homedir(), '.dsh')
}

/** This plugin's own state directory (settings, backups, last-sync record). */
function stateDir() {
  return join(dshHome(), PACKAGE)
}

/** The active profile name. */
function profileName() {
  return process.env.DSH_PROFILE && process.env.DSH_PROFILE !== '' ? process.env.DSH_PROFILE : 'desktop'
}

/** The directory whose files are synced. */
function profileDir() {
  if (process.env.DSH_PROFILE_DIR && process.env.DSH_PROFILE_DIR !== '') return process.env.DSH_PROFILE_DIR
  return join(dshHome(), 'profiles', profileName())
}

// ── local state files ────────────────────────────────────────────────────────

async function readJson(path, fallback) {
  try {
    return JSON.parse(await readFile(path, 'utf8'))
  } catch {
    return fallback
  }
}

async function writeJson(path, value) {
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, `${JSON.stringify(value, null, 2)}\n`, 'utf8')
}

function settingsPath() {
  return join(stateDir(), 'settings.json')
}

function statePath() {
  return join(stateDir(), 'state.json')
}

/** The three ways this plugin can move a profile; stored as a view preference. */
const MODES = ['file', 'lan', 'managed']

/** A server address that only this machine or its LAN can reach. */
function isLocalAddress(rawUrl) {
  try {
    const host = new URL(rawUrl).hostname.toLowerCase().replace(/^\[|\]$/g, '')
    if (host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '0.0.0.0') return true
    const family = isIP(host)
    if (family === 4) {
      const [a, b] = host.split('.').map(Number)
      if (a === 127 || a === 10) return true
      if (a === 192 && b === 168) return true
      if (a === 172 && b >= 16 && b <= 31) return true
    }
    return false
  } catch {
    return false
  }
}

/**
 * The mode to show: the stored preference when it is still meaningful, else a
 * guess from the current address (no server = file mode, a loopback/private
 * address = self-hosted, anything else = managed).
 */
function resolveMode(settings) {
  if (MODES.includes(settings.mode)) return settings.mode
  if (settings.serverUrl === '') return 'file'
  return isLocalAddress(settings.serverUrl) ? 'lan' : 'managed'
}

async function readSettings() {
  const stored = await readJson(settingsPath(), {})
  const settings = {
    serverUrl: typeof stored.serverUrl === 'string' ? stored.serverUrl : '',
    deviceName: typeof stored.deviceName === 'string' && stored.deviceName !== '' ? stored.deviceName : hostname(),
    deviceId: typeof stored.deviceId === 'string' && stored.deviceId !== '' ? stored.deviceId : randomUUID(),
    mode: typeof stored.mode === 'string' ? stored.mode : '',
  }
  if (stored.deviceId !== settings.deviceId) await writeJson(settingsPath(), settings)
  return settings
}

async function writeSettings(patch) {
  const current = await readSettings()
  const next = { ...current }
  for (const key of ['serverUrl', 'deviceName']) {
    if (typeof patch[key] === 'string') next[key] = patch[key].trim()
  }
  if (typeof patch.mode === 'string' && MODES.includes(patch.mode)) next.mode = patch.mode
  await writeJson(settingsPath(), next)
  return next
}

/** The last successful sync, used for drift detection. */
async function readSyncState() {
  const stored = await readJson(statePath(), {})
  const files = stored.files !== null && typeof stored.files === 'object' ? stored.files : undefined
  return {
    revision: Number.isInteger(stored.revision) ? stored.revision : undefined,
    digest: typeof stored.digest === 'string' ? stored.digest : undefined,
    files: files === undefined ? undefined : { ...files },
    namespace: typeof stored.namespace === 'string' ? stored.namespace : undefined,
    at: typeof stored.at === 'string' ? stored.at : undefined,
    direction: typeof stored.direction === 'string' ? stored.direction : undefined,
  }
}

/** A state record belongs to the namespace that wrote it; legacy records have none. */
function stateForNamespace(state, namespace) {
  if (state.namespace === undefined) return state
  return state.namespace === namespace ? state : { namespace }
}

/** Whether the remote snapshot's files all match the given local files (per-file hashes). */
function remoteMatchesFiles(remote, localFiles) {
  if (remote === null || remote === undefined || typeof remote !== 'object') return false
  const entries = Object.entries(remote.files ?? {})
  if (entries.length === 0) return false
  for (const [name, entry] of entries) {
    const local = localFiles[name]
    if (typeof local !== 'string') return false
    if (typeof entry?.sha256 === 'string') {
      if (hashText(local) !== entry.sha256) return false
    } else if (entry?.content !== undefined) {
      if (local !== entry.content) return false
    } else {
      return false
    }
  }
  return true
}

/** Whether the remote snapshot matches the per-file hashes recorded last sync. */
function remoteMatchesLastSync(remote, state) {
  if (remote === null || remote === undefined || typeof remote !== 'object') return false
  if (state?.files === undefined) return true
  const entries = Object.entries(remote.files ?? {})
  if (entries.length === 0) return false
  for (const [name, entry] of entries) {
    const expected = typeof entry?.sha256 === 'string' ? entry.sha256 : undefined
    if (expected === undefined || state.files[name] !== expected) return false
  }
  return true
}

/** Read the synced files of one backup into memory (before any new backup prunes it). */
async function readBackupContents(backupRoot, id, names) {
  const contents = []
  for (const name of names) {
    if (!SYNCED_FILES.includes(name)) continue
    const content = await readFile(join(backupRoot, id, name), 'utf8')
    contents.push({ name, content })
  }
  return contents
}

async function writeSyncState(value) {
  await writeJson(statePath(), { ...value, at: new Date().toISOString() })
}

// ── credentials ──────────────────────────────────────────────────────────────

async function readSyncKey(ctx) {
  const credentials = ctx.get('credentials')
  if (credentials === undefined) return ''
  try {
    const record = await credentials.readRecord(CREDENTIAL_KEY)
    const token = record?.payload?.token
    return typeof token === 'string' ? token : ''
  } catch {
    return ''
  }
}

/** The shortest sync key this plugin accepts; `keygen` produces 32 characters. */
const MIN_SYNC_KEY_LENGTH = 16

async function writeSyncKey(ctx, token) {
  const credentials = ctx.get('credentials')
  if (credentials === undefined) throw new SyncError('no-credentials', '当前 profile 没有凭据服务，无法保存同步密钥')
  if (typeof token === 'string' && token !== '' && token.length < MIN_SYNC_KEY_LENGTH) {
    throw new SyncError('weak-key', `同步密钥太短，至少 ${MIN_SYNC_KEY_LENGTH} 个字符（建议直接点「生成」）`)
  }
  await credentials.modifyRecord(CREDENTIAL_KEY, async () =>
    typeof token === 'string' && token !== '' ? { kind: 'grant', payload: { token } } : undefined,
  )
}

// ── optional encrypted API-key vault (file hand-off, never sent to the sync service) ──

const VAULT_FORMAT = 'dsh-profile-sync-vault'
const VAULT_VERSION = 1
const VAULT_MIN_PASSPHRASE = 8
const VAULT_SCRYPT = { N: 16384, r: 8, p: 1 }
const VAULT_AAD = Buffer.from(`${VAULT_FORMAT}:v${VAULT_VERSION}`, 'utf8')

function vaultKey(passphrase, salt) {
  return scryptSync(passphrase, salt, 32, { N: VAULT_SCRYPT.N, r: VAULT_SCRYPT.r, p: VAULT_SCRYPT.p })
}

function vaultEnvelope(passphrase, refs) {
  const salt = randomBytes(16)
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', vaultKey(passphrase, salt), iv)
  cipher.setAAD(VAULT_AAD)
  const plaintext = Buffer.from(JSON.stringify({ version: 1, refs }), 'utf8')
  const data = Buffer.concat([cipher.update(plaintext), cipher.final()])
  const tag = cipher.getAuthTag()
  return {
    format: VAULT_FORMAT,
    version: VAULT_VERSION,
    exportedAt: new Date().toISOString(),
    kdf: { name: 'scrypt', N: VAULT_SCRYPT.N, r: VAULT_SCRYPT.r, p: VAULT_SCRYPT.p, salt: salt.toString('base64url') },
    cipher: 'aes-256-gcm',
    iv: iv.toString('base64url'),
    tag: tag.toString('base64url'),
    data: data.toString('base64url'),
  }
}

/**
 * Export the API keys referenced by cordis.patch.yml into a passphrase-
 * encrypted file. Only the derived key leaves this function; the passphrase
 * is never written to disk or included in the file.
 */
async function exportCredentialVault(ctx, { passphrase } = {}) {
  if (typeof passphrase !== 'string' || passphrase.length < VAULT_MIN_PASSPHRASE) {
    throw new SyncError('weak-passphrase', `口令至少 ${VAULT_MIN_PASSPHRASE} 个字符`)
  }
  const credentials = ctx.get('credentials')
  if (credentials === undefined) throw new SyncError('no-credentials', '当前 profile 没有凭据服务，无法读取 API Key')
  const localFiles = await readProfileFiles(profileDir())
  const refs = apiKeyEnvNames(localFiles['cordis.patch.yml'] ?? '')
  if (refs.length === 0) {
    throw new SyncError('no-vault-keys', '当前 cordis.patch.yml 没有 apiKeyEnv 引用的 API Key 可导出')
  }
  if (typeof credentials.resolve !== 'function') {
    throw new SyncError('no-credentials', '当前凭据服务不支持读取 API Key')
  }
  const exported = {}
  const skipped = []
  for (const ref of refs) {
    let value = ''
    try {
      const hit = await credentials.resolve(ref)
      // Only keys stored in the local credential file are packed: an
      // environment-only secret stays on the machine that supplied it.
      if (hit && typeof hit.value === 'string' && hit.source === 'file') value = hit.value
    } catch {
      value = ''
    }
    if (value !== '') exported[ref] = value
    else skipped.push(ref)
  }
  if (Object.keys(exported).length === 0) {
    throw new SyncError('no-vault-keys', `配置引用的 API Key 都没有保存在本机凭据库（环境变量或未设置：${refs.join(', ')}）`)
  }
  const envelope = vaultEnvelope(passphrase, exported)
  const content = `${JSON.stringify(envelope, null, 2)}\n`
  const stamp = new Date().toLocaleDateString('sv-SE')
  return {
    ok: true,
    filename: `dsh-profile-sync-keys-${stamp}.json`,
    content,
    refs: Object.keys(exported),
    skipped,
    bytes: Buffer.byteLength(content, 'utf8'),
  }
}

function decryptVaultContent(content, passphrase) {
  try {
    const envelope = JSON.parse(String(content ?? ''))
    if (
      envelope === null ||
      typeof envelope !== 'object' ||
      Array.isArray(envelope) ||
      envelope.format !== VAULT_FORMAT ||
      envelope.version !== VAULT_VERSION ||
      envelope.cipher !== 'aes-256-gcm' ||
      envelope.kdf?.name !== 'scrypt' ||
      envelope.kdf.N !== VAULT_SCRYPT.N ||
      envelope.kdf.r !== VAULT_SCRYPT.r ||
      envelope.kdf.p !== VAULT_SCRYPT.p
    ) {
      throw new Error('shape')
    }
    const b64 = /^[A-Za-z0-9_-]+$/
    const saltText = String(envelope.kdf.salt ?? '')
    const ivText = String(envelope.iv ?? '')
    const tagText = String(envelope.tag ?? '')
    const dataText = String(envelope.data ?? '')
    if (![saltText, ivText, tagText, dataText].every((value) => b64.test(value))) throw new Error('encoding')
    if (dataText.length > 1024 * 1024) throw new Error('too large')
    const salt = Buffer.from(saltText, 'base64url')
    const iv = Buffer.from(ivText, 'base64url')
    const tag = Buffer.from(tagText, 'base64url')
    if (salt.length < 16 || salt.length > 64 || iv.length !== 12 || tag.length !== 16) throw new Error('sizes')
    const decipher = createDecipheriv('aes-256-gcm', vaultKey(passphrase, salt), iv)
    decipher.setAAD(VAULT_AAD)
    decipher.setAuthTag(tag)
    const plaintext = Buffer.concat([decipher.update(Buffer.from(dataText, 'base64url')), decipher.final()])
    const parsed = JSON.parse(plaintext.toString('utf8'))
    if (parsed?.version !== 1 || parsed.refs === null || typeof parsed.refs !== 'object' || Array.isArray(parsed.refs)) {
      throw new Error('payload')
    }
    const entries = Object.entries(parsed.refs)
    if (entries.length === 0 || entries.length > 200) throw new Error('count')
    for (const [name, value] of entries) {
      if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) throw new Error('ref name')
      if (typeof value !== 'string' || value === '' || value.length > 16384 || /[\r\n\0]/.test(value)) throw new Error('ref value')
    }
    return parsed.refs
  } catch {
    throw new SyncError('vault-invalid', '凭据文件无效、已损坏，或口令不正确')
  }
}

/**
 * Preview or apply an encrypted API-key vault. Values never leave the host;
 * a preview lists only names and whether this machine already has that key.
 */
async function importCredentialVault(ctx, { content, passphrase, apply = false, overwrite = false } = {}) {
  const credentials = ctx.get('credentials')
  if (credentials === undefined) throw new SyncError('no-credentials', '当前 profile 没有凭据服务，无法导入 API Key')
  if (typeof passphrase !== 'string' || passphrase === '') {
    throw new SyncError('vault-passphrase-required', '请输入导出时设置的口令')
  }
  const refs = decryptVaultContent(content, passphrase)
  const entries = []
  for (const name of Object.keys(refs)) {
    let exists = false
    try {
      if (typeof credentials.describe === 'function') {
        exists = (await credentials.describe(name))?.configured === true
      } else if (typeof credentials.resolve === 'function') {
        const hit = await credentials.resolve(name)
        exists = typeof hit?.value === 'string' && hit.value !== ''
      }
    } catch {
      exists = false
    }
    entries.push({ name, exists })
  }
  const conflicts = entries.filter((entry) => entry.exists).map((entry) => entry.name)
  if (apply !== true) return { ok: true, refs: entries, conflicts, needsOverwrite: conflicts.length > 0 }
  if (conflicts.length > 0 && overwrite !== true) {
    throw new SyncError('vault-conflict', `本机已有同名 API Key：${conflicts.join(', ')}；确认覆盖后再导入`, { conflicts })
  }
  if (typeof credentials.set !== 'function') {
    throw new SyncError('no-credentials', '当前凭据服务不支持写入 API Key')
  }
  const imported = []
  const overwritten = []
  for (const entry of entries) {
    await credentials.set(entry.name, refs[entry.name])
    if (entry.exists) overwritten.push(entry.name)
    else imported.push(entry.name)
  }
  return { ok: true, imported, overwritten, refs: entries.map((entry) => entry.name) }
}

// ── account + namespace ──────────────────────────────────────────────────────

/** The signed-in DeepSeek account, when the profile has the account service. */
async function accountOf(ctx) {
  const account = ctx.get('deepseekAccount')
  if (account === undefined) return { available: false, signedIn: false, userId: '', name: '' }
  let state
  try {
    state = await account.getState()
  } catch {
    state = undefined
  }
  let userId = ''
  try {
    const session = await account.getPlatformSession?.()
    if (typeof session?.userId === 'string') userId = session.userId
  } catch {
    userId = ''
  }
  const signedIn = state?.signedIn === true || state?.signed_in === true || state?.status === 'signed-in' || userId !== ''
  return {
    available: true,
    signedIn,
    userId,
    name: typeof state?.profile?.name === 'string' ? state.profile.name : '',
  }
}

/** The namespace id: a hash of the account id and the sync key (never the key). */
function namespaceFor(accountId, syncKey) {
  return hashText(`dsh-profile-sync:v1:${accountId}:${syncKey}`).slice(0, 40)
}

// ── remote calls ─────────────────────────────────────────────────────────────

async function callRemote({ settings, accountId, syncKey, endpoint, method = 'GET', body, timeoutMs = REQUEST_TIMEOUT_MS }) {
  if (settings.serverUrl === '') throw new SyncError('not-configured', '还没有填写同步服务地址')
  if (syncKey === '') throw new SyncError('no-key', '还没有设置同步密钥')
  const base = settings.serverUrl.replace(/\/+$/, '')
  let url
  try {
    url = new URL(`${base}${endpoint}`)
  } catch {
    throw new SyncError('invalid-url', '同步服务地址不是合法的 URL（需要 http:// 或 https://）')
  }
  url.searchParams.set('account', accountId === '' ? 'unbound' : accountId)
  url.searchParams.set('ns', namespaceFor(accountId === '' ? 'unbound' : accountId, syncKey))
  let response
  try {
    response = await fetch(url, {
      method,
      headers: {
        authorization: `Bearer ${syncKey}`,
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(timeoutMs),
    })
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error)
    throw new SyncError('unreachable', `连不上同步服务：${reason}`)
  }
  const text = await response.text()
  let payload
  try {
    payload = text === '' ? {} : JSON.parse(text)
  } catch {
    throw new SyncError('bad-response', `同步服务返回了非 JSON 内容（HTTP ${response.status}）`)
  }
  if (!response.ok || payload?.ok === false) {
    const code = payload?.error?.code ?? `http-${response.status}`
    const message = payload?.error?.message ?? `同步服务返回 HTTP ${response.status}`
    const details = { ...(payload?.error ?? {}) }
    delete details.code
    delete details.message
    if (payload?.revision !== undefined) details.revision = payload.revision
    if (code === 'conflict') {
      throw new SyncError('conflict', '远端快照在你操作期间被另一台设备更新了，请先重新检查状态', {
        ...details,
        revision: details.revision ?? payload?.revision,
      })
    }
    throw new SyncError(code, message, details)
  }
  return payload
}

// ── shared context resolution ────────────────────────────────────────────────

async function contextOf(ctx) {
  const settings = await readSettings()
  const syncKey = await readSyncKey(ctx)
  const account = await accountOf(ctx)
  const accountId = account.userId === '' ? 'unbound' : account.userId
  return { settings, syncKey, account, accountId, namespace: namespaceFor(accountId, syncKey) }
}

async function localSnapshot(context) {
  return buildSnapshot({
    profileDir: profileDir(),
    profile: profileName(),
    device: { id: context.settings.deviceId, name: context.settings.deviceName, platform: process.platform },
  })
}

// ── operations ───────────────────────────────────────────────────────────────

/** Everything both surfaces need, with no writes. */
async function readStatus(ctx) {
  const context = await contextOf(ctx)
  const mode = resolveMode(context.settings)
  const localFiles = await readProfileFiles(profileDir())
  const snapshot = await localSnapshot(context)
  const state = stateForNamespace(await readSyncState(), context.namespace)

  let remote = null
  let remoteError = null
  // File mode never talks to the sync service: skipping the probe keeps the
  // panel instant even when an old service URL is still saved.
  if (mode !== 'file' && context.settings.serverUrl !== '' && context.syncKey !== '') {
    try {
      const answer = await callRemote({
        settings: context.settings,
        accountId: context.accountId,
        syncKey: context.syncKey,
        endpoint: '/v1/status',
        timeoutMs: STATUS_PROBE_TIMEOUT_MS,
      })
      remote = answer.snapshot ?? null
    } catch (error) {
      remoteError = { code: error.code ?? 'unknown', message: error.message }
    }
  }

  const syncState = syncStateOf({
    localDigest: snapshot.digest,
    lastDigest: state.digest,
    lastRevision: state.revision,
    remoteRevision: remote?.revision,
    remoteExists: remote !== null,
    remoteMatchesLocal: remote === null ? false : remoteMatchesFiles(remote, localFiles),
    remoteMatchesLast: remote === null ? false : remoteMatchesLastSync(remote, state),
  })
  const inventory = await buildInventory(ctx, context, localFiles, snapshot)

  return {
    configured: context.settings.serverUrl !== '' && context.syncKey !== '',
    mode,
    modeStored: context.settings.mode,
    profile: profileName(),
    profileDir: profileDir(),
    account: context.account,
    namespace: context.namespace,
    settings: {
      serverUrl: context.settings.serverUrl,
      deviceName: context.settings.deviceName,
      hasKey: context.syncKey !== '',
    },
    local: {
      digest: snapshot.digest,
      files: Object.fromEntries(SYNCED_FILES.map((name) => [name, filesEntry(localFiles[name])])),
      bundles: snapshot.bundles.length,
    },
    remote: remote === null ? null : remote,
    remoteError,
    lastSync: state.revision === undefined ? null : state,
    state: syncState,
    backups: await listBackups(join(stateDir(), 'backups')),
    inventory,
    requiresForce: syncState === 'never-synced' || syncState === 'diverged' || syncState === 'local-ahead',
  }
}

function filesEntry(text) {
  if (text === null || text === undefined) return null
  return { sha256: hashText(text), size: Buffer.byteLength(text, 'utf8') }
}

// ── mobility inventory (read-only, counts only — never secret values) ───────

const INVENTORY_MAX_FILES = 20000

/** Bounded recursive file count/size for one data directory. */
async function directoryStats(root, maxFiles = INVENTORY_MAX_FILES) {
  const result = { exists: false, files: 0, bytes: 0, truncated: false }
  try {
    result.exists = (await stat(root)).isDirectory()
  } catch {
    return result
  }
  if (!result.exists) return result
  const stack = [root]
  while (stack.length > 0 && result.files < maxFiles) {
    const dir = stack.pop()
    let entries
    try {
      entries = await readdir(dir, { withFileTypes: true })
    } catch {
      continue
    }
    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue
      const full = join(dir, entry.name)
      if (entry.isDirectory()) {
        stack.push(full)
      } else if (entry.isFile()) {
        try {
          result.bytes += (await stat(full)).size
        } catch {
          // A file removed mid-scan does not invalidate the inventory.
        }
        result.files += 1
        if (result.files >= maxFiles) {
          result.truncated = true
          break
        }
      }
    }
  }
  return result
}

async function readJsonFile(path) {
  try {
    return JSON.parse(await readFile(path, 'utf8'))
  } catch {
    return null
  }
}

/** Which profile dependencies can be reinstalled automatically elsewhere. */
function pluginPortability(packageText) {
  const dependencies = bundlesOf(packageText).dependencies
  const auto = []
  const manual = []
  for (const [name, rawSpec] of Object.entries(dependencies)) {
    const spec = typeof rawSpec === 'string' ? rawSpec.trim() : ''
    const local = /^(link:|file:|workspace:)/.test(spec)
    const valid = PACKAGE_NAME.test(name)
    const registry = REGISTRY_SPEC.test(spec)
    if (valid && !local && registry) {
      auto.push({ name, spec })
    } else {
      const reason = !valid
        ? 'invalid-name'
        : local
          ? 'local-path'
          : /^(git|github:|https?:|ssh:)/i.test(spec)
            ? 'git-or-url'
            : 'non-registry'
      manual.push({ name, reason })
    }
  }
  return { auto, manual }
}

/**
 * What each export tier really carries on this machine, plus a read-only
 * marker of valuable data that stays local. Contains names, counts and sizes
 * only — never credential values, file contents or absolute paths.
 */
async function buildInventory(ctx, context, localFiles, snapshot) {
  const packageText = localFiles['package.json'] ?? ''
  const patchText = localFiles['cordis.patch.yml'] ?? ''
  const portability = pluginPortability(packageText)
  const bundles = Array.isArray(snapshot.bundles) ? snapshot.bundles : []
  const builtinBundles = bundles.filter((bundle) => typeof bundle?.name === 'string' && bundle.name.startsWith('@deepseek-ai/')).length
  const apiRefs = apiKeyEnvNames(patchText)
  const jsExpressions = (patchText.match(/!!js\b/g) ?? []).length
  const bytesOf = (text) => (typeof text === 'string' ? Buffer.byteLength(text, 'utf8') : 0)
  const tierFiles = (names) => {
    const files = names
      .filter((name) => typeof localFiles[name] === 'string')
      .map((name) => ({ name, bytes: bytesOf(localFiles[name]) }))
    return { files, bytes: files.reduce((sum, file) => sum + file.bytes, 0) }
  }
  const fullFiles = tierFiles(SYNCED_FILES)
  const teamFiles = tierFiles(['package.json', 'pnpm-workspace.yaml'])
  const publicBundles = bundles.filter((bundle) => typeof bundle?.name === 'string' && bundle.name !== '' && !bundle.name.startsWith('@deepseek-ai/'))
  const publicRegistry = publicBundles.filter((bundle) => isRegistryVersion(bundle.version)).length

  let credentialBytes = 0
  try {
    credentialBytes = (await stat(join(dshHome(), '.credentials.yaml'))).size
  } catch {
    credentialBytes = 0
  }
  let recordCount = null
  try {
    const credentials = ctx.get('credentials')
    if (credentials && typeof credentials.listRecords === 'function') recordCount = (await credentials.listRecords()).length
  } catch {
    recordCount = null
  }

  const sessions = await directoryStats(join(dshHome(), 'sessions'))
  const attachments = await directoryStats(join(dshHome(), 'attachments'))
  const rewind = await directoryStats(join(dshHome(), 'rewind-snapshots'))
  const storages = await directoryStats(join(dshHome(), 'storages'))
  const mnemonDir = join(dirname(dshHome()), '.mnemon')
  const memory = await directoryStats(mnemonDir)
  let memoryDocs = 0
  if (memory.exists) {
    for (const sub of ['documents/active', 'documents/archived']) {
      try {
        memoryDocs += (await readdir(join(mnemonDir, ...sub.split('/')))).filter((name) => name.endsWith('.md')).length
      } catch {
        // Optional third-party store; absent subdirectories are normal.
      }
    }
  }

  const workspace = await readJsonFile(join(dshHome(), 'storages', 'workspace.json'))
  const workspaceRows = workspace?.tables?.workspaces
  const schedule = await readJsonFile(join(dshHome(), 'storages', 'schedule.json'))
  const taskRows = schedule?.tables?.tasks
  const workspaceGlobal = workspace?.global && typeof workspace.global === 'object' ? workspace.global : {}
  let workspaceBytes = 0
  try {
    workspaceBytes = (await stat(join(dshHome(), 'storages', 'workspace.json'))).size
  } catch {
    workspaceBytes = 0
  }
  let scheduleBytes = 0
  try {
    scheduleBytes = (await stat(join(dshHome(), 'storages', 'schedule.json'))).size
  } catch {
    scheduleBytes = 0
  }

  return {
    generatedAt: new Date().toISOString(),
    profile: profileName(),
    tiers: {
      full: {
        ...fullFiles,
        bundles: bundles.length,
        plugins: { autoInstallable: portability.auto.length, manual: portability.manual.length, builtin: builtinBundles },
        apiKeyRefs: apiRefs.length,
        jsExpressions,
        hasPatch: typeof localFiles['cordis.patch.yml'] === 'string',
      },
      team: {
        ...teamFiles,
        bundles: bundles.length,
        includesPatch: false,
        strippedDevice: true,
      },
      public: {
        plugins: publicBundles.length,
        registry: publicRegistry,
        nonRegistry: publicBundles.length - publicRegistry,
        includesBuiltin: false,
      },
    },
    portability: {
      dependencies: Object.keys(bundlesOf(packageText).dependencies).length,
      autoInstallable: portability.auto.length,
      manual: portability.manual,
      apiKeyEnv: apiRefs,
    },
    excluded: {
      credentials: { bytes: credentialBytes, records: recordCount, referencedKeys: apiRefs.length },
      sessions: { exists: sessions.exists, files: sessions.files, bytes: sessions.bytes, truncated: sessions.truncated },
      attachments: { exists: attachments.exists, files: attachments.files, bytes: attachments.bytes, truncated: attachments.truncated },
      workspace: {
        bytes: workspaceBytes,
        projects: workspaceRows && typeof workspaceRows === 'object' ? Object.keys(workspaceRows).length : 0,
        archived: Array.isArray(workspaceGlobal.archivedSessionIds) ? workspaceGlobal.archivedSessionIds.length : 0,
        pinned: Array.isArray(workspaceGlobal.pinnedSessionIds) ? workspaceGlobal.pinnedSessionIds.length : 0,
      },
      rewind: { exists: rewind.exists, files: rewind.files, bytes: rewind.bytes, truncated: rewind.truncated },
      memory: { exists: memory.exists, files: memory.files, bytes: memory.bytes, docs: memoryDocs, truncated: memory.truncated },
      schedules: { bytes: scheduleBytes, tasks: taskRows && typeof taskRows === 'object' ? Object.keys(taskRows).length : 0 },
      storages: { bytes: storages.bytes, files: storages.files },
    },
  }
}

/** Strip anything that could break out of a prompt line or a list item. */
function safeText(value, limit = 120) {
  return String(value ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/[`|]/g, '')
    .trim()
    .slice(0, limit)
}

/**
 * Profile dependencies the remote manifest declares and this machine lacks.
 *
 * A snapshot is untrusted input: a dependency spec is only auto-installable
 * when it is a plain registry version. `link:`/`file:` names a directory on the
 * source machine, and a git URL, tarball or path would fetch and build code
 * from wherever the snapshot says, so those are handed to the user instead.
 */
function dependencyPlan({ remoteText, localText }) {
  const remoteDeps = bundlesOf(remoteText).dependencies
  const localDeps = bundlesOf(localText).dependencies
  const missing = []
  for (const [name, spec] of Object.entries(remoteDeps)) {
    if (name in localDeps) continue
    const specText = typeof spec === 'string' ? spec : ''
    const validName = PACKAGE_NAME.test(name)
    const local = /^(link:|file:|workspace:)/.test(specText)
    const registry = specText === '' || REGISTRY_SPEC.test(specText)
    missing.push({
      name,
      spec: specText,
      localInstall: local,
      installable: validName && registry && !local,
      ...(validName && registry && !local ? {} : {
        reason: !validName
          ? '包名不合法，已跳过'
          : local
            ? '本地目录插件，源码在另一台机器上'
            : '不是 registry 版本（git / 压缩包 / 路径），不会自动安装',
      }),
    })
  }
  return missing
}

/**
 * A prompt the user can copy into a DSH conversation when some plugins cannot
 * be installed automatically.
 *
 * Every name, spec and reason is sanitized first: the text is generated from an
 * untrusted snapshot and is meant to be pasted into an AI conversation, so a
 * crafted package name must not be able to smuggle instructions into it.
 */
function manualInstallPrompt({ profile, entries }) {
  if (!Array.isArray(entries) || entries.length === 0) return ''
  const items = entries.map((entry, index) => {
    const name = safeText(entry.name, 120)
    const spec = safeText(entry.spec, 60)
    const target = entry.localInstall === true ? name : `${name}${spec === '' ? '' : `@${spec}`}`
    const reason = entry.reason === undefined ? undefined : safeText(entry.reason, 160)
    return `${index + 1}. ${target}${reason === undefined ? '' : `\n   原因：${reason}`}`
  })
  return [
    `在这个 DSH profile（${safeText(profile, 40)}）里，请帮我安装下面这些插件，装完提醒我重启 DSH。`,
    '',
    ...items,
    '',
    '做法建议：',
    '- 能装 registry 版本的，用 plugin_manager 工具（install_bundle，target 就是上面的 name@version）；',
    '- 标了「本地目录插件」的无法从远端装，先问我把源码目录放到哪，再用 Plugins → Add plugin 指向它；',
    '- 全部装完后核对 profile 的 package.json 里 dsh.profile.bundles 是否包含这些插件，然后重启 DSH。',
  ].join('\n')
}

/** Upload this machine's profile. */
async function pushProfile(ctx, { force = false } = {}) {
  const context = await contextOf(ctx)
  const snapshot = await localSnapshot(context)
  if (
    snapshot.files['package.json'] === undefined ||
    Object.keys(snapshot.files).length === 0
  ) {
    throw new SyncError('empty-profile', '当前 profile 没有可同步的配置文件（package.json 不存在），无法推送。')
  }
  const state = stateForNamespace(await readSyncState(), context.namespace)

  const remoteStatus = await callRemote({
    settings: context.settings,
    accountId: context.accountId,
    syncKey: context.syncKey,
    endpoint: '/v1/status',
  })
  const remoteRevision = remoteStatus.exists ? remoteStatus.snapshot.revision : 0

  if (!force && remoteStatus.exists) {
    if (state.revision === undefined) {
      throw new SyncError(
        'confirmation-required',
        '远端已有一份快照，而这台机器从未同步过；推送会用本地配置覆盖它。',
        { remoteRevision, localDigest: snapshot.digest, state: 'never-synced' },
      )
    }
    if (state.revision !== remoteRevision) {
      const localChanged = state.digest !== snapshot.digest
      throw new SyncError('remote-changed', '远端快照比这台机器上的记录更新，请先拉取或检查状态。', {
        remoteRevision,
        lastRevision: state.revision,
        state: localChanged ? 'diverged' : 'remote-ahead',
      })
    }
  }

  const answer = await callRemote({
    settings: context.settings,
    accountId: context.accountId,
    syncKey: context.syncKey,
    endpoint: '/v1/snapshot',
    method: 'PUT',
    body: { baseRevision: remoteRevision, snapshot },
  })

  await writeSyncState({
    revision: answer.revision,
    digest: snapshot.digest,
    files: Object.fromEntries(Object.entries(snapshot.files).map(([name, entry]) => [name, entry.sha256])),
    namespace: context.namespace,
    direction: 'push',
  })
  return {
    ok: true,
    revision: answer.revision,
    digest: snapshot.digest,
    files: Object.keys(snapshot.files),
    bundles: snapshot.bundles.length,
  }
}

/** Fetch the remote snapshot and describe what applying it would change. */
/**
 * Everything about the local profile an incoming snapshot would touch: which
 * files differ, which side moved them, and which plugins are missing.
 */
async function previewAgainstLocal(ctx, snapshot) {
  const context = await contextOf(ctx)
  const localFiles = await readProfileFiles(profileDir())
  const localDigest = digestOf(localFiles)
  const state = stateForNamespace(await readSyncState(), context.namespace)
  const ignored = Object.keys(snapshot?.files ?? {}).filter((name) => !SYNCED_FILES.includes(name))
  const safeFiles = Object.fromEntries(
    Object.entries(snapshot?.files ?? {}).filter(([name]) => SYNCED_FILES.includes(name)),
  )
  const safeSnapshot = { ...snapshot, files: safeFiles }
  const diff = diffAgainst(safeSnapshot, localFiles)

  // Per-file attribution: which side moved each file since the last sync, and
  // a compact diff for everything applying would rewrite.
  const rows = classifyFiles({ localFiles, snapshot: safeSnapshot, lastHashes: state.files })
  const diffs = {}
  for (const row of rows) {
    if (row.status === 'same') continue
    diffs[row.name] = unifiedDiff(localFiles[row.name] ?? '', safeFiles[row.name]?.content ?? '')
  }

  const missing = dependencyPlan({
    remoteText: safeFiles['package.json']?.content,
    localText: localFiles['package.json'],
  })

  return {
    state,
    localDigest,
    diff,
    rows,
    diffs,
    missing,
    ignored,
    remoteMatchesLocal: Object.keys(safeFiles).length > 0 &&
      Object.entries(safeFiles).every(
        ([name, entry]) =>
          typeof localFiles[name] === 'string' &&
          (typeof entry?.content === 'string' ? localFiles[name] === entry.content : false),
      ),
    remoteMatchesLast:
      state.files === undefined
        ? true
        : Object.keys(safeFiles).length > 0 &&
          Object.entries(safeFiles).every(([name, entry]) => {
            const sha = typeof entry?.sha256 === 'string' ? entry.sha256 : hashText(String(entry?.content ?? ''))
            return state.files[name] === sha
          }),
    requiredEnv: apiKeyEnvNames(safeFiles['cordis.patch.yml']?.content),
    manualPrompt: manualInstallPrompt({ profile: profileName(), entries: missing }),
    local: {
      digest: localDigest,
      files: Object.fromEntries(SYNCED_FILES.map((name) => [name, filesEntry(localFiles[name])])),
    },
  }
}

/** The panel-facing description of one snapshot (no file contents). */
function snapshotMeta(snapshot) {
  return {
    digest: snapshot.digest,
    updatedAt: snapshot.createdAt,
    device: snapshot.device,
    profile: snapshot.profile,
    files: Object.fromEntries(
      Object.entries(snapshot.files ?? {}).map(([name, entry]) => [name, { sha256: entry.sha256, size: entry.size }]),
    ),
    bundles: Array.isArray(snapshot.bundles) ? snapshot.bundles : [],
  }
}

/** Fetch the remote snapshot and describe what applying it would change. */
async function previewRemote(ctx) {
  const context = await contextOf(ctx)
  const answer = await callRemote({
    settings: context.settings,
    accountId: context.accountId,
    syncKey: context.syncKey,
    endpoint: '/v1/snapshot',
  })
  const base = await previewAgainstLocal(ctx, answer.snapshot)
  const syncState = syncStateOf({
    localDigest: base.localDigest,
    lastDigest: base.state.digest,
    lastRevision: base.state.revision,
    remoteRevision: answer.revision,
    remoteExists: true,
    remoteMatchesLocal: base.remoteMatchesLocal,
    remoteMatchesLast: base.remoteMatchesLast,
  })
  const visibleRows = base.rows.filter((row) => row.status !== 'removed')
  const visibleDiffs = Object.fromEntries(
    Object.entries(base.diffs).filter(([name]) => visibleRows.some((row) => row.name === name)),
  )
  const localChanged = base.state.digest === undefined || base.localDigest !== base.state.digest
  return {
    source: 'remote',
    remote: { revision: answer.revision, ...snapshotMeta(answer.snapshot) },
    local: base.local,
    diff: { changed: base.diff.changed, added: base.diff.added, removed: [] },
    files: visibleRows,
    diffs: visibleDiffs,
    missing: base.missing,
    ignored: base.ignored,
    manualPrompt: base.manualPrompt,
    requiredEnv: base.requiredEnv,
    state: syncState,
    requiresForce: syncState === 'never-synced' || syncState === 'diverged' || syncState === 'local-ahead' || localChanged,
    snapshot: answer.snapshot,
  }
}

/**
 * Describe what importing one exported file would change.
 *
 * A `public` tier file carries only a plugin list (names and versions): there
 * is nothing to overwrite, so the preview is a list of missing plugins and the
 * import installs them.
 */
async function previewFile(ctx, content, fileName) {
  const parsed = parseSnapshotFile(content)
  if (parsed.problem !== undefined) throw new SyncError('bad-file', parsed.problem)
  const name = typeof fileName === 'string' ? fileName : ''

  if (parsed.kind === 'plugin-list') {
    const localFiles = await readProfileFiles(profileDir())
    const localFilesInfo = {
      digest: digestOf(localFiles),
      files: Object.fromEntries(SYNCED_FILES.map((file) => [file, filesEntry(localFiles[file])])),
    }
    const registryDeps = {}
    const nonRegistry = []
    const localBundles = bundlesOf(localFiles['package.json'])
    const localDeps = localBundles.dependencies
    const localSelected = new Set(localBundles.selected)
    for (const plugin of parsed.plugins) {
      // Built-in DSH bundles ship with DSH itself; never try to install them,
      // even if an old list recorded a version for one.
      if (plugin.name.startsWith('@deepseek-ai/')) continue
      if (plugin.version !== null && plugin.version !== undefined) {
        registryDeps[plugin.name] = plugin.version
      } else if (!(plugin.name in localDeps) && !localSelected.has(plugin.name)) {
        nonRegistry.push({
          name: plugin.name,
          spec: '',
          localInstall: false,
          installable: false,
          reason: '非 registry 版本，不自动安装',
        })
      }
    }
    const remoteText = JSON.stringify({ dependencies: registryDeps })
    const missing = [
      ...dependencyPlan({ remoteText, localText: localFiles['package.json'] }),
      ...nonRegistry,
    ]
    return {
      source: 'file',
      kind: 'plugin-list',
      tier: 'public',
      file: {
        name,
        tier: 'public',
        exportedAt: parsed.exportedAt,
        plugins: parsed.plugins,
        ignored: [],
      },
      local: localFilesInfo,
      diff: { changed: [], added: [], removed: [] },
      files: [],
      diffs: {},
      missing,
      requiredEnv: [],
      manualPrompt: manualInstallPrompt({ profile: profileName(), entries: missing }),
      state: missing.length === 0 ? 'in-sync' : 'never-synced',
      requiresForce: missing.length > 0,
    }
  }

  const base = await previewAgainstLocal(ctx, parsed.snapshot)
  // Applying a snapshot never deletes local files it does not carry (a team
  // share omits cordis.patch.yml), so only files it would actually write make
  // the import differ. Comparing whole digests would always report a change
  // for a team-tier file whenever the local patch layer exists.
  const identical = base.rows.every((row) => row.status === 'same' || row.status === 'removed')
  const visibleRows = base.rows.filter((row) => row.status !== 'removed')
  const visibleDiffs = Object.fromEntries(
    Object.entries(base.diffs).filter(([name]) => visibleRows.some((row) => row.name === name)),
  )
  return {
    source: 'file',
    kind: 'snapshot',
    file: {
      name,
      ...snapshotMeta(parsed.snapshot),
      ignored: parsed.ignored,
      tier: parsed.tier,
    },
    local: base.local,
    diff: { changed: base.diff.changed, added: base.diff.added, removed: [] },
    files: visibleRows,
    diffs: visibleDiffs,
    missing: base.missing,
    ignored: [...base.ignored, ...parsed.ignored],
    manualPrompt: base.manualPrompt,
    requiredEnv: base.requiredEnv,
    state: identical ? 'in-sync' : 'never-synced',
    requiresForce: !identical,
    requiresAck: parsed.snapshot.files?.['cordis.patch.yml'] !== undefined,
    hasPatch: parsed.snapshot.files?.['cordis.patch.yml'] !== undefined,
    snapshot: parsed.snapshot,
  }
}

/**
 * Install the missing profile dependencies that are safe to install
 * automatically, and report the rest with a reason.
 * @param {import('@deepseek-ai/cordis').Context} ctx
 * @param {Array<{name: string, spec?: string, installable?: boolean, localInstall?: boolean, reason?: string}>} missing
 * @returns {Promise<{installed: Array<object>, failed: Array<object>}>}
 */
async function installMissingPlugins(ctx, missing) {
  const installed = []
  const failed = []
  for (const entry of missing) {
    if (entry.installable !== true) {
      failed.push({
        name: entry.name,
        spec: entry.spec,
        localInstall: entry.localInstall === true,
        message: entry.reason ?? '这个依赖不会自动安装',
      })
      continue
    }
    const manager = ctx.get('pluginManager')
    if (manager === undefined) {
      failed.push({ name: entry.name, spec: entry.spec, message: '当前 profile 没有插件管理服务，需要手动安装' })
      continue
    }
    const target = entry.spec === '' ? entry.name : `${entry.name}@${entry.spec}`
    try {
      const result = await manager.installBundle(target, { enabled: true })
      installed.push({ name: entry.name, spec: target, application: result?.application ?? 'unknown' })
    } catch (error) {
      failed.push({
        name: entry.name,
        spec: entry.spec,
        message: error instanceof Error ? error.message : String(error),
      })
    }
  }
  return { installed, failed }
}

/** Build the copy-ready install prompt for a list of failures. */
function promptForFailures(failed) {
  return manualInstallPrompt({
    profile: profileName(),
    entries: failed.map((entry) => ({
      name: entry.name,
      spec: entry.spec,
      localInstall: entry.localInstall === true,
      reason: entry.message,
    })),
  })
}

/** Back up, write, and install what the snapshot needs. */
async function writeSnapshotToProfile(ctx, { snapshot, missing }) {
  const backupPath = await backupProfileFiles(profileDir(), join(stateDir(), 'backups'))
  const written = await applySnapshot({ profileDir: profileDir(), snapshot })

  const { installed, failed } = await installMissingPlugins(ctx, missing)

  // Installing can append to the bundle selection or rewrite dependency specs;
  // write the snapshot's manifest once more so the file matches the source
  // machine exactly.
  if (written.written.includes('package.json')) {
    await applySnapshot({ profileDir: profileDir(), snapshot: { files: { 'package.json': snapshot.files['package.json'] } } })
  }

  const after = await readProfileFiles(profileDir())
  const digest = digestOf(after)
  const restartReason =
    installed.length > 0 ? 'plugins-installed' : written.written.includes('package.json') ? 'manifest-changed' : null
  return {
    digest,
    hashes: hashesOf(after),
    backupPath,
    written: written.written,
    unchanged: written.unchanged ?? [],
    missingLocally: written.removed,
    installed,
    failed,
    requiredEnv: apiKeyEnvNames(snapshot.files?.['cordis.patch.yml']?.content),
    manualPrompt: promptForFailures(failed),
    restartRequired: restartReason !== null,
    restartReason,
  }
}

/** Apply the remote snapshot. */
async function applyRemote(ctx, { force = false, expectedLocalDigest, expectedRemoteRevision } = {}) {
  const preview = await previewRemote(ctx)
  if (typeof expectedRemoteRevision === 'number' && expectedRemoteRevision !== preview.remote.revision) {
    throw new SyncError('stale-preview', '远端快照在你预览之后又更新了，请重新预览再应用。', {
      remoteRevision: preview.remote.revision,
    })
  }
  if (typeof expectedLocalDigest === 'string' && expectedLocalDigest !== preview.local.digest) {
    throw new SyncError('stale-preview', '本地配置在预览之后发生了变化，请重新预览再应用。', { expectedLocalDigest })
  }
  if (!force && preview.requiresForce) {
    throw new SyncError(
      'confirmation-required',
      preview.state === 'local-ahead'
        ? '本机有尚未同步的改动，应用远端会覆盖它们（会先自动备份）。只想上传本机请点「推送本机」。'
        : preview.state === 'never-synced'
          ? '这台机器从未同步过，应用远端快照会覆盖本地配置（会先自动备份）。'
          : '本地和远端都改过，直接应用会丢掉本地改动（会先自动备份）。',
      { state: preview.state, diff: preview.diff },
    )
  }
  const result = await writeSnapshotToProfile(ctx, { snapshot: preview.snapshot, missing: preview.missing })
  const context = await contextOf(ctx)
  await writeSyncState({
    revision: preview.remote.revision,
    digest: result.digest,
    files: result.hashes,
    namespace: context.namespace,
    direction: 'pull',
  })
  return { ok: true, revision: preview.remote.revision, ...result }
}

/** Import one exported file (a friend's config, or a copy taken elsewhere). */
async function importFile(ctx, { content, fileName, apply = false, force = false, acknowledgeRisk = false, expectedLocalDigest } = {}) {
  const preview = await previewFile(ctx, content, fileName)
  if (apply !== true) {
    delete preview.snapshot
    return preview
  }
  if (typeof expectedLocalDigest === 'string' && expectedLocalDigest !== preview.local.digest) {
    throw new SyncError('stale-preview', '本地配置在预览之后发生了变化，请重新预览再导入。', { expectedLocalDigest })
  }
  if (preview.kind === 'snapshot' && preview.requiresAck === true && acknowledgeRisk !== true) {
    throw new SyncError('risk-unacknowledged', '这份完整迁移文件带有 cordis.patch.yml（可能含启动时执行的 !!js），需要先确认风险再导入。', {
      state: preview.state,
    })
  }
  if (!force && preview.requiresForce) {
    throw new SyncError(
      'confirmation-required',
      preview.kind === 'plugin-list'
        ? '导入会安装这份公开清单里缺少的插件（先备份当前配置）。'
        : '导入会覆盖本地配置（会先自动备份）。',
      { state: preview.state },
    )
  }
  if (preview.kind === 'plugin-list') {
    // The public tier carries no files: importing only installs the plugins
    // named in the list, it never writes the snapshot's configuration files.
    // Installing still changes the profile manifest through the plugin
    // manager, so back the profile up first.
    const backupPath = await backupProfileFiles(profileDir(), join(stateDir(), 'backups'))
    const { installed, failed } = await installMissingPlugins(ctx, preview.missing)
    return {
      ok: true,
      kind: 'plugin-list',
      tier: 'public',
      importedFrom: preview.file.name,
      backupPath,
      installed,
      failed,
      requiredEnv: [],
      manualPrompt: promptForFailures(failed),
      restartRequired: installed.length > 0,
      restartReason: installed.length > 0 ? 'plugins-installed' : null,
    }
  }
  const result = await writeSnapshotToProfile(ctx, { snapshot: preview.snapshot, missing: preview.missing })
  return { ok: true, importedFrom: preview.file.name, ...result }
}

/**
 * Build the file a user hands to another machine or a friend.
 *
 * `full` — every synced file (machine migration).
 * `team` — drops `cordis.patch.yml`, so the receiver keeps its own providers
 *          and model setup (sharing with teammates).
 * `public` — only plugin names and registry versions; nothing about the
 *          profile, device or provider settings (posting online).
 */
async function exportSnapshot(ctx, { tier, includePatch } = {}) {
  const normalized =
    typeof tier === 'string' && EXPORT_TIERS.includes(tier) ? tier : includePatch === false ? 'team' : includePatch === true ? 'full' : 'team'
  const context = await contextOf(ctx)
  const snapshot = await localSnapshot(context)
  // Local date, not UTC: an evening export in CST must not be dated yesterday.
  const stamp = new Date().toLocaleDateString('sv-SE')
  const device = (context.settings.deviceName === '' ? 'dsh' : context.settings.deviceName).replace(/[^a-zA-Z0-9_-]+/g, '-')

  if (normalized === 'public') {
    const plugins = snapshot.bundles
      .filter(
        (bundle) =>
          typeof bundle.name === 'string' &&
          bundle.name !== '' &&
          !bundle.name.startsWith('@deepseek-ai/'),
      )
      .map((bundle) => ({
        name: bundle.name,
        version: isRegistryVersion(bundle.version) ? bundle.version.trim() : null,
      }))
    const markdown = [
      `## DSH 插件清单（${stamp}）`,
      '',
      `共 ${plugins.length} 个插件：`,
      '',
      ...plugins.map((plugin) =>
        plugin.version === null ? `- \`${plugin.name}\`（非 registry 版本，不自动安装）` : `- \`${plugin.name}@${plugin.version}\``,
      ),
      '',
      '> 导入方式：安装 dsh-profile-sync 插件后，在「配置同步 → 分享与导入」选择这份 JSON 文件导入，会自动安装本机缺少的 registry 版本插件。',
    ].join('\n')
    return {
      filename: `dsh-profile-plugins-${stamp}.json`,
      content: `${JSON.stringify(pluginListEnvelope(plugins), null, 2)}\n`,
      markdown,
      files: [],
      bundles: plugins.length,
      plugins,
      tier: 'public',
      ...(plugins.length === 0 ? { warning: '这份公开清单里没有插件' } : {}),
    }
  }

  if (normalized === 'team') {
    // Sharing with a teammate usually means "my plugin list", not "my provider
    // setup": dropping the patch layer keeps their models and keys untouched.
    // Device id/name are stripped by default too.
    delete snapshot.files['cordis.patch.yml']
    if (snapshot.device && typeof snapshot.device === 'object') {
      snapshot.device = snapshot.device.platform ? { platform: snapshot.device.platform } : {}
    }
    snapshot.digest = digestOf(Object.fromEntries(Object.entries(snapshot.files).map(([name, entry]) => [name, entry.content])))
  }

  return {
    filename:
      normalized === 'team'
        ? `dsh-profile-team-${stamp}.json`
        : `dsh-profile-${device}-${stamp}.json`,
    content: `${JSON.stringify(exportEnvelope(snapshot, normalized), null, 2)}\n`,
    files: Object.keys(snapshot.files),
    bundles: snapshot.bundles.length,
    tier: normalized,
  }
}

/** Update settings (and the secret when one was supplied). */
async function updateSettings(ctx, patch) {
  const nextPatch = { ...patch }
  if (typeof patch.serverUrl === 'string') {
    const trimmed = patch.serverUrl.trim()
    if (trimmed !== '') {
      let parsed
      try {
        parsed = new URL(trimmed)
      } catch {
        throw new SyncError('invalid-url', '同步服务地址不是合法的 URL（需要 http:// 或 https://）')
      }
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        throw new SyncError('invalid-url', '同步服务地址只支持 http:// 或 https://')
      }
    }
    nextPatch.serverUrl = trimmed
  }
  if (typeof patch.syncKey === 'string' && patch.syncKey.trim() !== '' && patch.syncKey.trim().length < MIN_SYNC_KEY_LENGTH) {
    throw new SyncError('weak-key', `同步密钥太短，至少 ${MIN_SYNC_KEY_LENGTH} 个字符（建议直接点「生成」）`)
  }
  if (typeof patch.syncKey === 'string' && patch.syncKey.trim() !== '' && ctx.get('credentials') === undefined) {
    throw new SyncError('no-credentials', '当前 profile 没有凭据服务，无法保存同步密钥（未保存任何设置）')
  }
  const settings = await writeSettings(nextPatch)
  if (typeof patch.syncKey === 'string') await writeSyncKey(ctx, patch.syncKey.trim())
  return {
    serverUrl: settings.serverUrl,
    deviceName: settings.deviceName,
    mode: resolveMode(settings),
    hasKey: (await readSyncKey(ctx)) !== '',
  }
}

/** Ping the sync service without touching the snapshot. */
async function testConnection(ctx, { serverUrl, syncKey } = {}) {
  const context = await contextOf(ctx)
  const effectiveKey = typeof syncKey === 'string' && syncKey.trim() !== '' ? syncKey.trim() : context.syncKey
  const candidate = typeof serverUrl === 'string' && serverUrl.trim() !== '' ? serverUrl.trim() : context.settings.serverUrl
  const base = candidate.replace(/\/+$/, '')
  if (base === '') throw new SyncError('not-configured', '还没有填写同步服务地址')
  try {
    const parsed = new URL(base)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') throw new Error('protocol')
  } catch {
    throw new SyncError('invalid-url', '同步服务地址不是合法的 URL（需要 http:// 或 https://）')
  }
  let response
  try {
    response = await fetch(`${base}/health`, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) })
  } catch (error) {
    throw new SyncError('unreachable', `连不上同步服务：${error instanceof Error ? error.message : String(error)}`)
  }
  const payload = await response.json().catch(() => ({}))
  if (!response.ok || payload?.ok !== true) {
    throw new SyncError('bad-response', `同步服务响应异常（HTTP ${response.status}）`)
  }
  const effective = { ...context.settings, serverUrl: candidate }
  if (effectiveKey === '') {
    return { ok: true, service: payload.service, reachable: true, hasKey: false, remoteExists: null }
  }
  try {
    const answer = await callRemote({
      settings: effective,
      accountId: context.accountId,
      syncKey: effectiveKey,
      endpoint: '/v1/status',
    })
    return {
      ok: true,
      service: payload.service,
      reachable: true,
      hasKey: true,
      namespace: context.namespace,
      remoteExists: answer.exists,
    }
  } catch (error) {
    if (error instanceof SyncError && error.code === 'unauthorized') {
      throw new SyncError('unauthorized', '服务可达，但同步密钥或账号不匹配，请检查密钥。')
    }
    throw error
  }
}

/** Validate a backup id before touching the backup directory, then restore. */
async function restoreFromBackup(ctx, id) {
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(id) || id.includes('..')) {
    throw new SyncError('invalid-backup-id', '备份 ID 不合法')
  }
  const backupRoot = join(stateDir(), 'backups')
  const available = await listBackups(backupRoot)
  const target = available.find((backup) => backup.id === id)
  if (target === undefined) {
    throw new SyncError('backup-not-found', '找不到这份备份')
  }
  // Read the chosen backup into memory before creating the pre-restore
  // backup: at the 20-backup cap that new backup prunes the oldest one, which
  // may be the very backup being restored.
  const contents = await readBackupContents(backupRoot, id, target.files)
  const backupPath = await backupProfileFiles(profileDir(), backupRoot)
  const restored = []
  for (const { name, content } of contents) {
    const path = join(profileDir(), name)
    const current = await readFile(path, 'utf8').catch(() => null)
    if (current !== content) {
      await mkdir(dirname(path), { recursive: true })
      await writeFile(path, content, 'utf8')
    }
    restored.push(name)
  }
  return { ok: true, restored, backupPath }
}

// ── HTTP routes for the settings panel ───────────────────────────────────────

function jsonResponse(res, status, body) {
  const text = JSON.stringify(body)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  })
  res.end(text)
}

const PANEL_BODY_LIMIT = 2 * 1024 * 1024

async function readRequestBody(req) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > PANEL_BODY_LIMIT) throw new SyncError('too-large', `请求体超过 ${PANEL_BODY_LIMIT} 字节上限`)
    chunks.push(chunk)
  }
  if (chunks.length === 0) return {}
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw new SyncError('bad-json', '请求体不是合法 JSON')
  }
}

function routeTable(ctx) {
  return {
    status: async () => readStatus(ctx),
    settings: async (body) => {
      const next = await updateSettings(ctx, {
        serverUrl: typeof body.serverUrl === 'string' ? body.serverUrl : undefined,
        syncKey: typeof body.syncKey === 'string' ? body.syncKey : undefined,
        deviceName: typeof body.deviceName === 'string' ? body.deviceName : undefined,
        mode: typeof body.mode === 'string' ? body.mode : undefined,
      })
      return { ...next, status: await readStatus(ctx) }
    },
    test: async (body) =>
      testConnection(ctx, {
        serverUrl: typeof body.serverUrl === 'string' ? body.serverUrl : undefined,
        syncKey: typeof body.syncKey === 'string' ? body.syncKey : undefined,
      }),
    keygen: async () => {
      const key = randomBytes(24).toString('base64url')
      await writeSyncKey(ctx, key)
      return { key }
    },
    push: async (body) => pushProfile(ctx, { force: body.force === true }),
    pull: async (body) => {
      if (body.apply === true) {
        const result = await applyRemote(ctx, {
          force: body.force === true,
          expectedLocalDigest: typeof body.expectedLocalDigest === 'string' ? body.expectedLocalDigest : undefined,
          expectedRemoteRevision:
            typeof body.expectedRemoteRevision === 'number' ? body.expectedRemoteRevision : undefined,
        })
        return { ...result, status: await readStatus(ctx) }
      }
      const preview = await previewRemote(ctx)
      delete preview.snapshot
      return preview
    },
    export: async (body) =>
      exportSnapshot(ctx, {
        tier: typeof body.tier === 'string' ? body.tier : undefined,
        includePatch: typeof body.includePatch === 'boolean' ? body.includePatch : undefined,
      }),
    import: async (body) =>
      importFile(ctx, {
        content: typeof body.content === 'string' ? body.content : '',
        fileName: typeof body.fileName === 'string' ? body.fileName : '',
        apply: body.apply === true,
        force: body.force === true,
        acknowledgeRisk: body.acknowledgeRisk === true,
        expectedLocalDigest: typeof body.expectedLocalDigest === 'string' ? body.expectedLocalDigest : undefined,
      }),
    restore: async (body) => {
      const id = typeof body.id === 'string' ? body.id : ''
      const result = await restoreFromBackup(ctx, id)
      return { ...result, status: await readStatus(ctx) }
    },
    'vault-export': async (body) =>
      exportCredentialVault(ctx, { passphrase: typeof body.passphrase === 'string' ? body.passphrase : '' }),
    'vault-import': async (body) =>
      importCredentialVault(ctx, {
        content: typeof body.content === 'string' ? body.content : '',
        passphrase: typeof body.passphrase === 'string' ? body.passphrase : '',
        apply: body.apply === true,
        overwrite: body.overwrite === true,
      }),
  }
}

/**
 * Browser trust for the panel routes.
 *
 * `connection.requestRejection` alone is not enough here: it accepts requests
 * that carry no DSH identity, which includes a `fetch()` from any web page the
 * user visits. Two concrete attacks that check closes:
 *
 * 1. CSRF — `text/plain` is a CORS "simple" content type, so a cross-site POST
 *    reaches this handler without a preflight. The response is unreadable, but
 *    the write already happened. Requiring `application/json` forces a
 *    preflight we never answer.
 * 2. DNS rebinding — a page served from `attacker.example` that re-resolves to
 *    127.0.0.1 becomes same-origin with this server. Checking `Origin` against
 *    `Host` does not catch it (`attacker.example` matches itself), so the Host
 *    header must name a host this server is actually reachable as.
 */
function makeTrustCheck(ctx, connection) {
  const extraHosts = new Set()
  const noteUrl = (url) => {
    try {
      const host = new URL(url).hostname.toLowerCase()
      if (host !== '') extraHosts.add(host)
    } catch {
      // An unset or malformed advertised URL simply adds nothing.
    }
  }
  for (const service of ['webServer', 'webApp']) {
    const instance = ctx.get(service)
    if (instance === undefined) continue
    try {
      noteUrl(instance.getOrigin?.() ?? instance.getAdvertisedUrl?.() ?? '')
      noteUrl(instance.getAdvertisedUrl?.() ?? '')
    } catch {
      // A service that cannot answer contributes no allowed host.
    }
  }

  return function trustedRequest(req) {
    // DSH ≥ 0.2.2 replaced `connection.requestRejection` with a WebServer
    // admission Peer; the service object is still present but has no such
    // method. Call it only when the running Host actually provides it —
    // otherwise the Origin/Host guard below (plus the WebServer's own
    // authenticated route admission) is authoritative. The previous
    // unconditional call threw TypeError and turned every panel request into
    // 403 forbidden on current DSH releases.
    if (connection !== undefined && typeof connection.requestRejection === 'function') {
      try {
        if (connection.requestRejection(req) !== undefined) return { ok: false, reason: 'connection rejected' }
      } catch {
        return { ok: false, reason: 'connection rejected' }
      }
    }

    const hostHeader = String(req.headers?.host ?? '')
    const origin = req.headers?.origin

    // A browser always sends Origin on cross-site requests, and on same-site
    // POSTs. Absent Origin means a non-browser client on this machine, or a
    // same-origin GET from the Desktop shell.
    let originUrl
    if (typeof origin === 'string' && origin !== '') {
      try {
        originUrl = new URL(origin)
      } catch {
        return { ok: false, reason: `malformed origin: ${origin}` }
      }
    }

    // The Desktop shell serves the page from `dsh-app://app` and forwards the
    // request to the Host; a web page cannot forge that scheme as its Origin.
    if (originUrl !== undefined && originUrl.protocol === 'dsh-app:') {
      if (hostAllowed(hostHeader, extraHosts) || bareHost(hostHeader) === 'app') return { ok: true }
      return { ok: false, reason: `host not allowed: ${hostHeader}` }
    }

    if (originUrl === undefined) {
      // The Desktop shell's forwarded GET may carry `Host: app`; it can only
      // reach the read-only status endpoint because every other route
      // requires POST and a JSON content type.
      if (hostAllowed(hostHeader, extraHosts) || bareHost(hostHeader) === 'app') return { ok: true }
      return { ok: false, reason: `host not allowed: ${hostHeader}` }
    }

    if (!hostAllowed(hostHeader, extraHosts)) return { ok: false, reason: `host not allowed: ${hostHeader}` }
    const originHost = bareHost(originUrl.hostname)
    const forwarded = req.headers?.['x-forwarded-host']
    const candidates = [hostHeader, typeof forwarded === 'string' ? forwarded : '']
      .map((value) => bareHost(value))
      .filter((value) => value !== '')
    if (!candidates.includes(originHost)) return { ok: false, reason: `origin mismatch: ${origin}` }
    return { ok: true }
  }
}

/** Hostname part of a Host header, without scheme, port or IPv6 brackets. */
function bareHost(value) {
  const text = String(value).trim().toLowerCase()
  if (text.startsWith('[')) {
    const end = text.indexOf(']')
    return end > 0 ? text.slice(1, end) : ''
  }
  if (text.split(':').length > 2) return text
  return text.replace(/:\d+$/, '')
}

/** Loopback, private LAN ranges and hosts the server advertises (exact IPs only). */
function hostAllowed(hostHeader, extraHosts) {
  const host = bareHost(hostHeader)
  if (host === '') return false
  if (host === 'localhost' || host === '0.0.0.0') return true
  const family = isIP(host)
  if (family === 4) {
    const [a, b] = host.split('.').map(Number)
    if (a === 127) return true
    if (a === 10) return true
    if (a === 192 && b === 168) return true
    if (a === 172 && b >= 16 && b <= 31) return true
    return false
  }
  if (family === 6) return host === '::1'
  return extraHosts.has(host)
}

function registerRoutes(ctx, logger) {
  const webServer = ctx.get('webServer')
  if (webServer === undefined) {
    logger.warn('%s: 没有 webServer 服务，设置面板不可用', PACKAGE)
    return undefined
  }
  const connection = ctx.get('connection')
  const trustedRequest = makeTrustCheck(ctx, connection)
  const routes = routeTable(ctx)
  return webServer.register({
    kind: 'prefix',
    path: ROUTE_PREFIX,
    handler: async (req, res) => {
      const trust = trustedRequest(req)
      if (!trust.ok) {
        logger.warn('%s: 拒绝面板请求（%s）', PACKAGE, trust.reason)
        jsonResponse(res, 403, { ok: false, error: { code: 'forbidden', message: 'forbidden' } })
        return
      }
      const url = new URL(req.url ?? '/', 'http://dsh.internal')
      const action = url.pathname.startsWith(`${ROUTE_PREFIX}/`) ? url.pathname.slice(ROUTE_PREFIX.length + 1) : ''
      const method = req.method === 'GET' ? 'GET' : 'POST'
      const handler = Object.hasOwn(routes, action) ? routes[action] : undefined
      if (typeof handler !== 'function' || action === '') {
        jsonResponse(res, 404, { ok: false, error: { code: 'not-found', message: `未知操作 ${action}` } })
        return
      }
      if (action === 'status' && method !== 'GET') {
        jsonResponse(res, 405, { ok: false, error: { code: 'method-error', message: 'status 只接受 GET' } })
        return
      }
      if (action !== 'status' && method !== 'POST') {
        jsonResponse(res, 405, { ok: false, error: { code: 'method-error', message: `${action} 只接受 POST` } })
        return
      }
      // A JSON content type is what forces a CORS preflight for cross-site
      // callers; `text/plain` would be a simple request that mutates state
      // before anyone can read a response.
      if (method === 'POST') {
        const type = String(req.headers?.['content-type'] ?? '').toLowerCase()
        if (!type.startsWith('application/json')) {
          jsonResponse(res, 415, { ok: false, error: { code: 'content-type', message: '需要 Content-Type: application/json' } })
          return
        }
      }
      try {
        const body = action === 'status' ? {} : await readRequestBody(req)
        jsonResponse(res, 200, { ok: true, data: await handler(body) })
      } catch (error) {
        if (error instanceof SyncError) {
          jsonResponse(res, 400, { ok: false, error: { code: error.code, message: error.message, ...error.extra } })
          return
        }
        logger.error('%s: %s', PACKAGE, error)
        jsonResponse(res, 500, {
          ok: false,
          error: { code: 'internal', message: '内部错误，请查看 DSH 日志' },
        })
      }
    },
  })
}

// ── agent tool ───────────────────────────────────────────────────────────────

/**
 * Build a plain tool definition (a JSON-Schema parameter object plus execute),
 * which is exactly what the tool registry consumes after `defineTool`'s DSL
 * sugar. Declared locally so the bundle imports no DSH package at all.
 */
function profileSyncTool(ctx) {
  return {
    name: 'profile_sync',
    description:
      '在 DSH 配置同步服务与本机 profile 之间同步配置、插件清单与 provider 设置。status 只读；push 上传本机；pull 预览远端差异；apply 应用远端（先自动备份，必要时需要 force）；restore 回滚到某份本地备份（backupId）。',
    parameters: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['status', 'push', 'pull', 'apply', 'restore'],
          description: 'status 查看状态；push 上传本机；pull 预览远端；apply 应用远端；restore 回滚到指定本地备份',
        },
        force: {
          type: 'boolean',
          description: '首次同步、本机有改动或两端都改过时，确认覆盖（apply/push 才用得到）',
        },
        backupId: {
          type: 'string',
          description: 'restore 使用的备份目录名（来自 status 的 backups[].id）',
        },
        expectedRemoteRevision: {
          type: 'integer',
          description: 'apply 时使用：预览看到的远端 revision；远端在预览后变化则返回 stale-preview',
        },
        expectedLocalDigest: {
          type: 'string',
          description: 'apply 时使用：预览时的本地 digest；本地在预览后变化则返回 stale-preview',
        },
      },
      required: ['action'],
      additionalProperties: false,
    },
    output: {
      schema: {},
      render: (_args, value) => [{ type: 'text', text: JSON.stringify(value, null, 2) }],
    },
    async execute(args) {
      const action = typeof args?.action === 'string' ? args.action : 'status'
      const force = args?.force === true
      if (action === 'status') return await readStatus(ctx)
      if (action === 'push') return await pushProfile(ctx, { force })
      if (action === 'pull') {
        const preview = await previewRemote(ctx)
        delete preview.snapshot
        return preview
      }
      if (action === 'apply') {
        return await applyRemote(ctx, {
          force,
          expectedRemoteRevision:
            typeof args?.expectedRemoteRevision === 'number' ? args.expectedRemoteRevision : undefined,
          expectedLocalDigest: typeof args?.expectedLocalDigest === 'string' ? args.expectedLocalDigest : undefined,
        })
      }
      if (action === 'restore') {
        return await restoreFromBackup(ctx, typeof args?.backupId === 'string' ? args.backupId : '')
      }
      throw new SyncError('bad-action', `未知操作 ${action}，可用：status / push / pull / apply / restore`)
    },
  }
}

// ── plugin entry ─────────────────────────────────────────────────────────────

export const name = PACKAGE

/**
 * Both services are declared so activation waits for them: on a cold start the
 * Loader may otherwise mount this row before `tools` / `webServer` exist, and a
 * silent `ctx.get(...) === undefined` leaves the plugin half-alive (no tool, no
 * routes) with nothing in the UI to explain it.
 */
export const inject = ['tools', 'webServer']

/** Best-effort activation trace, so a half-mounted plugin is diagnosable. */
async function traceActivation(message) {
  try {
    await mkdir(stateDir(), { recursive: true })
    await appendFile(join(stateDir(), 'apply.log'), `${new Date().toISOString()} ${message}\n`, 'utf8')
  } catch {
    // A profile without a writable state dir still runs; the log is optional.
  }
}

/**
 * @param {import('@deepseek-ai/cordis').Context} ctx
 */
export function apply(ctx) {
  const logger = ctx.logger
  try {
    traceActivation('apply: tools=' + (ctx.get('tools') !== undefined) + ' webServer=' + (ctx.get('webServer') !== undefined))

    const dispose = registerRoutes(ctx, logger)
    if (dispose !== undefined) ctx.effect(() => dispose)

    ctx.tools.register(profileSyncTool(ctx))
    logger.info('%s: 已注册 profile_sync 工具与面板路由', PACKAGE)
    traceActivation('apply: ok')
  } catch (error) {
    const message = error instanceof Error ? `${error.message}\n${error.stack ?? ''}` : String(error)
    logger.error('%s: 激活失败 %s', PACKAGE, message)
    void traceActivation(`apply: failed ${message}`)
    throw error
  }
}
