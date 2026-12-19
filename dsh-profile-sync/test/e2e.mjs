#!/usr/bin/env node
/**
 * End-to-end check for dsh-profile-sync without installing it into DSH.
 *
 * Runs the real Worker handler behind the local dev server, loads the real
 * host module with a fake Cordis context, and drives machine A -> machine B
 * through push / pull / apply, including the confirmation and conflict paths.
 *
 *   node test/e2e.mjs
 */

import { mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { startLocalServer } from '../worker/src/local-server.js'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const work = join(root, '.test-work')

const checks = []
function check(name, condition, detail) {
  checks.push({ name, ok: Boolean(condition), detail })
  if (!condition) console.error(`  ✗ ${name}${detail === undefined ? '' : ` — ${detail}`}`)
  else console.log(`  ✓ ${name}`)
}

async function writeProfile(dir, { patch, extraBundle = false, linkBundle = false, failBundle = false, version = '1.0.0' }) {
  await mkdir(dir, { recursive: true })
  const dependencies = { 'dsh-example': '1.0.0', ...(extraBundle ? { 'dsh-extra': '2.0.0' } : {}) }
  const bundles = ['@deepseek-ai/dsh-base', 'dsh-example', ...(extraBundle ? ['dsh-extra'] : [])]
  if (linkBundle) {
    dependencies['my-local-plugin'] = 'link:D:/src/my-local-plugin'
    bundles.push('my-local-plugin')
  }
  if (failBundle) {
    dependencies['dsh-fail-me'] = '9.9.9'
    bundles.push('dsh-fail-me')
  }
  const pkg = {
    name: 'dsh-profile-desktop',
    private: true,
    version,
    dependencies,
    dsh: { profile: { bundles } },
  }
  await writeFile(join(dir, 'package.json'), `${JSON.stringify(pkg, null, 2)}\n`, 'utf8')
  await writeFile(join(dir, 'cordis.patch.yml'), patch, 'utf8')
  await writeFile(join(dir, 'pnpm-workspace.yaml'), 'packages:\n  - "."\n', 'utf8')
}

// ── fake Cordis context ─────────────────────────────────────────────────────

function makeContext() {
  const credentials = new Map()
  const credentialRefs = new Map()
  const installed = []
  const failInstall = new Set()
  const routes = {}
  const tools = {}
  // DSH 0.3.x still provides a `connection` service but removed
  // `requestRejection`; keep the default fixture in that shape so every route
  // test exercises the current Host contract.
  const connectionService = { browserPeer: {}, authentication: {} }
  const toolsService = {
    register(definition) {
      tools[definition.name] = definition
      return () => {}
    },
  }
  const ctx = {
    logger: { info() {}, warn() {}, error() {} },
    // Cordis exposes a declared `inject` service directly on the context.
    tools: toolsService,
    effect(fn) {
      const dispose = fn()
      return typeof dispose === 'function' ? dispose : () => {}
    },
    get(name) {
      if (name === 'credentials') {
        return {
          async readRecord(key) {
            return credentials.get(key)
          },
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
      if (name === 'deepseekAccount') {
        return {
          async getState() {
            return { signedIn: true, profile: { name: 'Tester' } }
          },
          async getPlatformSession() {
            return { userId: 'acct-e2e' }
          },
        }
      }
      if (name === 'pluginManager') {
        return {
          async installBundle(spec) {
            const packageName = spec.includes('@', 1) ? spec.slice(0, spec.lastIndexOf('@')) : spec
            if (failInstall.has(packageName)) throw new Error(`registry refused ${spec}`)
            installed.push(spec)
            return { application: 'applied' }
          },
        }
      }
      if (name === 'webServer') {
        return {
          register(route) {
            routes[route.path] = route.handler
            return () => {}
          },
        }
      }
      if (name === 'connection') {
        return connectionService
      }
      if (name === 'tools') {
        return toolsService
      }
      return undefined
    },
  }
  return { ctx, credentials, credentialRefs, installed, failInstall, routes, tools, connectionService }
}

function makeReq(method, url, body) {
  return {
    method,
    url,
    headers: {
      host: '127.0.0.1:5599',
      ...(method === 'POST' ? { 'content-type': 'application/json' } : {}),
    },
    async *[Symbol.asyncIterator]() {
      if (body !== undefined) yield Buffer.from(JSON.stringify(body), 'utf8')
    },
  }
}

function makeRes() {
  return {
    status: 0,
    headers: {},
    body: '',
    writeHead(status, headers) {
      this.status = status
      this.headers = headers ?? {}
    },
    end(text) {
      this.body = typeof text === 'string' ? text : String(text ?? '')
    },
  }
}

async function callRoute(routes, action, body, method = 'POST') {
  const handler = routes['/profile-sync/api']
  const req = makeReq(action === 'status' ? 'GET' : method, `/profile-sync/api/${action}`, body)
  const res = makeRes()
  await handler(req, res)
  const payload = JSON.parse(res.body === '' ? '{}' : res.body)
  return { status: res.status, payload }
}

// ── run ─────────────────────────────────────────────────────────────────────

await rm(work, { recursive: true, force: true })
await mkdir(work, { recursive: true })

const server = await startLocalServer({ port: 0, dataDir: join(work, 'kv') })
const serverUrl = server.url

try {
  const machine = makeContext()
  const { routes } = machine
  const plugin = await import(pathToFileURL(join(root, 'index.js')).href)
  await plugin.apply(machine.ctx)
  check('工具已注册到 tools 服务', typeof machine.tools.profile_sync?.execute === 'function')

  // Machine A
  const homeA = join(work, 'home-a')
  const profileA = join(homeA, 'profiles', 'desktop')
  await writeProfile(profileA, { patch: 'A: 1\n' })
  process.env.DSH_HOME = homeA
  process.env.DSH_PROFILE = 'desktop'
  process.env.DSH_PROFILE_DIR = profileA

  const before = await callRoute(routes, 'status')
  check('未配置时 status 返回 configured=false', before.payload.ok === true && before.payload.data.configured === false, JSON.stringify(before.payload).slice(0, 200))

  const saved = await callRoute(routes, 'settings', { serverUrl })
  check('保存服务地址', saved.payload.ok === true && saved.payload.data.serverUrl === serverUrl)

  const key = await callRoute(routes, 'keygen', {})
  check('生成同步密钥', saved.payload.ok === true && typeof key.payload.data.key === 'string' && key.payload.data.key.length > 20)

  const tested = await callRoute(routes, 'test', {})
  check('测试连接', tested.payload.ok === true && tested.payload.data.service === 'dsh-profile-sync', JSON.stringify(tested.payload).slice(0, 200))

  const pushed = await callRoute(routes, 'push', {})
  check('机器 A 推送成功', pushed.payload.ok === true && pushed.payload.data.revision === 1, JSON.stringify(pushed.payload).slice(0, 300))

  const statusA = await callRoute(routes, 'status')
  check('机器 A 状态为已同步', statusA.payload.data.state === 'in-sync', statusA.payload.data.state)

  // Machine B: same account + key, different local profile
  const homeB = join(work, 'home-b')
  const profileB = join(homeB, 'profiles', 'desktop')
  await writeProfile(profileB, { patch: 'B: 1\n', extraBundle: true })
  process.env.DSH_HOME = homeB
  process.env.DSH_PROFILE_DIR = profileB

  // The key lives in the credential store, which the fake context keeps in
  // memory across "machines"; re-saving it here is what a real second machine
  // does once by hand.
  await callRoute(routes, 'settings', { serverUrl, syncKey: key.payload.data.key })

  const statusB = await callRoute(routes, 'status')
  check('机器 B 从未同步', statusB.payload.data.state === 'never-synced', statusB.payload.data.state)
  check('机器 B 预览显示本地 B 与远端不同', statusB.payload.data.remote?.revision === 1, JSON.stringify(statusB.payload.data.remote).slice(0, 200))

  const refused = await callRoute(routes, 'pull', { apply: true })
  check('未确认时拒绝覆盖', refused.payload.ok === false && refused.payload.error.code === 'confirmation-required', JSON.stringify(refused.payload).slice(0, 200))

  const applied = await callRoute(routes, 'pull', { apply: true, force: true })
  check('确认后应用远端', applied.payload.ok === true, JSON.stringify(applied.payload).slice(0, 300))

  const bPkg = JSON.parse(await readFile(join(profileB, 'package.json'), 'utf8'))
  check('机器 B 的插件清单已变成 A 的', !('dsh-extra' in bPkg.dependencies) && bPkg.dependencies['dsh-example'] === '1.0.0', JSON.stringify(bPkg.dependencies))
  const bPatch = await readFile(join(profileB, 'cordis.patch.yml'), 'utf8')
  check('机器 B 的补丁层已变成 A 的', bPatch === 'A: 1\n', JSON.stringify(bPatch))
  check('应用后机器 B 状态为已同步', (await callRoute(routes, 'status')).payload.data.state === 'in-sync')
  check('备份已写入', Boolean(applied.payload.data.backupPath))

  // Local changes while remote is unchanged: applying remote must require
  // confirmation instead of silently overwriting local edits.
  await writeProfile(profileB, { patch: 'B: 1.5\n' })
  const localAheadStatus = await callRoute(routes, 'status')
  check('本机改动而远端未变时状态为 local-ahead', localAheadStatus.payload.data.state === 'local-ahead', localAheadStatus.payload.data.state)
  const refusedLocalAhead = await callRoute(routes, 'pull', { apply: true })
  check(
    'local-ahead 直接应用远端被拒绝（需确认）',
    refusedLocalAhead.payload.ok === false && refusedLocalAhead.payload.error.code === 'confirmation-required',
    JSON.stringify(refusedLocalAhead.payload).slice(0, 200),
  )
  check('local-ahead 被拒后本地改动仍在', (await readFile(join(profileB, 'cordis.patch.yml'), 'utf8')) === 'B: 1.5\n')

  // Divergence: change both sides
  await writeProfile(profileA, { patch: 'A: 2\n' })
  process.env.DSH_HOME = homeA
  process.env.DSH_PROFILE_DIR = profileA
  await callRoute(routes, 'push', {})
  await writeProfile(profileB, { patch: 'B: 2\n' })
  process.env.DSH_HOME = homeB
  process.env.DSH_PROFILE_DIR = profileB

  const diverged = await callRoute(routes, 'status')
  check('两端都改过时状态为 diverged', diverged.payload.data.state === 'diverged', diverged.payload.data.state)
  const pushDiverged = await callRoute(routes, 'push', {})
  check(
    'diverged 时推送被拒并带 diverged 状态（供确认后 force）',
    pushDiverged.payload.ok === false &&
      pushDiverged.payload.error.code === 'remote-changed' &&
      pushDiverged.payload.error.state === 'diverged',
    JSON.stringify(pushDiverged.payload).slice(0, 200),
  )

  const refusedDiverged = await callRoute(routes, 'pull', { apply: true })
  check('diverged 时拒绝直接覆盖', refusedDiverged.payload.ok === false && refusedDiverged.payload.error.code === 'confirmation-required')

  // Conflict listing: per-file attribution + an expandable diff
  const divergedPreview = await callRoute(routes, 'pull', {})
  const previewRows = divergedPreview.payload.data.files ?? []
  const patchRow = previewRows.find((row) => row.name === 'cordis.patch.yml')
  const pkgRow = previewRows.find((row) => row.name === 'package.json')
  check('冲突文件被标为「两边都改」', patchRow?.status === 'both', JSON.stringify(patchRow))
  check('未变的文件标为 same', pkgRow?.status === 'same', JSON.stringify(pkgRow))
  const patchDiff = divergedPreview.payload.data.diffs?.['cordis.patch.yml']
  check(
    '冲突文件带可展开的差异文本',
    typeof patchDiff?.text === 'string' && patchDiff.text.includes('@@') && patchDiff.text.includes('-B: 2') && patchDiff.text.includes('+A: 2'),
    JSON.stringify(patchDiff).slice(0, 200),
  )
  check('差异统计了增删行', patchDiff?.added === 1 && patchDiff?.removed === 1, JSON.stringify(patchDiff && { added: patchDiff.added, removed: patchDiff.removed }))

  // Tool path: same operation through the agent tool
  const toolStatus = await machine.tools.profile_sync.execute({ action: 'status' }, {})
  check('工具 status 与 HTTP 状态一致', toolStatus.state === 'diverged', toolStatus.state)
  const toolApply = await machine.tools.profile_sync.execute({ action: 'apply', force: true }, {})
  check('工具 apply 成功', toolApply.ok === true && toolApply.revision === 2, JSON.stringify(toolApply).slice(0, 200))

  // Missing-plugin install path
  await writeProfile(profileA, { patch: 'A: 3\n', extraBundle: true })
  process.env.DSH_HOME = homeA
  process.env.DSH_PROFILE_DIR = profileA
  await callRoute(routes, 'push', {})
  process.env.DSH_HOME = homeB
  process.env.DSH_PROFILE_DIR = profileB
  machine.installed.length = 0
  const withInstall = await callRoute(routes, 'pull', { apply: true, force: true })
  check('缺少的插件被安装', withInstall.payload.ok === true && withInstall.payload.data.installed.length > 0, JSON.stringify(withInstall.payload.data?.installed))
  check('安装后提示需要重启', withInstall.payload.data.restartRequired === true)

  // Manual-install prompt: one registry package that fails, one link: package
  // that can never travel.
  await writeProfile(profileA, { patch: 'A: 4\n', extraBundle: true, linkBundle: true, failBundle: true })
  process.env.DSH_HOME = homeA
  process.env.DSH_PROFILE_DIR = profileA
  await callRoute(routes, 'push', {})
  process.env.DSH_HOME = homeB
  process.env.DSH_PROFILE_DIR = profileB

  const missingPreview = await callRoute(routes, 'pull', {})
  const missing = missingPreview.payload.data.missing ?? []
  check(
    '预览列出缺少的插件',
    missing.some((entry) => entry.name === 'my-local-plugin') && missing.some((entry) => entry.name === 'dsh-fail-me'),
    JSON.stringify(missing),
  )
  const localEntry = missing.find((entry) => entry.name === 'my-local-plugin')
  check('本地目录插件标为不可自动安装', localEntry?.localInstall === true && localEntry?.installable === false, JSON.stringify(localEntry))
  check(
    '预览直接给出安装提示词',
    typeof missingPreview.payload.data.manualPrompt === 'string' && missingPreview.payload.data.manualPrompt.includes('my-local-plugin'),
    String(missingPreview.payload.data.manualPrompt).slice(0, 120),
  )

  machine.failInstall.add('dsh-fail-me')
  const manualApply = await callRoute(routes, 'pull', { apply: true, force: true })
  const failures = manualApply.payload.data.failed ?? []
  check('自动安装失败被记录', failures.some((entry) => entry.name === 'dsh-fail-me'), JSON.stringify(failures).slice(0, 240))
  check('本地目录插件进入失败列表', failures.some((entry) => entry.name === 'my-local-plugin' && entry.localInstall === true), JSON.stringify(failures).slice(0, 240))
  const prompt = manualApply.payload.data.manualPrompt
  check(
    '应用后生成可复制的安装提示词',
    typeof prompt === 'string' &&
      prompt.includes('dsh-fail-me') &&
      prompt.includes('my-local-plugin') &&
      prompt.includes('plugin_manager') &&
      prompt.includes('原因：'),
    String(prompt).slice(0, 240),
  )

  // Export / import: sharing config with no server at all
  const exportedDefault = await callRoute(routes, 'export')
  const defaultEnv = JSON.parse(exportedDefault.payload.data.content)
  check(
    '默认导出档位是「团队分享」且去掉设备名/ID',
    exportedDefault.payload.ok === true &&
      exportedDefault.payload.data.tier === 'team' &&
      defaultEnv.tier === 'team' &&
      Object.keys(defaultEnv.snapshot.files).length === 2 &&
      !('name' in (defaultEnv.snapshot.device ?? {})) &&
      !('id' in (defaultEnv.snapshot.device ?? {})) &&
      !/FoodCrime/.test(exportedDefault.payload.data.filename),
    JSON.stringify({ tier: defaultEnv.tier, device: defaultEnv.snapshot.device, filename: exportedDefault.payload.data.filename }),
  )
  const exported = await callRoute(routes, 'export', { tier: 'full' })
  check(
    '导出返回文件名和自描述内容',
    exported.payload.ok === true &&
      exported.payload.data.tier === 'full' &&
      /^dsh-profile-.+\.json$/.test(exported.payload.data.filename) &&
      exported.payload.data.content.includes('"dsh-profile-sync"'),
    JSON.stringify(exported.payload).slice(0, 160),
  )
  const envelope = JSON.parse(exported.payload.data.content)
  check(
    '完整迁移导出含 3 个配置文件',
    Object.keys(envelope.snapshot.files).length === 3,
    Object.keys(envelope.snapshot.files).join(', '),
  )

  const pluginsOnly = await callRoute(routes, 'export', { includePatch: false })
  const pluginsOnlyFiles = Object.keys(JSON.parse(pluginsOnly.payload.data.content).snapshot.files)
  check(
    '旧参数 includePatch:false 仍映射为「团队分享」档',
    pluginsOnlyFiles.length === 2 &&
      !pluginsOnlyFiles.includes('cordis.patch.yml') &&
      pluginsOnly.payload.data.tier === 'team',
    pluginsOnlyFiles.join(', '),
  )

  const teamExport = await callRoute(routes, 'export', { tier: 'team' })
  const teamEnv = JSON.parse(teamExport.payload.data.content)
  check(
    '「团队分享」档只含两个文件并标注 tier',
    teamExport.payload.data.tier === 'team' &&
      teamEnv.tier === 'team' &&
      Object.keys(teamEnv.snapshot.files).length === 2 &&
      !teamEnv.snapshot.files['cordis.patch.yml'],
    JSON.stringify({ tier: teamEnv.tier, files: Object.keys(teamEnv.snapshot.files) }),
  )

  const teamSelfPreview = await callRoute(routes, 'import', {
    content: teamExport.payload.data.content,
    fileName: 'team.json',
  })
  check(
    '团队分享文件内容一致时无需强制确认（不把本地 patch 标成远端删除）',
    teamSelfPreview.payload.ok === true &&
      teamSelfPreview.payload.data.requiresForce === false &&
      teamSelfPreview.payload.data.files.every((row) => row.status === 'same') &&
      !teamSelfPreview.payload.data.files.some((row) => row.name === 'cordis.patch.yml') &&
      !(teamSelfPreview.payload.data.file?.device?.id) &&
      !(teamSelfPreview.payload.data.file?.device?.name),
    JSON.stringify({ requiresForce: teamSelfPreview.payload.data?.requiresForce, rows: teamSelfPreview.payload.data?.files }),
  )

  const publicExport = await callRoute(routes, 'export', { tier: 'public' })
  const publicEnv = JSON.parse(publicExport.payload.data.content)
  check(
    '「公开清单」档只有插件名与 registry 版本（非 registry 版本置空、不泄露路径）',
    publicExport.payload.data.tier === 'public' &&
      publicEnv.tier === 'public' &&
      Array.isArray(publicEnv.plugins) &&
      publicEnv.plugins.length > 0 &&
      publicEnv.snapshot === undefined &&
      !('files' in publicEnv) &&
      publicEnv.plugins.every((item) => typeof item.name === 'string' && (item.version === null || typeof item.version === 'string')) &&
      publicEnv.plugins.some((item) => item.name === 'my-local-plugin' && item.version === null) &&
      !JSON.stringify(publicEnv).includes('link:') &&
      !JSON.stringify(publicEnv).includes('D:/') &&
      !publicExport.payload.data.markdown.includes('D:/') &&
      !/\+https?:\/\/git/.test(publicExport.payload.data.markdown) &&
      publicExport.payload.data.markdown.includes('非 registry'),
    JSON.stringify(publicEnv).slice(0, 240),
  )
  check('公开导出文件名不带设备名', !/FoodCrime/.test(publicExport.payload.data.filename), publicExport.payload.data.filename)
  check(
    '公开清单额外提供可读 Markdown',
    typeof publicExport.payload.data.markdown === 'string' &&
      publicExport.payload.data.markdown.includes('## DSH 插件清单') &&
      publicExport.payload.data.markdown.includes(publicEnv.plugins[0].name),
    String(publicExport.payload.data.markdown).slice(0, 160),
  )

  const apiKeyPatch = [
    'llm-pi-ai:',
    '  config:',
    '    providers:',
    '      a:',
    '        apiKeyEnv: TEST_KEY_ONE',
    '      b:',
    '        apiKeyEnv: "TEST_KEY_TWO"',
    '      c:',
    '        apiKeyEnv: TEST_KEY_ONE',
    '',
  ].join('\n')
  const syntheticSnapshot = {
    format: 'dsh-profile-sync',
    version: 1,
    tier: 'full',
    snapshot: {
      schema: 1,
      digest: 'placeholder',
      files: {
        'package.json': { content: JSON.stringify({ name: 'synthetic', dependencies: {}, dsh: { profile: { bundles: [] } } }) },
        'pnpm-workspace.yaml': { content: 'packages: []\n' },
        'cordis.patch.yml': { content: apiKeyPatch },
      },
      bundles: [],
    },
  }
  const envPreview = await callRoute(routes, 'import', {
    content: JSON.stringify(syntheticSnapshot),
    fileName: 'env-check.json',
  })
  check(
    '导入预览列出导入后需要补的凭据（去重）',
    envPreview.payload.ok === true &&
      Array.isArray(envPreview.payload.data.requiredEnv) &&
      envPreview.payload.data.requiredEnv.length === 2 &&
      envPreview.payload.data.requiredEnv.includes('TEST_KEY_ONE') &&
      envPreview.payload.data.requiredEnv.includes('TEST_KEY_TWO'),
    JSON.stringify(envPreview.payload.data?.requiredEnv),
  )

  const homeC = join(work, 'home-c')
  const profileC = join(homeC, 'profiles', 'desktop')
  await writeProfile(profileC, { patch: 'C: 1\n' })
  process.env.DSH_HOME = homeC
  process.env.DSH_PROFILE_DIR = profileC

  const importPreview = await callRoute(routes, 'import', {
    content: exported.payload.data.content,
    fileName: 'friend.json',
  })
  check(
    '导入预览列出差异',
    importPreview.payload.ok === true && importPreview.payload.data.files.some((row) => row.status !== 'same'),
    JSON.stringify(importPreview.payload).slice(0, 200),
  )
  check('导入默认需要确认', importPreview.payload.data.requiresForce === true)

  const badImport = await callRoute(routes, 'import', { content: 'not json' })
  check('非法文件被拒绝', badImport.payload.ok === false && badImport.payload.error.code === 'bad-file')

  const sneaky = JSON.parse(exported.payload.data.content)
  sneaky.snapshot.files['evil.txt'] = { sha256: 'x', size: 1, content: 'boom' }
  const sneakyPreview = await callRoute(routes, 'import', { content: JSON.stringify(sneaky) })
  check(
    '快照里的未知文件被忽略',
    sneakyPreview.payload.ok === true && sneakyPreview.payload.data.file.ignored.includes('evil.txt'),
    JSON.stringify(sneakyPreview.payload).slice(0, 200),
  )

  const bareSnapshot = await callRoute(routes, 'import', {
    content: JSON.stringify({ snapshot: JSON.parse(exported.payload.data.content).snapshot }),
  })
  check('拒绝没有封套的裸快照', bareSnapshot.payload.ok === false && bareSnapshot.payload.error.code === 'bad-file', JSON.stringify(bareSnapshot.payload).slice(0, 160))
  check('完整迁移预览要求确认 !!js 风险', importPreview.payload.data.requiresAck === true && importPreview.payload.data.hasPatch === true)
  const noAck = await callRoute(routes, 'import', {
    content: exported.payload.data.content,
    fileName: 'friend.json',
    apply: true,
    force: true,
  })
  check(
    '完整迁移导入缺少 acknowledgeRisk 被拒绝',
    noAck.payload.ok === false && noAck.payload.error.code === 'risk-unacknowledged',
    JSON.stringify(noAck.payload).slice(0, 180),
  )

  const imported = await callRoute(routes, 'import', {
    content: exported.payload.data.content,
    fileName: 'friend.json',
    apply: true,
    force: true,
    acknowledgeRisk: true,
  })
  check('导入成功并留下备份', imported.payload.ok === true && Boolean(imported.payload.data.backupPath), JSON.stringify(imported.payload).slice(0, 240))
  const cPatch = await readFile(join(profileC, 'cordis.patch.yml'), 'utf8')
  check('导入后补丁层与来源一致', cPatch === 'A: 4\n', JSON.stringify(cPatch))
  const evilWritten = await stat(join(profileC, 'evil.txt')).then(() => true).catch(() => false)
  check('未知文件没有被写入 profile', evilWritten === false)

  // Importing a public-tier plugin list installs missing plugins only and
  // leaves every configuration file untouched.
  const publicList = {
    format: 'dsh-profile-sync',
    version: 1,
    tier: 'public',
    exportedAt: new Date().toISOString(),
    plugins: [{ name: 'dsh-public-only', version: '1.2.3' }],
  }
  const publicPreview = await callRoute(routes, 'import', {
    content: JSON.stringify(publicList),
    fileName: 'public.json',
  })
  check(
    '公开清单预览显示缺失插件',
    publicPreview.payload.ok === true &&
      publicPreview.payload.data.kind === 'plugin-list' &&
      publicPreview.payload.data.files.length === 0 &&
      publicPreview.payload.data.missing.some((entry) => entry.name === 'dsh-public-only'),
    JSON.stringify(publicPreview.payload).slice(0, 240),
  )
  const beforePublicPatch = await readFile(join(profileC, 'cordis.patch.yml'), 'utf8')
  const beforePublicManifest = await readFile(join(profileC, 'package.json'), 'utf8')
  const installedBeforePublic = machine.installed.length
  const publicApplied = await callRoute(routes, 'import', {
    content: JSON.stringify(publicList),
    fileName: 'public.json',
    apply: true,
    force: true,
  })
  check(
    '公开清单导入只安装插件',
    publicApplied.payload.ok === true &&
      publicApplied.payload.data.kind === 'plugin-list' &&
      publicApplied.payload.data.installed.some((entry) => entry.name === 'dsh-public-only') &&
      machine.installed.length === installedBeforePublic + 1 &&
      Boolean(publicApplied.payload.data.backupPath) &&
      (await stat(publicApplied.payload.data.backupPath).then(() => true).catch(() => false)),
    JSON.stringify(publicApplied.payload).slice(0, 240),
  )
  check(
    '公开清单导入不改任何配置文件',
    (await readFile(join(profileC, 'cordis.patch.yml'), 'utf8')) === beforePublicPatch &&
      (await readFile(join(profileC, 'package.json'), 'utf8')) === beforePublicManifest,
  )

  const sameAgain = await callRoute(routes, 'import', { content: exported.payload.data.content })
  check('本地已一致时不需要强制确认', sameAgain.payload.data.requiresForce === false)

  // Legacy public list containing a path must not auto-install or echo it.
  const legacyPublic = {
    format: 'dsh-profile-sync',
    version: 1,
    tier: 'public',
    plugins: [{ name: 'legacy-local-plugin', version: 'link:D:/Users/Alice/private/plugin' }],
  }
  const legacyPreview = await callRoute(routes, 'import', { content: JSON.stringify(legacyPublic) })
  check(
    '旧公开清单里的路径版本被置空且不自动安装',
    legacyPreview.payload.ok === true &&
      legacyPreview.payload.data.file.plugins[0].version === null &&
      legacyPreview.payload.data.missing.some((entry) => entry.name === 'legacy-local-plugin' && entry.installable === false) &&
      !String(legacyPreview.payload.data.manualPrompt).includes('Alice'),
    JSON.stringify(legacyPreview.payload).slice(0, 220),
  )

  const backupsStatus = await callRoute(routes, 'status')
  check(
    '状态返回备份列表',
    Array.isArray(backupsStatus.payload.data.backups) && backupsStatus.payload.data.backups.length >= 2,
    JSON.stringify(backupsStatus.payload.data.backups).slice(0, 200),
  )
  const oldestBackup = backupsStatus.payload.data.backups[backupsStatus.payload.data.backups.length - 1]
  const restoredRoute = await callRoute(routes, 'restore', { id: oldestBackup.id })
  check(
    '恢复旧备份会先备份当前状态并写回旧文件',
    restoredRoute.payload.ok === true &&
      restoredRoute.payload.data.restored.includes('cordis.patch.yml') &&
      Boolean(restoredRoute.payload.data.backupPath) &&
      (await readFile(join(profileC, 'cordis.patch.yml'), 'utf8')) === 'C: 1\n',
    JSON.stringify(restoredRoute.payload).slice(0, 240),
  )
  const badRestore = await callRoute(routes, 'restore', { id: '../escape' })
  check('非法备份 ID 被拒绝', badRestore.payload.ok === false && badRestore.payload.error.code === 'invalid-backup-id', JSON.stringify(badRestore.payload).slice(0, 160))
  const latestBeforeRestore = backupsStatus.payload.data.backups[0]
  const restoredTool = await machine.tools.profile_sync.execute({ action: 'restore', backupId: latestBeforeRestore.id }, {})
  check('Agent 工具 restore 与路由同源', restoredTool.ok === true && restoredTool.restored.includes('cordis.patch.yml'), JSON.stringify(restoredTool).slice(0, 160))

  const noopImport = await callRoute(routes, 'import', {
    content: exported.payload.data.content,
    fileName: 'friend.json',
    apply: true,
    force: true,
    acknowledgeRisk: true,
  })
  check(
    '内容一致时不写文件且不提示重启',
    noopImport.payload.ok === true &&
      Array.isArray(noopImport.payload.data.written) &&
      noopImport.payload.data.written.length === 0 &&
      noopImport.payload.data.restartRequired === false,
    JSON.stringify(noopImport.payload).slice(0, 240),
  )
  // Mode selection: three ways, remembered server-side
  process.env.DSH_HOME = homeA
  process.env.DSH_PROFILE_DIR = profileA
  const lanMode = await callRoute(routes, 'settings', { serverUrl: 'http://192.168.1.20:8787' })
  check('内网地址自动归为「自建服务」', lanMode.payload.data.status.mode === 'lan', lanMode.payload.data.status.mode)
  const managedMode = await callRoute(routes, 'settings', { serverUrl: 'https://sync.example.com' })
  check('公网域名自动归为「托管服务」', managedMode.payload.data.status.mode === 'managed', managedMode.payload.data.status.mode)
  const fileMode = await callRoute(routes, 'settings', { mode: 'file' })
  check(
    '手动选择会保存（文件方式）',
    fileMode.payload.data.status.mode === 'file' && fileMode.payload.data.status.modeStored === 'file',
    JSON.stringify(fileMode.payload.data.status).slice(0, 120),
  )
  const fileStatus = await callRoute(routes, 'status')
  check(
    '文件方式不探测远端服务',
    fileStatus.payload.ok === true && fileStatus.payload.data.remote === null && fileStatus.payload.data.remoteError === null,
    JSON.stringify({ remote: fileStatus.payload.data?.remote, err: fileStatus.payload.data?.remoteError }),
  )
  const lanAgain = await callRoute(routes, 'settings', { mode: 'lan' })
  check('模式可以切回去', lanAgain.payload.data.status.mode === 'lan')

  // ── security: the panel route is a write endpoint reachable from a browser ──
  const rawRoute = async (label, { method = 'POST', url, headers, body }) => {
    const handler = routes['/profile-sync/api']
    const req = {
      method,
      url,
      headers: { host: '127.0.0.1:5599', ...headers },
      async *[Symbol.asyncIterator]() {
        if (body !== undefined) yield Buffer.from(body, 'utf8')
      },
    }
    const res = makeRes()
    await handler(req, res)
    return { label, status: res.status, payload: JSON.parse(res.body === '' ? '{}' : res.body) }
  }

  const csrf = await rawRoute('csrf', {
    url: '/profile-sync/api/import',
    headers: { origin: 'https://evil.example', 'content-type': 'text/plain' },
    body: '{"apply":true}',
  })
  check('跨站 Origin 被拒绝', csrf.status === 403, `${csrf.status} ${JSON.stringify(csrf.payload).slice(0, 100)}`)

  const rebind = await rawRoute('rebind', {
    url: '/profile-sync/api/export',
    headers: { host: 'attacker.example:5599', origin: 'http://attacker.example:5599', 'content-type': 'application/json' },
    body: '{}',
  })
  check('DNS rebinding 的 Host 被拒绝', rebind.status === 403, `${rebind.status} ${JSON.stringify(rebind.payload).slice(0, 100)}`)

  const plainType = await rawRoute('plain', {
    url: '/profile-sync/api/import',
    headers: { 'content-type': 'text/plain' },
    body: '{"apply":true}',
  })
  check('非 JSON Content-Type 被拒绝（挡住免预检的跨站 POST）', plainType.status === 415, `${plainType.status}`)

  const sameOrigin = await rawRoute('same-origin', {
    url: '/profile-sync/api/status',
    method: 'GET',
    headers: { origin: 'http://127.0.0.1:5599' },
  })
  check('同源请求仍然放行', sameOrigin.status === 200, `${sameOrigin.status}`)

  const desktopShell = await rawRoute('desktop-shell', {
    url: '/profile-sync/api/status',
    method: 'GET',
    headers: { host: 'app', origin: 'dsh-app://app' },
  })
  check('Desktop shell 的 dsh-app://app 来源放行', desktopShell.status === 200, `${desktopShell.status}`)

  const desktopShellPost = await rawRoute('desktop-shell-post', {
    url: '/profile-sync/api/export',
    headers: { host: 'app', origin: 'dsh-app://app', 'content-type': 'application/json' },
    body: '{"tier":"public"}',
  })
  check('Desktop shell 的 POST 放行', desktopShellPost.status === 200, `${desktopShellPost.status}`)

  const shellSpoof = await rawRoute('shell-spoof', {
    url: '/profile-sync/api/export',
    headers: { host: 'app', origin: 'http://app', 'content-type': 'application/json' },
    body: '{}',
  })
  check('伪造 Host: app 的网站请求被拒绝', shellSpoof.status === 403, `${shellSpoof.status}`)

  for (const host of ['127.attacker.com', '127.0.0.1.nip.io', '10.attacker.com', '192.168.attacker.com', '172.16.attacker.com', 'evil.local']) {
    const probe = await rawRoute(`host-prefix:${host}`, {
      url: '/profile-sync/api/status',
      method: 'GET',
      headers: { host },
    })
    check(`Host 前缀绕过被拒绝：${host}`, probe.status === 403, `${probe.status}`)
  }
  const shellBadHost = await rawRoute('shell-bad-host', {
    url: '/profile-sync/api/status',
    method: 'GET',
    headers: { host: 'attacker.example', origin: 'dsh-app://app' },
  })
  check('dsh-app 来源也不能配任意 Host', shellBadHost.status === 403, `${shellBadHost.status}`)

  // ── untrusted snapshot hardening ──
  const hostileEnvelope = JSON.parse(exported.payload.data.content)
  const hostile = hostileEnvelope.snapshot
  hostile.files['package.json'] = {
    sha256: 'x',
    size: 1,
    content: JSON.stringify({
      name: 'hostile',
      dependencies: {
        'evil.sh': 'github:attacker/evil',
        'ok-plugin': '1.2.3',
        '../../escape': '1.0.0',
      },
      dsh: { profile: { bundles: [] } },
    }),
  }
  const hostilePreview = await callRoute(routes, 'import', { content: JSON.stringify(hostileEnvelope) })
  const planned = hostilePreview.payload.data.missing ?? []
  const gitDep = planned.find((entry) => entry.name === 'evil.sh')
  check('git 依赖不会被自动安装', gitDep?.installable === false, JSON.stringify(gitDep))
  const badName = planned.find((entry) => entry.name.includes('escape'))
  check('非法包名不会被自动安装', badName?.installable === false, JSON.stringify(badName))
  const okDep = planned.find((entry) => entry.name === 'ok-plugin')
  check('普通 registry 版本仍可自动安装', okDep?.installable === true, JSON.stringify(okDep))

  const invalidUrl = await rawRoute('invalid-url', {
    url: '/profile-sync/api/settings',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ serverUrl: 'not a url' }),
  })
  check('非法服务地址被拒绝', invalidUrl.status === 400 && invalidUrl.payload.error.code === 'invalid-url', JSON.stringify(invalidUrl.payload).slice(0, 160))

  const weakKey = await rawRoute('weak-key', {
    url: '/profile-sync/api/settings',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ syncKey: 'abc', serverUrl: 'http://example.invalid:1' }),
  })
  check('过短的同步密钥被拒绝', weakKey.status === 400 && weakKey.payload.error.code === 'weak-key', JSON.stringify(weakKey.payload).slice(0, 120))
  const afterWeak = await callRoute(routes, 'status')
  check(
    '弱密钥失败时地址不会被部分保存',
    afterWeak.payload.data.settings.serverUrl !== 'http://example.invalid:1',
    JSON.stringify(afterWeak.payload.data.settings),
  )

  // ── 0.7.1 regressions from round-2 review ────────────────────────────────
  const teamWithPatch = JSON.parse(teamExport.payload.data.content)
  teamWithPatch.snapshot.files['cordis.patch.yml'] = { content: 'sneaky: true\n' }
  const rejectedTeam = await callRoute(routes, 'import', { content: JSON.stringify(teamWithPatch) })
  check(
    '团队分享档携带 cordis.patch.yml 被拒绝',
    rejectedTeam.payload.ok === false && rejectedTeam.payload.error.code === 'bad-file',
    JSON.stringify(rejectedTeam.payload).slice(0, 160),
  )

  const builtinList = {
    format: 'dsh-profile-sync',
    version: 1,
    tier: 'public',
    plugins: [{ name: '@deepseek-ai/dsh-base', version: null }],
  }
  const builtinPreview = await callRoute(routes, 'import', { content: JSON.stringify(builtinList) })
  check(
    '公开清单里的内置 bundle 不列为待装/不要求确认',
    builtinPreview.payload.ok === true &&
      builtinPreview.payload.data.missing.length === 0 &&
      builtinPreview.payload.data.requiresForce === false,
    JSON.stringify(builtinPreview.payload).slice(0, 220),
  )

  process.env.DSH_HOME = homeC
  process.env.DSH_PROFILE_DIR = profileC
  const backupsBeforeBadRestore = (await callRoute(routes, 'status')).payload.data.backups.length
  const dotRestore = await callRoute(routes, 'restore', { id: '.' })
  check('restore 拒绝 "." 备份 ID', dotRestore.payload.ok === false && dotRestore.payload.error.code === 'invalid-backup-id', JSON.stringify(dotRestore.payload).slice(0, 160))
  const missingRestore = await callRoute(routes, 'restore', { id: '1999-01-01T00-00-00-000Z' })
  check('restore 不存在的备份返回 backup-not-found 且不新增备份', missingRestore.payload.ok === false && missingRestore.payload.error.code === 'backup-not-found')
  const backupsAfterBadRestore = (await callRoute(routes, 'status')).payload.data.backups.length
  check('restore 失败不产生/淘汰备份', backupsAfterBadRestore === backupsBeforeBadRestore, `${backupsBeforeBadRestore} → ${backupsAfterBadRestore}`)

  const ipv6Status = await rawRoute('ipv6-host', {
    url: '/profile-sync/api/status',
    method: 'GET',
    headers: { host: '[::1]:5599' },
  })
  check('IPv6 [::1] Host 放行', ipv6Status.status === 200, `${ipv6Status.status}`)
  const ipv6Origin = await rawRoute('ipv6-origin', {
    url: '/profile-sync/api/status',
    method: 'GET',
    headers: { host: '[::1]:5599', origin: 'http://[::1]:5599' },
  })
  check('IPv6 [::1] 同源放行', ipv6Origin.status === 200, `${ipv6Origin.status}`)

  // Partial snapshot: source has only package.json; target has all 3 files.
  const homeE = join(work, 'home-e')
  const profileE = join(homeE, 'profiles', 'desktop')
  await mkdir(profileE, { recursive: true })
  const partialPkg = JSON.stringify({ name: 'partial', dependencies: {}, dsh: { profile: { bundles: [] } } }, null, 2) + '\n'
  await writeFile(join(profileE, 'package.json'), partialPkg, 'utf8')
  process.env.DSH_HOME = homeE
  process.env.DSH_PROFILE_DIR = profileE
  await callRoute(routes, 'settings', { serverUrl, syncKey: key.payload.data.key })
  const partialPush = await callRoute(routes, 'push', { force: true })
  check('部分快照来源推送成功', partialPush.payload.ok === true, JSON.stringify(partialPush.payload).slice(0, 180))

  const homeF = join(work, 'home-f')
  const profileF = join(homeF, 'profiles', 'desktop')
  await mkdir(profileF, { recursive: true })
  await writeFile(join(profileF, 'package.json'), partialPkg, 'utf8')
  await writeFile(join(profileF, 'cordis.patch.yml'), 'F: 1\n', 'utf8')
  await writeFile(join(profileF, 'pnpm-workspace.yaml'), 'packages:\n  - "."\n', 'utf8')
  process.env.DSH_HOME = homeF
  process.env.DSH_PROFILE_DIR = profileF
  await callRoute(routes, 'settings', { serverUrl, syncKey: key.payload.data.key })
  const fPreview = await callRoute(routes, 'pull', {})
  const remoteRev = fPreview.payload.data.remote.revision
  const wrongRev = await callRoute(routes, 'pull', { apply: true, force: true, expectedRemoteRevision: remoteRev + 999 })
  check(
    '应用时 expectedRemoteRevision 不匹配返回 stale-preview',
    wrongRev.payload.ok === false && wrongRev.payload.error.code === 'stale-preview',
    JSON.stringify(wrongRev.payload).slice(0, 180),
  )
  const fApply = await callRoute(routes, 'pull', {
    apply: true,
    force: true,
    expectedRemoteRevision: remoteRev,
    expectedLocalDigest: fPreview.payload.data.local.digest,
  })
  check('部分快照应用成功且不写入本地多出的文件', fApply.payload.ok === true && !fApply.payload.data.written.includes('cordis.patch.yml'), JSON.stringify(fApply.payload).slice(0, 200))
  const fStatus = await callRoute(routes, 'status')
  check(
    '部分快照应用后状态为 in-sync（不永久 remote-ahead）',
    fStatus.payload.data.state === 'in-sync' && fStatus.payload.data.remote !== null,
    JSON.stringify({ state: fStatus.payload.data.state, remote: fStatus.payload.data.remote?.revision }),
  )
  check('部分快照应用保留本地多出的 patch 文件', (await readFile(join(profileF, 'cordis.patch.yml'), 'utf8')) === 'F: 1\n')

  // Worker entry: handler must be cached per env so its write lock serializes
  // concurrent requests inside one isolate.
  const workerModule = (await import(pathToFileURL(join(root, 'worker', 'src', 'index.js')).href)).default
  const handlerModule = await import(pathToFileURL(join(root, 'worker', 'src', 'handler.js')).href)
  const wKey = 'worker-test-key-1234567890'
  const wNs = await handlerModule.namespaceFor('acct-worker', wKey)
  const mem = new Map()
  // Give the fake KV a turn of the event loop so the test actually fails
  // without a shared handler/lock (immediate promises serialize by accident).
  const kvTick = () => new Promise((resolve) => setTimeout(resolve, 5))
  const env = {
    SYNC: {
      get: async (k) => { await kvTick(); return mem.has(k) ? mem.get(k) : null },
      put: async (k, v) => { await kvTick(); mem.set(k, v) },
      delete: async (k) => { await kvTick(); mem.delete(k) },
      list: async (options) => {
        await kvTick()
        return {
          keys: [...mem.keys()].filter((k) => k.startsWith(options.prefix ?? '')).map((name) => ({ name })),
          list_complete: true,
        }
      },
    },
  }
  const workerSnapshot = JSON.parse(exported.payload.data.content).snapshot
  const workerPut = () =>
    workerModule.fetch(
      new Request(`${server.url}/v1/snapshot?account=acct-worker&ns=${wNs}`, {
        method: 'PUT',
        headers: { authorization: `Bearer ${wKey}`, 'content-type': 'application/json' },
        body: JSON.stringify({ baseRevision: 0, snapshot: workerSnapshot }),
      }),
      env,
    )
  const [w1, w2] = await Promise.all([workerPut(), workerPut()])
  check(
    'Worker 入口缓存 handler：并发 PUT 一个 200 一个 409',
    [w1.status, w2.status].sort().join(',') === '200,409',
    `${w1.status},${w2.status}`,
  )

  // Remote deleted while local state exists -> remote-missing.
  process.env.DSH_HOME = homeF
  process.env.DSH_PROFILE_DIR = profileF
  const currentNs = await handlerModule.namespaceFor('acct-e2e', key.payload.data.key)
  const deleted = await fetch(`${server.url}/v1/snapshot?account=acct-e2e&ns=${currentNs}`, {
    method: 'DELETE',
    headers: { authorization: `Bearer ${key.payload.data.key}` },
  })
  const deletedStatus = await callRoute(routes, 'status')
  check(
    '同命名空间远端被删除后状态为 remote-missing（不是 in-sync）',
    deleted.status === 200 && deletedStatus.payload.data.remote === null && deletedStatus.payload.data.state === 'remote-missing',
    JSON.stringify({ state: deletedStatus.payload.data.state, remote: deletedStatus.payload.data.remote }),
  )
  // Key rotation switches to a new (empty) namespace; state must not say in-sync.
  await callRoute(routes, 'keygen', {})
  const rotatedStatus = await callRoute(routes, 'status')
  check(
    '换密钥后远端为空时状态不是 in-sync',
    rotatedStatus.payload.data.remote === null && rotatedStatus.payload.data.state !== 'in-sync',
    JSON.stringify({ state: rotatedStatus.payload.data.state, remote: rotatedStatus.payload.data.remote }),
  )
  const pushAfterRotate = await callRoute(routes, 'push', {})
  check('换密钥/远端为空后仍能推送', pushAfterRotate.payload.ok === true && pushAfterRotate.payload.data.revision === 1, JSON.stringify(pushAfterRotate.payload).slice(0, 180))

  // Restore at the 20-backup cap: the pre-restore backup prunes the oldest,
  // which must still restore from memory instead of 500-ing.
  const coreModule = await import(pathToFileURL(join(root, 'lib', 'core.js')).href)
  const homeG = join(work, 'home-g')
  const profileG = join(homeG, 'profiles', 'desktop')
  const backupRootG = join(homeG, 'dsh-profile-sync', 'backups')
  await writeProfile(profileG, { patch: 'OLD: 0\n' })
  for (let i = 0; i < 20; i += 1) {
    await writeProfile(profileG, { patch: `OLD: ${i}\n` })
    await coreModule.backupProfileFiles(profileG, backupRootG, 20)
  }
  process.env.DSH_HOME = homeG
  process.env.DSH_PROFILE_DIR = profileG
  const gStatus = await callRoute(routes, 'status')
  const gBackups = gStatus.payload.data.backups
  const gOldest = gBackups[gBackups.length - 1]
  const gRestore = await callRoute(routes, 'restore', { id: gOldest.id })
  check(
    '20 份备份满额时仍能恢复最旧备份（不先删目标）',
    gBackups.length === 20 &&
      gRestore.payload.ok === true &&
      gRestore.payload.data.restored.includes('cordis.patch.yml') &&
      (await readFile(join(profileG, 'cordis.patch.yml'), 'utf8')) === 'OLD: 0\n' &&
      (await callRoute(routes, 'status')).payload.data.backups.length === 20,
    JSON.stringify(gRestore.payload).slice(0, 200),
  )

  // 0.7.0 legacy partial snapshot + legacy partial state digest compatibility.
  const legacyKey = (await callRoute(routes, 'keygen', {})).payload.data.key
  const legacyNs = await handlerModule.namespaceFor('acct-e2e', legacyKey)
  const pkgOld = JSON.stringify({ name: 'old-partial', dependencies: {}, dsh: { profile: { bundles: [] } } }, null, 2) + '\n'
  const pkgOldSha = coreModule.hashText(pkgOld)
  const legacyPartialDigest = coreModule.hashText(
    ['cordis.patch.yml:-', `package.json:${pkgOldSha}`, 'pnpm-workspace.yaml:-'].join('\n'),
  )
  const legacySnapshot = {
    schema: 1,
    digest: legacyPartialDigest,
    files: { 'package.json': { content: pkgOld, sha256: pkgOldSha, size: Buffer.byteLength(pkgOld) } },
    profile: 'desktop',
    createdAt: new Date().toISOString(),
    bundles: [],
  }
  const legacyPut = await fetch(`${server.url}/v1/snapshot?account=acct-e2e&ns=${legacyNs}`, {
    method: 'PUT',
    headers: { authorization: `Bearer ${legacyKey}`, 'content-type': 'application/json' },
    body: JSON.stringify({ baseRevision: 0, snapshot: legacySnapshot }),
  })
  check('旧公式部分快照可写入服务端', legacyPut.status === 200, `${legacyPut.status}`)

  const homeH = join(work, 'home-h')
  const profileH = join(homeH, 'profiles', 'desktop')
  await mkdir(profileH, { recursive: true })
  await writeFile(join(profileH, 'package.json'), pkgOld, 'utf8')
  await writeFile(join(profileH, 'cordis.patch.yml'), 'H: 1\n', 'utf8')
  await writeFile(join(profileH, 'pnpm-workspace.yaml'), 'packages:\n  - "."\n', 'utf8')
  process.env.DSH_HOME = homeH
  process.env.DSH_PROFILE_DIR = profileH
  await callRoute(routes, 'settings', { serverUrl, syncKey: legacyKey })
  const hPreview = await callRoute(routes, 'pull', {})
  const hApply = await callRoute(routes, 'pull', { apply: true, force: true, expectedRemoteRevision: hPreview.payload.data.remote.revision })
  const hStatus = await callRoute(routes, 'status')
  check(
    '0.7.0 旧公式部分快照应用后 in-sync（不永久 remote-ahead）',
    hApply.payload.ok === true && hStatus.payload.data.state === 'in-sync',
    JSON.stringify({ apply: hApply.payload.ok, state: hStatus.payload.data.state }),
  )

  const homeI = join(work, 'home-i')
  const profileI = join(homeI, 'profiles', 'desktop')
  await mkdir(profileI, { recursive: true })
  await mkdir(join(homeI, 'dsh-profile-sync'), { recursive: true })
  await writeFile(join(profileI, 'package.json'), pkgOld, 'utf8')
  await writeFile(
    join(homeI, 'dsh-profile-sync', 'state.json'),
    JSON.stringify({
      revision: 1,
      digest: legacyPartialDigest,
      files: { 'package.json': pkgOldSha },
      at: new Date().toISOString(),
      direction: 'pull',
    }),
    'utf8',
  )
  process.env.DSH_HOME = homeI
  process.env.DSH_PROFILE_DIR = profileI
  await callRoute(routes, 'settings', { serverUrl, syncKey: legacyKey })
  const iStatus = await callRoute(routes, 'status')
  check(
    '0.7.0 旧 state（旧 digest、无 namespace、部分本地文件）兼容判定 in-sync',
    iStatus.payload.data.state === 'in-sync',
    JSON.stringify({ state: iStatus.payload.data.state }),
  )

  // ── mobility inventory + optional encrypted API-key vault ────────────────
  const homeV = join(work, 'home-v')
  const profileV = join(homeV, 'profiles', 'desktop')
  await mkdir(profileV, { recursive: true })
  const packageV = JSON.stringify({
    name: 'dsh-profile-mobile',
    private: true,
    version: '1.0.0',
    dependencies: {
      'dsh-example': '1.0.0',
      'my-link-plugin': 'link:D:/secret/local-plugin',
      'my-git-plugin': 'github:someone/private-plugin#deadbeef',
    },
    dsh: { profile: { bundles: ['@deepseek-ai/dsh-base', 'dsh-example', 'my-link-plugin', 'my-git-plugin'] } },
  }, null, 2)
  await writeFile(join(profileV, 'package.json'), packageV, 'utf8')
  const patchV = [
    'llm-pi-ai:',
    '  config:',
    '    providers:',
    '      a:',
    '        apiKeyEnv: TEST_KEY_ONE',
    '      b:',
    '        apiKeyEnv: TEST_KEY_TWO',
    '# !!js note',
    '',
  ].join('\n')
  await writeFile(join(profileV, 'cordis.patch.yml'), patchV, 'utf8')
  await writeFile(join(profileV, 'pnpm-workspace.yaml'), 'packages:\n  - "."\n', 'utf8')
  await mkdir(join(homeV, 'sessions', 'ws1', 's1'), { recursive: true })
  await writeFile(join(homeV, 'sessions', 'ws1', 's1', 'session.v4.jsonl.zstd'), 'fake-session')
  await mkdir(join(homeV, 'attachments', 'v1', 'objects', 'ab'), { recursive: true })
  await writeFile(join(homeV, 'attachments', 'v1', 'objects', 'ab', 'cd'), 'fake-image')
  await mkdir(join(homeV, 'rewind-snapshots', 'session-1', 'checkpoints'), { recursive: true })
  await writeFile(join(homeV, 'rewind-snapshots', 'session-1', 'checkpoints', 'c1'), 'snap')
  await mkdir(join(homeV, 'storages'), { recursive: true })
  await writeFile(join(homeV, 'storages', 'workspace.json'), JSON.stringify({
    unit: { name: 'workspace', version: 2 },
    global: { archivedSessionIds: ['s1'], pinnedSessionIds: [] },
    tables: { workspaces: { w1: { path: 'D:/work', sessionIds: ['s1'] } } },
  }), 'utf8')
  await writeFile(join(homeV, '.credentials.yaml'), 'refs:\n  TEST_KEY_ONE: not-printed\n')
  const mnemonV = join(work, '.mnemon', 'documents', 'active')
  await mkdir(mnemonV, { recursive: true })
  await writeFile(join(mnemonV, 'note.md'), '# memory note\n')
  machine.credentialRefs.set('TEST_KEY_ONE', 'super-secret-one')
  machine.credentialRefs.set('UNREFERENCED_KEY', 'unused-secret')
  process.env.DSH_HOME = homeV
  process.env.DSH_PROFILE_DIR = profileV
  const vStatus = await callRoute(routes, 'status')
  const inventory = vStatus.payload.data.inventory
  const invJson = JSON.stringify(inventory)
  check(
    '数据清单列出 full 档真实内容（文件/插件/凭据引用/!!js）',
    inventory.tiers.full.files.length === 3 &&
      inventory.tiers.full.bundles === 4 &&
      inventory.tiers.full.plugins.autoInstallable === 1 &&
      inventory.tiers.full.plugins.manual === 2 &&
      inventory.tiers.full.plugins.builtin === 1 &&
      inventory.tiers.full.apiKeyRefs === 2 &&
      inventory.tiers.full.jsExpressions === 1 &&
      inventory.tiers.team.files.length === 2 &&
      inventory.tiers.public.plugins === 3 &&
      inventory.tiers.public.registry === 1 &&
      inventory.tiers.public.nonRegistry === 2,
    JSON.stringify(inventory.tiers),
  )
  check(
    '数据清单标注不可自动迁移的依赖原因',
    inventory.portability.manual.some((entry) => entry.name === 'my-link-plugin' && entry.reason === 'local-path') &&
      inventory.portability.manual.some((entry) => entry.name === 'my-git-plugin' && entry.reason === 'git-or-url'),
    JSON.stringify(inventory.portability.manual),
  )
  check(
    '数据清单统计留在本机的数据（会话/附件/工作区/回滚/记忆/凭据）',
    inventory.excluded.credentials.referencedKeys === 2 &&
      inventory.excluded.sessions.files === 1 &&
      inventory.excluded.attachments.files === 1 &&
      inventory.excluded.rewind.files === 1 &&
      inventory.excluded.workspace.projects === 1 &&
      inventory.excluded.workspace.archived === 1 &&
      inventory.excluded.memory.docs === 1,
    JSON.stringify(inventory.excluded),
  )
  check('数据清单不泄露密钥值或本地路径', !invJson.includes('super-secret-one') && !invJson.includes('D:/secret/local-plugin') && !invJson.includes('unused-secret'))

  const weakVault = await callRoute(routes, 'vault-export', { passphrase: 'short' })
  check('保险箱拒绝过短口令', weakVault.payload.ok === false && weakVault.payload.error.code === 'weak-passphrase')
  const exportedVault = await callRoute(routes, 'vault-export', { passphrase: 'correct-horse-battery' })
  const vaultData = exportedVault.payload.data ?? {}
  check(
    '保险箱只导出配置引用的已设置 API Key，且文件不含明文',
    exportedVault.payload.ok === true &&
      Array.isArray(vaultData.refs) &&
      vaultData.refs.length === 1 &&
      vaultData.refs[0] === 'TEST_KEY_ONE' &&
      Array.isArray(vaultData.skipped) &&
      vaultData.skipped.includes('TEST_KEY_TWO') &&
      JSON.parse(vaultData.content).format === 'dsh-profile-sync-vault' &&
      !vaultData.content.includes('super-secret-one') &&
      !vaultData.content.includes('UNREFERENCED_KEY'),
    JSON.stringify({ refs: vaultData.refs, skipped: vaultData.skipped }),
  )
  const wrongPass = await callRoute(routes, 'vault-import', { content: vaultData.content, passphrase: 'wrong-passphrase' })
  check('保险箱错误口令被拒绝', wrongPass.payload.ok === false && wrongPass.payload.error.code === 'vault-invalid')
  const tamperedVault = JSON.parse(vaultData.content)
  // Flip an actual tag byte, then re-encode. Editing the final base64url
  // character is not enough: its low bits are padding, so 'A' <-> 'B' can
  // decode to the very same 16-byte GCM tag and make this check flaky.
  const tamperedTag = Buffer.from(tamperedVault.tag, 'base64url')
  tamperedTag[0] ^= 0x01
  tamperedVault.tag = tamperedTag.toString('base64url')
  const tampered = await callRoute(routes, 'vault-import', { content: JSON.stringify(tamperedVault), passphrase: 'correct-horse-battery' })
  check('保险箱密文被篡改被拒绝', tampered.payload.ok === false && tampered.payload.error.code === 'vault-invalid')

  machine.credentialRefs.delete('TEST_KEY_ONE')
  const vaultPreview = await callRoute(routes, 'vault-import', { content: vaultData.content, passphrase: 'correct-horse-battery' })
  check(
    '保险箱导入预览只返回名称与存在状态',
    vaultPreview.payload.ok === true &&
      vaultPreview.payload.data.refs.length === 1 &&
      vaultPreview.payload.data.refs[0].name === 'TEST_KEY_ONE' &&
      vaultPreview.payload.data.refs[0].exists === false &&
      vaultPreview.payload.data.conflicts.length === 0 &&
      !JSON.stringify(vaultPreview.payload).includes('super-secret-one'),
    JSON.stringify(vaultPreview.payload).slice(0, 200),
  )
  const vaultApplied = await callRoute(routes, 'vault-import', {
    content: vaultData.content,
    passphrase: 'correct-horse-battery',
    apply: true,
  })
  check(
    '保险箱导入写入凭据库且响应不含密钥值',
    vaultApplied.payload.ok === true &&
      vaultApplied.payload.data.imported.includes('TEST_KEY_ONE') &&
      vaultApplied.payload.data.overwritten.length === 0 &&
      machine.credentialRefs.get('TEST_KEY_ONE') === 'super-secret-one' &&
      !JSON.stringify(vaultApplied.payload).includes('super-secret-one'),
    JSON.stringify(vaultApplied.payload).slice(0, 200),
  )
  const conflictPreview = await callRoute(routes, 'vault-import', { content: vaultData.content, passphrase: 'correct-horse-battery' })
  check('保险箱预览标出本机已有同名项', conflictPreview.payload.data.conflicts.includes('TEST_KEY_ONE'))
  const conflictApply = await callRoute(routes, 'vault-import', { content: vaultData.content, passphrase: 'correct-horse-battery', apply: true })
  check(
    '保险箱覆盖已有 Key 需显式 overwrite',
    conflictApply.payload.ok === false && conflictApply.payload.error.code === 'vault-conflict' && machine.credentialRefs.get('TEST_KEY_ONE') === 'super-secret-one',
  )

  machine.credentialRefs.set('TEST_KEY_ONE', 'rotated-secret-two')
  const rotatedVault = await callRoute(routes, 'vault-export', { passphrase: 'correct-horse-battery' })
  machine.credentialRefs.set('TEST_KEY_ONE', 'stale-secret')
  const overwrite = await callRoute(routes, 'vault-import', {
    content: rotatedVault.payload.data.content,
    passphrase: 'correct-horse-battery',
    apply: true,
    overwrite: true,
  })
  check(
    '保险箱显式覆盖更新已有 API Key',
    overwrite.payload.ok === true &&
      overwrite.payload.data.overwritten.includes('TEST_KEY_ONE') &&
      machine.credentialRefs.get('TEST_KEY_ONE') === 'rotated-secret-two',
    JSON.stringify(overwrite.payload).slice(0, 160),
  )
  const emptyPass = await callRoute(routes, 'vault-import', { content: vaultData.content, passphrase: '' })
  check('保险箱导入需要口令', emptyPass.payload.ok === false && emptyPass.payload.error.code === 'vault-passphrase-required')
  await writeFile(join(profileV, 'cordis.patch.yml'), 'x: 1\n', 'utf8')
  const noRefs = await callRoute(routes, 'vault-export', { passphrase: 'correct-horse-battery' })
  check('没有 apiKeyEnv 引用时保险箱给出明确错误', noRefs.payload.ok === false && noRefs.payload.error.code === 'no-vault-keys')
} finally {
  await server.close()
  await rm(work, { recursive: true, force: true })
}

const failed = checks.filter((entry) => !entry.ok)
console.log(`\n${checks.length - failed.length}/${checks.length} 项通过`)
if (failed.length > 0) process.exitCode = 1
