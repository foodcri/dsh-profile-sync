#!/usr/bin/env node
/**
 * Panel behavior checks: loads the real client.js with a tiny fake React and
 * drives real panel routes against the real host module + local sync server.
 * No dependencies; no browser. Keeps the client half from being untested.
 */
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const work = await mkdtemp(join(tmpdir(), 'dsh-profile-sync-panel-'))
const plugin = await import(pathToFileURL(join(root, 'index.js')).href)
const { startLocalServer } = await import(pathToFileURL(join(root, 'worker/src/local-server.js')).href)

const checks = []
function check(name, ok, detail = '') {
  checks.push({ name, ok: Boolean(ok) })
  console.log(`${ok ? '  ✓' : '  ✗'} ${name}${ok || detail === '' ? '' : ` — ${detail}`}`)
}
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

// ── machines + routes ───────────────────────────────────────────────────────
const realFetch = globalThis.fetch
function makeMachine(home, profileDir) {
  const credentials = new Map()
  const credentialRefs = new Map()
  const routes = {}
  const installed = []
  const ctx = {
    logger: { info() {}, warn() {}, error() {} },
    effect(fn) { const dispose = fn(); return typeof dispose === 'function' ? dispose : () => {} },
    tools: { register() { return () => {} } },
    get(service) {
      if (service === 'credentials') {
        return {
          async readRecord(key) { return credentials.get(key) },
          async modifyRecord(key, mutate) {
            const next = await mutate(credentials.get(key))
            if (next !== undefined) credentials.set(key, next)
            return next
          },
          async listRecords() {
            return [...credentials.entries()].map(([key, value]) => ({ key, kind: value?.kind }))
          },
          async set(ref, value) {
            if (typeof value !== 'string' || value === '') throw new Error('empty value')
            credentialRefs.set(ref, value)
          },
          async resolve(ref) {
            if (!credentialRefs.has(ref)) return undefined
            return { value: credentialRefs.get(ref), source: 'file' }
          },
          async describe(ref) {
            return { configured: credentialRefs.has(ref), writable: true }
          },
        }
      }
      if (service === 'deepseekAccount') {
        return {
          async getState() { return { signedIn: true, profile: { name: 'Tester' } } },
          async getPlatformSession() { return { userId: 'acct-panel' } },
        }
      }
      if (service === 'pluginManager') {
        return { async installBundle(spec) { installed.push(spec); return { application: 'applied' } } }
      }
      if (service === 'webServer') return { register(route) { routes[route.path] = route.handler; return () => {} } }
      if (service === 'connection') return { requestRejection: () => undefined }
      if (service === 'tools') return { register() { return () => {} } }
      return undefined
    },
  }
  return { home, profileDir, ctx, routes, credentials, credentialRefs, installed }
}
function makeReq(method, url, body) {
  return {
    method, url,
    headers: { host: '127.0.0.1:5599', ...(method === 'POST' ? { 'content-type': 'application/json' } : {}) },
    async *[Symbol.asyncIterator]() { if (body !== undefined) yield Buffer.from(JSON.stringify(body), 'utf8') },
  }
}
function makeRes() {
  return {
    status: 0, headers: {}, body: '',
    writeHead(status, headers) { this.status = status; this.headers = headers ?? {} },
    end(text) { this.body = typeof text === 'string' ? text : String(text ?? '') },
  }
}
function use(machine) {
  process.env.DSH_HOME = machine.home
  process.env.DSH_PROFILE = 'desktop'
  process.env.DSH_PROFILE_DIR = machine.profileDir
}
async function call(machine, action, body) {
  use(machine)
  const handler = machine.routes['/profile-sync/api']
  const req = makeReq(action === 'status' ? 'GET' : 'POST', `/profile-sync/api/${action}`, body)
  const res = makeRes()
  await handler(req, res)
  const payload = JSON.parse(res.body === '' ? '{}' : res.body)
  return { status: res.status, ...payload }
}
async function writeProfile(dir, patch) {
  await mkdir(dir, { recursive: true })
  const pkg = {
    name: 'dsh-profile-desktop',
    private: true,
    version: '1.0.0',
    dependencies: { 'dsh-example': '1.0.0' },
    dsh: { profile: { bundles: ['dsh-example'] } },
  }
  await writeFile(join(dir, 'package.json'), `${JSON.stringify(pkg, null, 2)}\n`, 'utf8')
  await writeFile(join(dir, 'pnpm-workspace.yaml'), 'packages:\n  - "."\n', 'utf8')
  await writeFile(join(dir, 'cordis.patch.yml'), patch, 'utf8')
}

// ── tiny fake React ─────────────────────────────────────────────────────────
let hooks = []
let hookIndex = 0
let pendingEffects = []
let dirty = true
let renderEntry = null
let translate = (key) => key
let currentTree = null
let activeMachine = null
let statusGate = null
const fetchCounts = {}
let clipboardText = ''

function sameDeps(a, b) {
  return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => Object.is(v, b[i]))
}
const React = {
  createElement(type, props, ...children) {
    return { type, props: { ...(props ?? {}), children: children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false && c !== true) } }
  },
  useState(initial) {
    const idx = hookIndex++
    if (!(idx in hooks)) hooks[idx] = { value: typeof initial === 'function' ? initial() : initial }
    const cell = hooks[idx]
    const set = (next) => {
      const value = typeof next === 'function' ? next(cell.value) : next
      if (!Object.is(value, cell.value)) { cell.value = value; dirty = true }
    }
    return [cell.value, set]
  },
  useCallback(fn, deps) {
    const idx = hookIndex++
    const prev = hooks[idx]
    if (prev && sameDeps(prev.deps, deps)) return prev.fn
    hooks[idx] = { deps, fn }
    return fn
  },
  useEffect(fn, deps) {
    const idx = hookIndex++
    const prev = hooks[idx]
    if (!prev || !sameDeps(prev.deps, deps)) {
      hooks[idx] = { deps, cleanup: prev?.cleanup }
      pendingEffects.push({ idx, fn })
    }
  },
  useRef(initial) {
    const idx = hookIndex++
    if (!(idx in hooks)) hooks[idx] = { current: initial }
    return hooks[idx]
  },
}
function expand(node) {
  if (node === null || node === undefined || node === false || node === true) return null
  if (Array.isArray(node)) return node.map(expand)
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  const { type, props } = node
  if (typeof type === 'function') return expand(type(props))
  return { type, props, children: props.children.map(expand) }
}
function doRender() {
  hookIndex = 0
  pendingEffects = []
  dirty = false
  currentTree = expand(renderEntry({ t: translate, view: 'full' }))
  for (const eff of pendingEffects) {
    const cell = hooks[eff.idx]
    if (cell.cleanup) { try { cell.cleanup() } catch {} }
    const cleanup = eff.fn()
    cell.cleanup = typeof cleanup === 'function' ? cleanup : undefined
  }
}
async function settle(maxRounds = 160) {
  let quiet = 0
  for (let i = 0; i < maxRounds; i += 1) {
    if (dirty) { doRender(); quiet = 0 }
    await sleep(10)
    if (!dirty) { quiet += 1; if (quiet >= 12) break } else quiet = 0
  }
  if (dirty) doRender()
}
function nodes() {
  const list = []
  const walk = (n) => {
    if (n === null || n === undefined) return
    if (Array.isArray(n)) { n.forEach(walk); return }
    if (typeof n === 'string') return
    list.push(n)
    ;(n.children ?? []).forEach(walk)
  }
  walk(currentTree)
  return list
}
function textOf(node) {
  const parts = []
  const walk = (n) => {
    if (n === null || n === undefined) return
    if (Array.isArray(n)) { n.forEach(walk); return }
    if (typeof n === 'string') { parts.push(n); return }
    ;(n.children ?? []).forEach(walk)
  }
  walk(node)
  return parts.join('')
}
function allTexts() {
  const list = []
  const walk = (n) => {
    if (n === null || n === undefined) return
    if (Array.isArray(n)) { n.forEach(walk); return }
    if (typeof n === 'string') { if (n.trim() !== '') list.push(n.trim()); return }
    ;(n.children ?? []).forEach(walk)
  }
  walk(currentTree)
  return list
}
const hasText = (substr) => allTexts().some((text) => text.includes(substr))
const findButton = (label) => nodes().find((n) => n.type === 'button' && textOf(n).trim() === label)
const findButtonPrefix = (prefix) => nodes().find((n) => n.type === 'button' && textOf(n).trim().startsWith(prefix))
const findInput = (predicate) => nodes().find((n) => n.type === 'input' && predicate(n))
const urlInput = () => findInput((n) => n.props.placeholder === 'https://…')
const passwordInput = () => findInput((n) => n.props.type === 'password')
const newKeyInput = () => findInput((n) => n.props.readOnly === true && typeof n.props.value === 'string' && n.props.value.length === 32)
async function click(button) {
  if (!button) throw new Error('button not found')
  if (button.props.disabled === true) throw new Error(`button disabled: ${textOf(button)}`)
  button.props.onClick()
  await settle()
}
async function setInput(input, value) {
  if (!input) throw new Error('input not found')
  input.props.onChange({ target: { value } })
  await settle()
}

// ── global stubs + load client ──────────────────────────────────────────────
let store = new Map()
const moduleLoader = { load(mod) { moduleLoader.factory = mod.factory } }
globalThis.window = {
  localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) },
  __ModuleLoader__: moduleLoader,
}
globalThis.document = {
  baseURI: 'http://127.0.0.1:5599/',
  createElement: () => ({ style: {}, click() {}, remove() {} }),
  body: { appendChild() {} },
}
try {
  Object.defineProperty(globalThis, 'navigator', { value: { clipboard: { writeText: async (text) => { clipboardText = text } } }, configurable: true })
} catch {
  globalThis.navigator.clipboard = { writeText: async (text) => { clipboardText = text } }
}
if (typeof URL.createObjectURL !== 'function') URL.createObjectURL = () => 'blob:stub'
if (typeof URL.revokeObjectURL !== 'function') URL.revokeObjectURL = () => {}
await import(pathToFileURL(join(root, 'client.js')).href)
const factory = moduleLoader.factory
const requireStub = (name) => {
  if (name === 'react') return React
  throw new Error(`unexpected require ${name}`)
}
globalThis.fetch = async (input, init = {}) => {
  const url = new URL(typeof input === 'string' ? input : (input.url ?? String(input)))
  if (url.origin !== 'http://127.0.0.1:5599') return realFetch(input, init)
  const action = url.pathname.replace('/profile-sync/api/', '')
  fetchCounts[action] = (fetchCounts[action] ?? 0) + 1
  if (action === 'status' && statusGate !== null) await statusGate
  const body = init.body === undefined || init.body === null ? undefined : JSON.parse(init.body)
  const res = await call(activeMachine, action, body)
  const payload = { ...res }
  delete payload.status
  return { status: res.status, ok: res.status >= 200 && res.status < 300, json: async () => payload }
}
function mount(machine, { localMode = null } = {}) {
  activeMachine = machine
  hooks = []
  pendingEffects = []
  dirty = true
  currentTree = null
  store = new Map()
  if (localMode !== null) store.set('dsh-profile-sync:mode', localMode)
  clipboardText = ''
  const mod = factory(requireStub)
  let entry = null
  let dict = null
  const ctx = {
    slots: { inject(_name, cb) { return cb() }, register(_def, render) { entry = render; return () => {} } },
    locale: { register(_key, language, d) { if (language === 'zh') dict = d; return () => {} } },
  }
  mod.apply(ctx)
  renderEntry = entry
  translate = (key) => dict[key] ?? key
  doRender()
}

// ── scenarios ───────────────────────────────────────────────────────────────
const server = await startLocalServer({ port: 0, dataDir: join(work, 'kv') })
const serverUrl = server.url
try {
  const mk = async (name, patch = `${name}: 1\n`) => {
    const home = join(work, `home-${name}`)
    const m = makeMachine(home, join(home, 'profiles', 'desktop'))
    await plugin.apply(m.ctx)
    await writeProfile(m.profileDir, patch)
    return m
  }
  const U2 = await mk('U2')
  await call(U2, 'settings', { serverUrl })
  const syncKey = (await call(U2, 'keygen', {})).data.key
  await call(U2, 'settings', { serverUrl })
  await call(U2, 'push', {})
  const U1 = await mk('U1')
  await call(U1, 'settings', { serverUrl, syncKey })
  const pv = await call(U1, 'pull', {})
  await call(U1, 'pull', { apply: true, force: true, expectedLocalDigest: pv.data.local.digest, expectedRemoteRevision: pv.data.remote.revision })
  use(U1)

  // Loading gate + form-key test + refresh + confirmations + remote-missing
  let release
  statusGate = new Promise((resolve) => { release = resolve })
  mount(U1, { localMode: 'lan' })
  await sleep(20)
  check('加载首帧徽标显示「检查中…」', hasText('检查中…') && hasText('正在读取本地状态与远端信息…'))
  const loadingButtons = ['保存设置', '测试连接', '生成', '预览远端', '推送本机', '应用远端']
  check(
    '加载首帧禁用 保存/测试/生成/预览/推送/应用',
    loadingButtons.every((label) => findButton(label)?.props.disabled === true),
    loadingButtons.map((label) => `${label}:${findButton(label)?.props.disabled}`).join(' '),
  )
  release()
  statusGate = null
  await settle()
  check('加载完成状态为已同步且推送/应用禁用、预览可用',
    hasText('已同步') && findButton('推送本机')?.props.disabled === true && findButton('应用远端')?.props.disabled === true && findButton('预览远端')?.props.disabled === false)

  await setInput(passwordInput(), 'Z'.repeat(32))
  await click(findButton('测试连接'))
  check('测试连接使用未保存的表单密钥（随机 key → 远端没有快照）', hasText('连接正常。 远端没有快照'))
  await setInput(passwordInput(), '')
  await click(findButton('测试连接'))
  check('清空表单密钥后回退已保存密钥（远端已有快照）', hasText('连接正常。 远端已有快照'))
  const beforeStatus = fetchCounts.status ?? 0
  await click(findButton('刷新'))
  check('刷新只发一次 /status 且清理旧结果', (fetchCounts.status ?? 0) - beforeStatus === 1 && !hasText('连接正常。 远端已有快照'))

  await writeFile(join(U1.profileDir, 'cordis.patch.yml'), 'U1: local\n', 'utf8')
  await click(findButton('刷新'))
  check('local-ahead 显示提示且应用需确认', hasText('本地有改动 · 下一步：推送本机') && hasText('这台电脑从未同步') === false)
  await click(findButton('应用远端'))
  check('local-ahead 应用弹确认且说明会覆盖本地改动', hasText('本机有尚未同步的改动；应用远端会覆盖它们（会先自动备份）。只想上传本机请点「推送本机」。'))
  await click(findButton('取消'))
  check('取消确认后本地改动保留', (await readFile(join(U1.profileDir, 'cordis.patch.yml'), 'utf8')) === 'U1: local\n')

  await click(findButton('推送本机'))
  check('推送成功并回到已同步', hasText('已推送，远端版本 2。') && hasText('已同步'))

  await writeFile(join(U1.profileDir, 'cordis.patch.yml'), 'U1: local2\n', 'utf8')
  await click(findButton('刷新'))
  await click(findButton('应用远端'))
  await click(findButton('确认覆盖本地并应用'))
  check('确认应用成功并显示备份路径、不提示重启', hasText('已应用远端版本 2；备份在') && !hasText('需要重启'))
  const backupRow = nodes().find((n) => n.type === 'span' && typeof n.props.title === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(n.props.title))
  const backupText = backupRow ? textOf(backupRow).trim() : ''
  check('备份行显示相对时间且不重复（非 2h2h）', /^\d+[smhd]$/.test(backupText) && !/(\d+[smhd])\1/.test(backupText), backupText)

  const delStatus = (await call(U1, 'status')).data
  await realFetch(`${serverUrl}/v1/snapshot?account=${encodeURIComponent(delStatus.account.userId)}&ns=${delStatus.namespace}`, {
    method: 'DELETE',
    headers: { authorization: `Bearer ${syncKey}` },
  })
  await click(findButton('刷新'))
  check('DELETE 后状态为远端没有快照，推送可点且为主按钮、应用禁用',
    hasText('远端没有快照') && hasText('远端没有快照 · 下一步：推送本机') &&
      findButton('推送本机')?.props.disabled === false &&
      findButton('推送本机')?.props.style === findButton('保存设置')?.props.style &&
      findButton('应用远端')?.props.disabled === true)
  await click(findButton('推送本机'))
  check('远端没有快照时推送成功（重建 rev1）', hasText('已推送，远端版本 1。') && hasText('已同步'))

  // File mode first screen + pairing paste
  const U3 = await mk('U3')
  mount(U3)
  await settle()
  check('文件方式首屏无 fileNote 重复/未配置误报', findButton('粘贴配对信息') !== undefined && !hasText('还没有配置同步服务'))
  const noServerCount = allTexts().filter((text) => text.includes('不连接服务器')).length
  check('文件方式「不连接服务器」只出现一次', noServerCount === 1, `count=${noServerCount}`)
  await click(findButton('粘贴配对信息'))
  const pairingArea = nodes().find((n) => n.type === 'textarea' && /url=/.test(String(n.props.placeholder ?? '')))
  await setInput(pairingArea, `url=${serverUrl}\nkey=${syncKey}\nmode=lan`)
  await click(findButton('读取并保存配对信息'))
  check('文件方式可粘贴配对并切换到自建服务', hasText('已读取配对信息并保存设置。') && hasText('这台电脑从未同步') && findButton('保存设置') !== undefined)

  // Key lifecycle + pairing copy + regenerate confirmation
  const Z = await mk('Z1')
  mount(Z)
  await settle()
  await click(findButtonPrefix('② 自建服务'))
  await setInput(urlInput(), serverUrl)
  await click(findButton('生成'))
  check('生成密钥后显示一次性提示与新密钥', hasText('新密钥已立即保存到本机凭据库') && newKeyInput()?.props.value.length === 32)
  const oldKey = newKeyInput().props.value
  await click(findButton('保存设置'))
  check('保存设置不会清空刚生成的新密钥', newKeyInput()?.props.value === oldKey)
  await click(findButton('复制配对信息'))
  check('复制配对信息包含 url/key/mode',
    clipboardText.includes('url=') && clipboardText.includes(oldKey) && clipboardText.includes('mode=lan') && hasText('配对信息已复制'))
  await click(findButton('重新生成'))
  check('重新生成先要求确认', hasText('重新生成会替换现有密钥并切换到新的命名空间'))
  await click(findButton('取消'))
  check('取消重新生成后保留原密钥', newKeyInput()?.props.value === oldKey)

  // Mobility inventory + encrypted vault export UI
  check('面板显示随身切换数据清单', hasText('随身切换数据清单') && hasText('完整配置迁移（full）'))
  check('面板列出留在本机的数据与可移植性', hasText('不会随配置快照走的数据') && hasText('换机可移植性'))
  Z.credentialRefs.set('UI_TEST_KEY', 'ui-secret-value')
  await writeFile(
    join(Z.profileDir, 'cordis.patch.yml'),
    'llm-pi-ai:\n  config:\n    providers:\n      a:\n        apiKeyEnv: UI_TEST_KEY\n',
    'utf8',
  )
  const vaultPassInput = () => findInput((n) => n.type === 'input' && n.props.type === 'password' && n.props.placeholder === '加密口令（至少 8 位，不保存）')
  await setInput(vaultPassInput(), 'short')
  await click(findButton('导出加密凭据文件'))
  check('保险箱过短口令在面板给出错误', hasText('口令至少 8 个字符。'))
  await setInput(vaultPassInput(), 'ui-passphrase-123')
  await click(findButton('导出加密凭据文件'))
  check('面板导出加密凭据并清空口令输入',
    hasText('已导出 1 项 API Key 到加密文件 dsh-profile-sync-keys-') && vaultPassInput()?.props.value === '')
  check('保险箱导出结果中不出现明文密钥', !allTexts().some((text) => text.includes('ui-secret-value')))
} finally {
  await server.close()
  await rm(work, { recursive: true, force: true })
}

const failed = checks.filter((entry) => !entry.ok)
console.log(`\n${checks.length - failed.length}/${checks.length} 项通过`)
if (failed.length > 0) process.exitCode = 1
