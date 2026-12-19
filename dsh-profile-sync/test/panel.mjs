#!/usr/bin/env node
/**
 * dsh-profile-sync panel checks (sidebar page + split plugin settings).
 *
 * Loads the real client.js with a tiny fake React and a multi-slot host fake,
 * captures the three public slot registrations (plugins.bundle.config,
 * sidebar.panellist, main), then drives each surface against the real host
 * module and local sync server. No dependencies; no browser.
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

// ── tiny fake React + multi-slot harness ───────────────────────────────────
let hooks = []
let hookIndex = 0
let pendingEffects = []
let dirty = true
let mountedRoot = null
let currentTree = null
let activeFocusDescriptor = null
let activeMachine = null
let fetchCounts = {}
let requests = []
let gate = null
let responder = null
let store = new Map()
let clipboardText = ''
let clipboardFail = false
let downloads = []
let blobs = new Map()
let blobSeq = 0
const missingRenderKeys = new Set()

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
  const host = { type, props, children: props.children.map(expand) }
  // Minimal DOM focus emulation: ref callbacks receive host handles and
  // node.focus() records which logical control currently holds focus.
  host.focus = () => {
    activeFocusDescriptor = describeNode(host)
  }
  if (typeof props.ref === 'function') {
    try { props.ref(host) } catch { /* ref callbacks are best effort */ }
  }
  return host
}
function unmountCurrent() {
  if (Array.isArray(hooks)) {
    for (const cell of hooks) {
      if (cell && typeof cell.cleanup === 'function') {
        try { cell.cleanup() } catch { /* cleanup is best effort */ }
      }
    }
  }
  hooks = []
  hookIndex = 0
  pendingEffects = []
  currentTree = null
  mountedRoot = null
  activeFocusDescriptor = null
  dirty = false
}
function doRender() {
  hookIndex = 0
  pendingEffects = []
  dirty = false
  currentTree = expand(mountedRoot.renderer(mountedRoot.props))
  const effects = pendingEffects
  pendingEffects = []
  for (const eff of effects) {
    const cell = hooks[eff.idx]
    if (!cell) continue
    if (typeof cell.cleanup === 'function') {
      try { cell.cleanup() } catch { /* stale cleanup must not break rendering */ }
    }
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
function within(node, predicate) {
  const found = []
  const walk = (n) => {
    if (n === null || n === undefined || typeof n === 'string') return
    if (Array.isArray(n)) { n.forEach(walk); return }
    if (predicate(n)) found.push(n)
    ;(n.children ?? []).forEach(walk)
  }
  walk(node)
  return found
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
const pageText = () => allTexts().join('\n')
const countTextOccurrences = (substr) => allTexts().reduce((count, text) => count + (text.includes(substr) ? 1 : 0), 0)
function describeNode(node) {
  if (node === null || node === undefined || typeof node !== 'object') return null
  const id = node.props?.id
  if (typeof id === 'string' && id !== '') return `#${id}`
  if (node.type === 'button') {
    const label = textOf(node).trim()
    if (label !== '') return `button:${label}`
  }
  return null
}
function focusLandedOn(descriptor) {
  return typeof descriptor === 'string' && descriptor !== '' && nodes().some((node) => describeNode(node) === descriptor)
}
function focusReturnedTo(expected) {
  return activeFocusDescriptor === expected && focusLandedOn(expected)
}
const focusDetail = () => `${String(activeFocusDescriptor)} connected=${focusLandedOn(activeFocusDescriptor)}`
const alertNodes = () => nodes().filter((n) => n.props?.role === 'alert')
const statusNodes = () => nodes().filter((n) => n.props?.role === 'status' || n.props?.['aria-live'] === 'polite')
const hasAlertWith = (substr) => alertNodes().some((n) => textOf(n).includes(substr))
const hasStatusWith = (substr) => statusNodes().some((n) => textOf(n).includes(substr))
const byId = (id) => nodes().find((n) => n.props?.id === id)
const findButton = (label) => nodes().find((n) => n.type === 'button' && textOf(n).trim() === label)
const findButtonPrefix = (prefix) => nodes().find((n) => n.type === 'button' && textOf(n).trim().startsWith(prefix))
const buttonsWithin = (container, label) => within(container, (n) => n.type === 'button' && textOf(n).trim() === label)
const findInput = (predicate) => nodes().find((n) => n.type === 'input' && predicate(n))
const fieldById = (id) => nodes().find((n) => (n.type === 'input' || n.type === 'textarea') && n.props?.id === id)
const inputById = (id) => nodes().find((n) => n.type === 'input' && n.props?.id === id)
const urlInput = () => findInput((n) => n.props.placeholder === 'https://…')
const keyInput = () => inputById('ps-sync-key')
const newKeyInput = () => findInput((n) => n.props.readOnly === true && typeof n.props.value === 'string' && n.props.value.length === 32)
const sectionByLabelledby = (id) => nodes().find((n) => n.type === 'section' && n.props?.['aria-labelledby'] === id)
const sectionWithHeading = (heading) =>
  nodes().find((n) => n.type === 'section' && within(n, (c) => ['h2', 'h3', 'h4'].includes(c.type) && textOf(c).trim() === heading).length > 0)
const findToggleButton = (label) => nodes().find((n) => n.type === 'button' && n.props['aria-pressed'] !== undefined && textOf(n).trim() === label)
const promptCopyButton = () =>
  nodes().find((n) => n.type === 'button' && ['复制提示词', '已复制提示词'].includes(textOf(n).trim()))
const copyKeyButton = () =>
  nodes().find((n) => n.type === 'button' && ['复制密钥', '密钥已复制'].includes(textOf(n).trim()))
const tabButton = (id) => nodes().find((n) => n.type === 'button' && n.props?.role === 'tab' && n.props?.id === `ps-tab-${id}`)
const activeTabId = () => {
  const selected = nodes().find((n) => n.props?.role === 'tab' && n.props?.['aria-selected'] === true)
  return selected ? selected.props.id.replace(/^ps-tab-/, '') : null
}
function heroSection() {
  return nodes().find((n) => n.type === 'section' && n.props?.['aria-labelledby'] === 'ps-hero-title')
}
function heroActionButtons() {
  const hero = heroSection()
  if (!hero) return []
  const group = (hero.children ?? []).find(
    (c) => c && typeof c === 'object' && c.type === 'div' && Array.isArray(c.children) && c.children.length > 0 && c.children.every((x) => x && x.type === 'button'),
  )
  return group ? group.children : []
}
function heroActionLabels() {
  return heroActionButtons().map((b) => textOf(b).trim())
}
function heroBadgeText() {
  const badge = byId('ps-hero-title')
  return badge ? textOf(badge).trim() : ''
}
function fileRowFor(name) {
  return nodes()
    .filter(
      (n) =>
        n.type === 'div' &&
        within(n, (c) => c.type === 'span' && textOf(c).trim() === name).length > 0 &&
        within(n, (c) => c.type === 'button' && ['看差异', '收起'].includes(textOf(c).trim())).length > 0,
    )
    .sort((a, b) => within(a, () => true).length - within(b, () => true).length)[0]
}
function promptTextarea(id) {
  return nodes().find((n) => n.type === 'textarea' && n.props?.id === id)
}
function fileInputs() {
  return nodes().filter((n) => n.type === 'input' && n.props?.type === 'file')
}
function labelFor(id) {
  const label = nodes().find((n) => n.type === 'label' && n.props?.htmlFor === id)
  return label ? textOf(label).trim() : ''
}
function tabsWiringProblems() {
  const problems = []
  const all = nodes()
  const tablists = all.filter((n) => n.props?.role === 'tablist')
  if (tablists.length !== 1) problems.push(`tablist count=${tablists.length}`)
  else if (typeof tablists[0].props['aria-label'] !== 'string' || tablists[0].props['aria-label'] === '') problems.push('tablist aria-label missing')
  const tabs = all.filter((n) => n.props?.role === 'tab')
  const panels = all.filter((n) => n.props?.role === 'tabpanel')
  if (tabs.length !== 5) problems.push(`tab count=${tabs.length}`)
  if (panels.length !== 1) problems.push(`panel count=${panels.length}`)
  const active = tabs.filter((n) => n.props['aria-selected'] === true)
  if (active.length !== 1) problems.push(`active tabs=${active.length}`)
  for (const t of tabs) {
    if (t.type !== 'button' || t.props.type !== 'button') problems.push(`tab type ${textOf(t)}`)
    const id = String(t.props.id ?? '')
    if (!/^ps-tab-/.test(id)) problems.push(`tab id ${id}`)
    if (t.props['aria-controls'] !== `ps-panel-${id.replace(/^ps-tab-/, '')}`) problems.push(`tab controls ${id}`)
    if (typeof t.props['aria-selected'] !== 'boolean') problems.push(`aria-selected ${id}`)
    if (t.props.tabIndex !== (t.props['aria-selected'] === true ? 0 : -1)) problems.push(`tabindex ${id}`)
  }
  for (const p of panels) {
    const id = String(p.props.id ?? '')
    if (!/^ps-panel-/.test(id)) problems.push(`panel id ${id}`)
    if (p.props['aria-labelledby'] !== `ps-tab-${id.replace(/^ps-panel-/, '')}`) problems.push(`panel labelledby ${id}`)
    if (p.props.tabIndex !== 0) problems.push('panel tabindex')
  }
  if (active.length === 1 && panels.length === 1) {
    const activeId = active[0].props.id.replace(/^ps-tab-/, '')
    if (panels[0].props.id !== `ps-panel-${activeId}`) problems.push('panel does not match active tab')
    if (tablists.length === 1) {
      const directTabs = (tablists[0].children ?? []).filter((c) => c && typeof c === 'object' && c.props?.role === 'tab')
      if (directTabs.length !== 5) problems.push(`tablist children=${directTabs.length}`)
    }
  }
  return problems
}
function labelProblems() {
  const all = nodes()
  const problems = []
  const labels = new Map()
  for (const label of all.filter((n) => n.type === 'label' && typeof n.props?.htmlFor === 'string')) {
    const text = textOf(label).trim()
    if (text === '') problems.push(`empty label ${label.props.htmlFor}`)
    if (labels.has(label.props.htmlFor)) problems.push(`duplicate label ${label.props.htmlFor}`)
    labels.set(label.props.htmlFor, text)
  }
  for (const [id] of labels) {
    if (!all.some((n) => n.props?.id === id && ['input', 'textarea', 'select'].includes(n.type))) problems.push(`dangling label ${id}`)
  }
  for (const n of all) {
    if (n.type !== 'input' && n.type !== 'textarea') continue
    if (n.props.type === 'checkbox') continue
    const id = n.props.id
    if (typeof id === 'string' && id !== '') {
      if (!labels.has(id) && !(typeof n.props['aria-label'] === 'string' && n.props['aria-label'] !== '')) problems.push(`unlabeled ${id}`)
    } else if (!(typeof n.props['aria-label'] === 'string' && n.props['aria-label'] !== '')) {
      problems.push(`unlabeled ${n.type} (${String(n.props.placeholder ?? n.props.type ?? '')})`)
    }
  }
  return problems
}
function allButtonsTyped() {
  return nodes().filter((n) => n.type === 'button').every((n) => n.props?.type === 'button')
}
function legacyWording() {
  const text = pageText()
  return /下方|下面|\bbelow\b/i.test(text)
}

async function click(target) {
  const button = typeof target === 'string' ? findButton(target) : target
  if (!button) throw new Error(`button not found: ${typeof target === 'string' ? target : '?'}`)
  if (button.props.disabled === true) throw new Error(`button disabled: ${textOf(button)}`)
  // Like a keyboard user pressing Enter on the control: focus starts on the
  // clicked button. If it unmounts and nothing calls node.focus() on a still
  // rendered control, focus is lost (body) and focusLandedOn() is false.
  activeFocusDescriptor = describeNode(button)
  const result = button.props.onClick?.()
  if (result && typeof result.then === 'function') await result
  await settle()
}
async function clickTab(id) {
  const button = tabButton(id)
  if (!button) throw new Error(`tab not found: ${id}`)
  await click(button)
}
async function setInput(input, value) {
  if (!input) throw new Error('input not found')
  const result = input.props.onChange?.({ target: { value } })
  if (result && typeof result.then === 'function') await result
  await settle()
}
async function setCheckbox(input, checked) {
  if (!input) throw new Error('checkbox not found')
  input.props.onChange?.({ target: { checked } })
  await settle()
}
async function pickFile(input, name, content) {
  if (!input) throw new Error('file input not found')
  const target = { files: [{ name, text: async () => content }], value: `C:\\fakepath\\${name}` }
  const result = input.props.onChange?.({ target })
  if (result && typeof result.then === 'function') await result
  await settle()
}

// ── global stubs + load client ──────────────────────────────────────────────
const moduleLoader = { load(mod) { moduleLoader.factory = mod.factory } }
globalThis.window = {
  localStorage: {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  },
  __ModuleLoader__: moduleLoader,
}
globalThis.document = {
  baseURI: 'http://127.0.0.1:5599/',
  createElement: (tag) => ({
    tagName: String(tag).toUpperCase(),
    style: {},
    href: '',
    download: '',
    rel: '',
    click() { downloads.push({ name: this.download, url: this.href, tag: this.tagName }) },
    remove() {},
  }),
  body: { appendChild() {} },
}
try {
  Object.defineProperty(globalThis, 'navigator', {
    value: { clipboard: { writeText: async (text) => { if (clipboardFail) throw new Error('clipboard blocked'); clipboardText = text } } },
    configurable: true,
  })
} catch {
  globalThis.navigator.clipboard = { writeText: async (text) => { if (clipboardFail) throw new Error('clipboard blocked'); clipboardText = text } }
}
URL.createObjectURL = (blob) => {
  blobSeq += 1
  const url = `blob:stub-${blobSeq}`
  blobs.set(url, blob)
  return url
}
URL.revokeObjectURL = () => {}
await import(pathToFileURL(join(root, 'client.js')).href)
const factory = moduleLoader.factory
const requireStub = (name) => {
  if (name === 'react') return React
  throw new Error(`unexpected require ${name}`)
}
const BODY_SENTINEL = undefined
globalThis.fetch = async (input, init = {}) => {
  const url = new URL(typeof input === 'string' ? input : (input.url ?? String(input)))
  if (url.origin !== 'http://127.0.0.1:5599') return realFetch(input, init)
  const action = url.pathname.replace('/profile-sync/api/', '')
  fetchCounts[action] = (fetchCounts[action] ?? 0) + 1
  const body = init.body === BODY_SENTINEL || init.body === null ? undefined : JSON.parse(init.body)
  requests.push({ action, body, method: init.method ?? 'GET' })
  const activeGate = gate
  if (activeGate && activeGate.action === action) {
    activeGate.hits += 1
    await activeGate.promise
  }
  if (responder !== null) {
    const spec = responder(action, body)
    if (spec !== undefined) {
      if (spec.error) {
        return {
          status: spec.status ?? 400,
          ok: false,
          json: async () => ({ ok: false, error: { ...spec.error } }),
        }
      }
      return { status: 200, ok: true, json: async () => ({ ok: true, data: spec.data }) }
    }
  }
  const res = await call(activeMachine, action, body)
  const payload = { ...res }
  delete payload.status
  return { status: res.status, ok: res.status >= 200 && res.status < 300, json: async () => payload }
}

function installGate(action) {
  let release
  const promise = new Promise((resolve) => { release = resolve })
  const state = {
    action,
    promise,
    hits: 0,
    released: false,
    release() {
      if (state.released) return
      state.released = true
      if (gate === state) gate = null
      release()
    },
  }
  gate = state
  return state
}
function onceResponder(action, spec) {
  responder = (a, body) => {
    if (a !== action) return undefined
    responder = null
    return typeof spec === 'function' ? spec(body) : spec
  }
}
function resetHarness() {
  unmountCurrent()
  clipboardText = ''
  clipboardFail = false
  downloads = []
  blobs = new Map()
  blobSeq = 0
  requests = []
  fetchCounts = {}
  store = new Map()
  activeFocusDescriptor = null
}
function createClient({ locale = 'zh', layout = undefined, layoutViaGet = undefined } = {}) {
  const mod = factory(requireStub)
  const registry = { slots: {}, locales: {}, injected: [], localeDisposed: 0, ns: null, dispose: null }
  const localeState = { active: locale }
  const ctx = {
    slots: {
      inject(name, fn) {
        registry.injected.push(name)
        const dispose = fn()
        return typeof dispose === 'function' ? dispose : () => {}
      },
      register(def, render) {
        const entry = { def, render, disposed: false }
        registry.slots[def.name] = entry
        return () => { entry.disposed = true }
      },
    },
    locale: {
      register(ns, language, dict) {
        registry.ns = ns
        registry.locales[language] = dict
        return () => { registry.localeDisposed += 1 }
      },
      bind() {
        return (key) => {
          const dict = registry.locales[localeState.active] ?? registry.locales.zh
          return typeof dict?.[key] === 'string' ? dict[key] : key
        }
      },
      getLocale() { return { active: localeState.active } },
      getSnapshot() { return { active: localeState.active } },
    },
  }
  if (layout !== undefined) ctx.layout = layout
  if (layoutViaGet !== undefined) ctx.get = (service) => (service === 'layout' ? layoutViaGet : undefined)
  registry.dispose = mod.apply(ctx)
  return { mod, ctx, registry, localeState }
}
function mountSlot(client, slotName, machine, props = {}, options = {}) {
  resetHarness()
  if (options.localStorage !== undefined && options.localStorage !== null) {
    for (const [key, value] of Object.entries(options.localStorage)) store.set(key, String(value))
  }
  activeMachine = machine
  const slot = client.registry.slots[slotName]
  if (!slot) throw new Error(`slot not registered: ${slotName}`)
  mountedRoot = { client, slotName, renderer: slot.render, props: { ...props } }
  hooks = []
  hookIndex = 0
  pendingEffects = []
  dirty = true
  currentTree = null
  doRender()
  return client
}
async function switchLocale(client, locale) {
  client.localeState.active = locale
  dirty = true
  await settle()
}

// ── scenario helpers ────────────────────────────────────────────────────────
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

  // Seed: U2 publishes rev1; U1 pulls and applies it -> in-sync.
  const U2 = await mk('U2', 'U2: 1\n')
  await call(U2, 'settings', { serverUrl })
  const syncKey = (await call(U2, 'keygen', {})).data.key
  await call(U2, 'push', {})
  const U1 = await mk('U1', 'U1: init\n')
  await call(U1, 'settings', { serverUrl, syncKey })
  const pv = await call(U1, 'pull', {})
  await call(U1, 'pull', {
    apply: true,
    force: true,
    expectedLocalDigest: pv.data.local.digest,
    expectedRemoteRevision: pv.data.remote.revision,
  })

  // ═══ A. registration contract + icon + label + cleanup ═══════════════════
  console.log('\n[A] 多 slot 注册、label、icon、清理')
  const baseClient = createClient()
  const slots = baseClient.registry.slots
  check(
    'A1 三个注册齐全且经 inject 注入：plugins.bundle.config / sidebar.panellist / main',
    baseClient.registry.injected.length === 3 &&
      ['plugins.bundle.config', 'sidebar.panellist', 'main'].every((name) => baseClient.registry.injected.includes(name)) &&
      ['plugins.bundle.config', 'sidebar.panellist', 'main'].every((name) => slots[name] !== undefined),
    JSON.stringify(baseClient.registry.injected),
  )
  check(
    'A2 slot 定义：设置 key=包名、main.key === sidebar.id === dsh-profile-sync、locale=profileSync、sidebar order=5',
    slots['plugins.bundle.config'].def.name === 'plugins.bundle.config' &&
      slots['plugins.bundle.config'].def.key === 'dsh-profile-sync' &&
      slots['plugins.bundle.config'].def.locale === 'profileSync' &&
      slots['main'].def.name === 'main' &&
      slots['main'].def.key === 'dsh-profile-sync' &&
      slots['main'].def.locale === 'profileSync' &&
      slots['sidebar.panellist'].def.name === 'sidebar.panellist' &&
      slots['sidebar.panellist'].def.id === 'dsh-profile-sync' &&
      slots['sidebar.panellist'].def.order === 5 &&
      slots['sidebar.panellist'].def.locale === 'profileSync' &&
      slots['main'].def.key === slots['sidebar.panellist'].def.id &&
      typeof slots['sidebar.panellist'].def.label === 'function',
    JSON.stringify({
      settings: slots['plugins.bundle.config'].def,
      main: slots['main'].def,
      sidebar: { ...slots['sidebar.panellist'].def, label: typeof slots['sidebar.panellist'].def.label },
    }),
  )
  const labelThunk = slots['sidebar.panellist'].def.label
  const labelZh1 = labelThunk()
  baseClient.localeState.active = 'en'
  const labelEn = labelThunk()
  baseClient.localeState.active = 'zh'
  const labelZh2 = labelThunk()
  check(
    'A3 sidebar label 是本地化 thunk：zh「配置同步」/ en「Profile sync」/ 切回 zh 重新读取',
    labelZh1 === '配置同步' && labelEn === 'Profile sync' && labelZh2 === '配置同步',
    `${labelZh1} | ${labelEn} | ${labelZh2}`,
  )
  {
    const iconTree = expand(slots['sidebar.panellist'].render({ size: 24, active: true }))
    const defaultIcon = expand(slots['sidebar.panellist'].render({}))
    const noPropsIcon = expand(slots['sidebar.panellist'].render(undefined))
    const iconProblems = []
    if (iconTree?.type !== 'svg') iconProblems.push('not svg')
    if (iconTree?.props.width !== 24 || iconTree?.props.height !== 24) iconProblems.push('size not 24')
    if (iconTree?.props.stroke !== 'currentColor' || iconTree?.props.fill !== 'none') iconProblems.push('not currentColor/none')
    if (iconTree?.props['aria-hidden'] !== 'true' || iconTree?.props.focusable !== 'false') iconProblems.push('aria-hidden/focusable')
    if (!(iconTree?.props.strokeWidth > 2)) iconProblems.push('active not bolder')
    if (defaultIcon?.props.width !== 16 || noPropsIcon?.props.width !== 16) iconProblems.push('default size not 16')
    if (within(iconTree, (n) => n.type === 'button' || n.type === 'title').length > 0) iconProblems.push('contains button/title')
    if (!within(iconTree, (n) => n.type === 'path').length) iconProblems.push('no paths')
    check('A4 SyncIcon：svg、size/active、currentColor、aria-hidden、无自带 button/title', iconProblems.length === 0, iconProblems.join(', '))
  }
  {
    const summaryTree = expand(slots['plugins.bundle.config'].render({ view: 'summary' }))
    const summaryText = textOf(summaryTree).trim()
    check(
      'A5 summary view 仍只返回摘要文案（zh）',
      summaryTree?.type === 'span' && summaryText === '按 DeepSeek 账号同步插件和配置' && !within(summaryTree, (n) => n.type === 'button' || n.type === 'input').length,
      `${summaryTree?.type}: ${summaryText}`,
    )
  }
  {
    const layoutCalls = []
    const layout = { selectPanel: (id) => layoutCalls.push(id) }
    const layoutClient = createClient({ layout })
    mountSlot(layoutClient, 'plugins.bundle.config', U1, { view: 'full' })
    await settle()
    const openButton = findButton('打开配置同步页面')
    const reqBeforeOpen = requests.length
    check('A6 设置页在 layout 可用时提供「打开配置同步页面」且文案为 settingsGuide', openButton !== undefined && hasText('这里只配置同步方式与连接。'), textOf(openButton ?? { children: [] }))
    if (openButton) await click(openButton)
    check('A7 点击引导按钮恰好调用一次 layout.selectPanel(dsh-profile-sync) 且不发请求', layoutCalls.length === 1 && layoutCalls[0] === 'dsh-profile-sync' && requests.length === reqBeforeOpen, JSON.stringify(layoutCalls))
    const layout2Calls = []
    const viaGetClient = createClient({ layoutViaGet: { selectPanel: (id) => layout2Calls.push(id) } })
    mountSlot(viaGetClient, 'plugins.bundle.config', U1, { view: 'full' })
    await settle()
    if (findButton('打开配置同步页面')) await click(findButton('打开配置同步页面'))
    check('A8 ctx.get("layout") 回退也可用', layout2Calls.length === 1 && layout2Calls[0] === 'dsh-profile-sync', JSON.stringify(layout2Calls))
    const noLayoutClient = createClient()
    let threw = false
    try {
      mountSlot(noLayoutClient, 'plugins.bundle.config', U1, { view: 'full' })
      await settle()
    } catch { threw = true }
    check(
      'A9 无 layout 服务：不抛错、不渲染引导按钮、显示 settingsGuideNoLayout',
      !threw && findButton('打开配置同步页面') === undefined && hasText('日常同步、备份、导出导入等操作，请在左侧边栏打开「配置同步」页面。') && hasText('同步设置'),
    )
  }
  {
    const client = createClient()
    client.registry.dispose()
    const allDisposed = Object.values(client.registry.slots).every((entry) => entry.disposed === true)
    check(
      'A10 disposer 撤销三个 slot 与 zh/en locale 注册',
      allDisposed && client.registry.localeDisposed === 2 && client.registry.ns === 'profileSync',
      `slots=${Object.values(client.registry.slots).map((e) => e.disposed)} localeDisposed=${client.registry.localeDisposed}`,
    )
    const again = createClient()
    check('A11 dispose 后重新 apply 仍只注册三个 slot（同 id 不叠加）', again.registry.injected.length === 3 && Object.keys(again.registry.slots).length === 3)
  }

  // ═══ I. dictionaries / i18n static ════════════════════════════════════════
  console.log('\n[I] 字典、i18n、静态卫生')
  {
    const zh = baseClient.registry.locales.zh
    const en = baseClient.registry.locales.en
    const zhKeys = Object.keys(zh).sort()
    const enKeys = Object.keys(en).sort()
    check(
      'I1 zh/en 字典 key 集合完全一致且数量 >= 280，值均为非空字符串',
      zhKeys.length === enKeys.length && zhKeys.length >= 280 && zhKeys.join('|') === enKeys.join('|') &&
        zhKeys.every((key) => typeof zh[key] === 'string' && zh[key] !== '' && typeof en[key] === 'string' && en[key] !== ''),
      `zh=${zhKeys.length} en=${enKeys.length}`,
    )
    const source = await readFile(join(root, 'client.js'), 'utf8')
    const literalKeys = new Set()
    for (const match of source.matchAll(/\bt\(\s*'([A-Za-z0-9_]+)'\s*\)/g)) literalKeys.add(match[1])
    for (const match of source.matchAll(/labelT\('([A-Za-z0-9_]+)'\)/g)) literalKeys.add(match[1])
    const dynamicKeys = [
      'tabSync', 'tabShare', 'tabBackups', 'tabInventory', 'tabVault',
      'modeFile', 'modeFileTag', 'modeLan', 'modeLanTag', 'modeManaged', 'modeManagedTag',
      'fileGuide', 'fileNote', 'lanGuide', 'lanNote', 'lanCommands', 'managedGuide', 'managedNote', 'managedCommands',
      'tierFull', 'tierTeam', 'tierPublic', 'tierNameFull', 'tierNameTeam', 'tierNamePublic',
      'tierFullHint', 'tierTeamHint', 'tierPublicHint',
      'synced', 'never', 'localAhead', 'remoteAhead', 'diverged', 'remoteMissing', 'emptyState',
      'hintInSync', 'hintNeverSynced', 'hintLocalAhead', 'hintRemoteAhead', 'hintDiverged', 'hintRemoteMissing', 'hintEmpty', 'hintRemoteError',
      'fileAdded', 'fileRemoved', 'fileBoth', 'fileLocalOnly', 'fileRemoteOnly', 'fileUnknown',
      'portabilityReasonLocal', 'portabilityReasonGit', 'portabilityReasonOther', 'portabilityReasonInvalid',
      'promptCopied', 'copyPrompt', 'keyCopied', 'keyCopy', 'commandCopied', 'copyCommand', 'copied', 'copy',
      'diffEmpty', 'diffEmptyNoRemote', 'diffEmptyFile', 'exportDetailFull', 'exportDetailTeam', 'exportDetailPublic',
      'checking', 'fileModeTag', 'remoteUnreachable', 'notConfiguredBadge',
      'statusUnavailable', 'statusUnavailableHint', 'localInstallEntry',
    ]
    const requiredNewKeys = [
      'navLabel', 'tabSync', 'tabShare', 'tabBackups', 'tabInventory', 'tabVault', 'statusDetails',
      'modeBadgeLan', 'modeBadgeManaged', 'statusLoadFailed', 'notConfiguredBadge', 'notConfiguredHint', 'goShare',
      'settingsTitle', 'settingsGuide', 'settingsGuideNoLayout', 'openSidebarPage', 'deploymentHelp',
      'pairingSection', 'pairingHelp', 'pairingNeedNewKey', 'exportTitle', 'importTitle', 'importLead',
      'autoInstallTag', 'manualInstallTag', 'vaultExportTitle', 'vaultImportTitle', 'vaultExportPassLabel',
      'vaultImportPassLabel', 'hostUnreachable', 'requestFailedHttp', 'noReadableContent', 'listSeparator',
    ]
    const missing = [...literalKeys, ...dynamicKeys, ...requiredNewKeys].filter((key) => !(key in zh) || !(key in en))
    check(
      `I2 源码 t() 字面量(${literalKeys.size}) + 动态/新 key 全部存在于 zh/en 字典`,
      missing.length === 0 && literalKeys.size > 80,
      `literal=${literalKeys.size} missing=${[...new Set(missing)].join(',')}`,
    )
    check(
      'I3 关键新文案值符合规范（navLabel、tab、settingsTitle、summary、emptyState、hintEmpty、vault labels、S6 新 key）',
      zh.navLabel === '配置同步' && en.navLabel === 'Profile sync' &&
        zh.tabShare === '导出与导入' && en.tabShare === 'Export & import' &&
        zh.settingsTitle === '同步设置' && en.settingsTitle === 'Sync settings' &&
        zh.summary === '按 DeepSeek 账号同步插件和配置' &&
        zh.emptyState === '尚未同步' && en.emptyState === 'Not synced yet' &&
        zh.hintEmpty === '远端还没有快照 · 下一步：推送本机' &&
        zh.vaultExportPassLabel === '设置加密口令' && zh.vaultImportPassLabel === '输入解密口令' &&
        zh.statusUnavailable === '状态未读取' && en.statusUnavailable === 'Status unavailable' &&
        zh.statusUnavailableHint === '请点右上角「刷新」重试。' && en.statusUnavailableHint === 'Click Refresh at the top right to try again.' &&
        zh.localInstallEntry === '{name}（{tag}: {spec}）' && en.localInstallEntry === '{name} ({tag}: {spec})',
    )
    const oldWords = Object.entries(zh).concat(Object.entries(en)).filter(([, value]) =>
      /下方|下面|\bbelow\b/i.test(String(value)) || /\bbelow\b/i.test(String(value)),
    )
    check('I4 字典值不含旧定位语 下方/下面/below', oldWords.length === 0, oldWords.map(([key]) => key).join(','))
    const allowedVars = new Set([
      '--dsh-frame-top-clearance', '--dsw-alias-bg-base', '--dsw-alias-bg-layer-1', '--dsw-alias-bg-layer-2',
      '--dsw-alias-border-l1', '--dsw-alias-brand-primary', '--dsw-alias-label-primary', '--dsw-alias-label-secondary',
      '--dsw-alias-label-tertiary', '--dsw-alias-state-error-primary', '--dsw-alias-state-idle-primary',
      '--dsw-alias-state-success-primary', '--dsw-alias-state-warn-primary', '--ps-card-pad', '--ps-control-h', '--ps-tab-h',
    ])
    const usedVars = new Set([...source.matchAll(/var\((--[a-z0-9-]+)/g)].map((m) => m[1]))
    const unexpectedVars = [...usedVars].filter((name) => !allowedVars.has(name))
    check('I5 样式仅使用主题 alias token 与本地 --ps-* 变量', unexpectedVars.length === 0, unexpectedVars.join(','))
    check(
      'I6 静态卫生：无硬编码 hex、position:fixed、100vw、left:280px、document.body 注入、window.confirm/alert/prompt',
      !/#[0-9a-fA-F]{3,8}\b/.test(source) &&
        !/position\s*:\s*['"]?fixed/.test(source) &&
        !source.includes('100vw') &&
        !/left\s*:\s*['"]?280px/.test(source) &&
        !/document\.body\.(appendChild|append|insertAdjacentHTML)/.test(source) &&
        !/window\.(confirm|alert|prompt)\s*\(/.test(source),
    )
    check(
      'I7 响应式与全高布局 CSS：@container、flexWrap、auto-fit/minmax(min(100%…))、reduced-motion、focus-visible',
      source.includes('@container (max-width:559px)') &&
        source.includes('flexWrap') &&
        source.includes('minmax(min(100%') &&
        source.includes('prefers-reduced-motion:reduce') &&
        source.includes('focus-visible') &&
        source.includes('var(--dsh-frame-top-clearance'),
    )
  }

  // ═══ B/设置页: 加载门、表单密钥、保存、隔离、模式、错误 ═════════════════
  console.log('\n[B] 插件设置页（只含设置）')
  {
    const settingsClient = createClient()
    const statusGate = installGate('status')
    mountSlot(settingsClient, 'plugins.bundle.config', U1, { view: 'full' })
    await sleep(20)
    const modeButtons = nodes().filter((n) => n.type === 'button' && n.props['aria-pressed'] !== undefined)
    check(
      'B1 设置页加载门：显示 checking/checkingHint，模式/输入/保存/测试/生成/粘贴全部禁用',
      hasText('检查中…') && hasText('正在读取本地状态与远端信息…') &&
        modeButtons.length === 3 && modeButtons.every((b) => b.props.disabled === true) &&
        fieldById('ps-server-url')?.props.disabled === true &&
        fieldById('ps-sync-key')?.props.disabled === true &&
        fieldById('ps-device-name')?.props.disabled === true &&
        findButton('保存设置')?.props.disabled === true &&
        findButton('测试连接')?.props.disabled === true &&
        findButton('生成')?.props.disabled === true &&
        findButton('粘贴配对信息')?.props.disabled === true,
      `mode=${modeButtons.length} save=${findButton('保存设置')?.props.disabled}`,
    )
    check('B2 设置页加载中只有一次 /status 请求', statusGate.hits === 1 && fetchCounts.status === 1, `hits=${statusGate.hits} status=${fetchCounts.status}`)
    statusGate.release()
    await settle()
    const pressed = modeButtonsForCurrentTree()
    check(
      'B3 加载完成：自建服务选中、URL 回填、密钥不回显（占位圆点+keySaved）、保存/测试/生成可用',
      pressed.length === 1 && textOf(pressed[0]).includes('自建服务') &&
        fieldById('ps-server-url')?.props.value === serverUrl &&
        (fieldById('ps-device-name')?.props.value ?? '') !== '' &&
        fieldById('ps-sync-key')?.props.type === 'password' &&
        fieldById('ps-sync-key')?.props.value === '' &&
        fieldById('ps-sync-key')?.props.placeholder === '••••••••' &&
        hasText('密钥已保存（不显示）') &&
        findButton('保存设置')?.props.disabled === false &&
        findButton('测试连接')?.props.disabled === false &&
        findButton('重新生成')?.props.disabled === false &&
        fieldById('ps-server-url')?.props.disabled === false,
      `pressed=${pressed.length} url=${fieldById('ps-server-url')?.props.value} keyVal=${fieldById('ps-sync-key')?.props.value}`,
    )
    function modeButtonsForCurrentTree() {
      return nodes().filter((n) => n.type === 'button' && n.props['aria-pressed'] === true)
    }
    // B1 isolation: settings surface must not contain usage actions or status content.
    const forbiddenButtons = [
      '推送本机', '预览远端', '应用远端', '导出配置文件', '复制配置内容', '复制可读清单', '下载可读清单 (.md)',
      '选择文件导入', '粘贴内容导入', '预览导入内容（尚未写入）', '确认导入并写入', '恢复此备份', '确认恢复备份',
      '导出加密凭据文件', '选择加密凭据文件', '解密并预览要导入的 API Key', '确认导入 API Key', '去导出与导入',
      '确认导出完整迁移', '确认覆盖远端并推送', '确认覆盖本地并应用',
    ]
    const forbiddenTexts = [
      '已同步', '本地有改动', '远端有更新', '两端都改过', '远端没有快照', '远端不可达', '尚未同步',
      '差异与冲突', '随身切换数据清单', '导出配置', '导入配置', '还没有备份。',
    ]
    check(
      'B4 设置页隔离：无任何日常使用动作按钮/页级 tab/状态徽标/差异/备份/清单/保险箱内容',
      forbiddenButtons.every((label) => findButton(label) === undefined) &&
        forbiddenTexts.every((text) => !hasText(text)) &&
        nodes().filter((n) => n.props?.role === 'tablist' || n.props?.role === 'tabpanel' || n.props?.id === 'ps-hero-title').length === 0 &&
        forbiddenTexts.every((text) => text === '导出配置' || text === '导入配置' ? true : true),
      forbiddenButtons.filter((label) => findButton(label) !== undefined).join(',') +
        ' / ' + forbiddenTexts.filter((text) => hasText(text)).join(','),
    )
    check(
      'B5 设置页包含并关联：服务地址/同步密钥/设备名标签（htmlFor），且无未关联输入',
      labelFor('ps-server-url') === '服务地址' && labelFor('ps-sync-key') === '同步密钥' && labelFor('ps-device-name') === '这台机器的名字' &&
        labelProblems().length === 0 && allButtonsTyped(),
      labelProblems().join(','),
    )
    check('B6 设置页显示模式卡（aria-pressed）、部署帮助折叠与配对区', hasText('同步方式（三选一）') && hasText('部署 / 启动帮助') && hasText('配对另一台电脑') && hasText('粘贴配对信息') && hasText('复制命令'), '')

    // Form-key test connection: unsaved secret key → remote has no snapshot; empty → saved key → remote exists.
    await setInput(keyInput(), 'Z'.repeat(32))
    await click(findButton('测试连接'))
    const testFormReq = requests.filter((r) => r.action === 'test').at(-1)
    check(
      'B7 测试连接使用未保存的表单密钥（随机 key → 远端没有快照）',
      hasStatusWith('连接正常。 远端没有快照') && testFormReq?.body?.syncKey === 'Z'.repeat(32) && testFormReq?.body?.serverUrl === serverUrl,
      `${JSON.stringify(testFormReq?.body)} text=${hasText('连接正常。 远端没有快照')}`,
    )
    await setInput(keyInput(), '')
    await click(findButton('测试连接'))
    const testSavedReq = requests.filter((r) => r.action === 'test').at(-1)
    check(
      'B8 清空表单密钥后回退已保存密钥（远端已有快照），且不会保存这次表单密钥',
      hasStatusWith('连接正常。 远端已有快照') && testSavedReq?.body?.syncKey === '' && ((await call(U1, 'status')).data.state === 'in-sync') && fieldById('ps-sync-key')?.props.value === '',
      JSON.stringify(testSavedReq?.body),
    )

    // Save settings with empty key: no syncKey in payload; key input cleared; saved feedback in conn area.
    await setInput(fieldById('ps-device-name'), 'QA 设备')
    const saveCountBefore = requests.filter((r) => r.action === 'settings').length
    await click(findButton('保存设置'))
    const saveReq = requests.filter((r) => r.action === 'settings').slice(saveCountBefore).at(-1)
    const savedState = (await call(U1, 'status')).data
    check(
      'B9 保存设置：成功提示「设置已保存。」、表单密钥清空、未携带空密钥、设备名已保存、刷新状态',
      hasStatusWith('设置已保存。') &&
        saveReq?.body && typeof saveReq.body === 'object' && saveReq.body.deviceName === 'QA 设备' && !('syncKey' in saveReq.body) &&
        fieldById('ps-sync-key')?.props.value === '' &&
        savedState.settings.deviceName === 'QA 设备' && savedState.settings.hasKey === true,
      `${JSON.stringify(saveReq?.body)} device=${savedState.settings.deviceName}`,
    )

    // Mode card click → settings{mode} + status refresh; guide/note/deployment help updates.
    const statusBeforeMode = fetchCounts.status ?? 0
    await click(findButtonPrefix('③ 托管服务'))
    const modeReq = requests.filter((r) => r.action === 'settings').at(-1)
    const modePressed = nodes().filter((n) => n.type === 'button' && n.props['aria-pressed'] === true)
    check(
      'B10 选择托管方式：写 settings{mode:managed} 并刷新 status，选中态移动，文案/部署帮助切换',
      modeReq?.body?.mode === 'managed' && (fetchCounts.status ?? 0) === statusBeforeMode + 1 &&
        modePressed.length === 1 && textOf(modePressed[0]).includes('托管服务') &&
        hasText('把服务部署到 Cloudflare Workers 或一台云服务器，再绑域名。') &&
        hasText('国内网络下 *.workers.dev 常被 DNS 污染') &&
        hasText('Cloudflare Workers') &&
        !hasStatusWith('设置已保存。'),
      `req=${JSON.stringify(modeReq?.body)} pressed=${modePressed.map((b) => textOf(b).trim())}`,
    )
    await click(findButton('复制命令'))
    check(
      'B11 复制部署命令：剪贴板为当前方式命令，出现命令已复制 live 状态',
      clipboardText.includes('npx wrangler deploy') && clipboardText.includes('worker/dev-server.js') && hasStatusWith('命令已复制'),
      clipboardText.slice(0, 60),
    )
    // Mode switch failure → error near mode section, controls re-enabled.
    onceResponder('settings', { error: { code: 'mode-denied', message: '模式暂时不可切换（测试）' } })
    await click(findButtonPrefix('② 自建服务'))
    const modePressedAfterFail = nodes().filter((n) => n.type === 'button' && n.props['aria-pressed'] === true)
    check(
      'B12 切换方式失败：错误就近显示在方式区（role=alert），控件恢复可点，无旧成功提示',
      hasAlertWith('模式暂时不可切换（测试）') &&
        nodes().filter((n) => n.type === 'button' && n.props['disabled'] === true && ['保存设置', '测试连接'].includes(textOf(n).trim())).length === 0 &&
        modePressedAfterFail.every((b) => b.props.disabled === false),
      alertNodes().map((n) => textOf(n)).join(' | '),
    )
    // Reconcile UI preference with backend: choose managed again (same backend), then lan for later flows.
    await click(findButtonPrefix('③ 托管服务'))
    await click(findButtonPrefix('② 自建服务'))
    const lanPressed = nodes().filter((n) => n.type === 'button' && n.props['aria-pressed'] === true)
    const u1AfterLan = (await call(U1, 'status')).data
    check(
      'B13 恢复自建方式：选中自建服务且后端 mode=lan，模式说明与帮助切回 lanCommands',
      lanPressed.length === 1 && textOf(lanPressed[0]).includes('自建服务') && u1AfterLan.mode === 'lan' && hasText('找一台常开的电脑') && hasText('node "<插件目录>/worker/dev-server.js"'),
      `mode=${u1AfterLan.mode}`,
    )
    // Loading failure on settings page → local alert + refresh retry.
    onceResponder('status', { error: { code: 'status-down', message: '状态接口暂时不可用（测试）' } })
    mountSlot(settingsClient, 'plugins.bundle.config', U1, { view: 'full' })
    await settle()
    const errorDisabled =
      nodes().filter((n) => n.type === 'button' && n.props['aria-pressed'] !== undefined).every((b) => b.props.disabled === true) &&
      findButton('保存设置')?.props.disabled === true &&
      fieldById('ps-server-url')?.props.disabled === true
    check(
      'B14 设置页加载失败：局部 role=alert「无法读取同步状态：…」+ 刷新重试按钮，全部交互禁用',
      hasAlertWith('无法读取同步状态：状态接口暂时不可用（测试）') && findButton('刷新') !== undefined && errorDisabled,
      alertNodes().map((n) => textOf(n)).slice(0, 2).join(' | '),
    )
    await click(findButton('刷新'))
    check(
      'B15 点击刷新重试成功后错误消失、表单回填并可操作',
      !hasAlertWith('状态接口暂时不可用（测试）') &&
        fieldById('ps-server-url')?.props.value === serverUrl &&
        fieldById('ps-server-url')?.props.disabled === false &&
        findButton('保存设置')?.props.disabled === false,
    )
  }

  // ═══ B3/B4 设置页：Z 机器密钥生成/复制/配对/重生成/切文件方式保留新密钥 ══
  console.log('\n[B3] 设置页密钥生命周期与配对')
  {
    const Z = await mk('Z', 'Z: 1\n')
    const client = createClient()
    mountSlot(client, 'plugins.bundle.config', Z, { view: 'full' })
    await settle()
    check(
      'B16 新机器默认文件方式：不显示连接字段/保存/测试，但配对区仍显示',
      nodes().filter((n) => n.type === 'button' && n.props['aria-pressed'] === true).some((b) => textOf(b).trim().startsWith('① 文件方式')) &&
        fieldById('ps-server-url') === undefined && fieldById('ps-sync-key') === undefined &&
        findButton('保存设置') === undefined && findButton('测试连接') === undefined &&
        findButton('粘贴配对信息') !== undefined && hasText('配对另一台电脑') && hasText('配对信息包含新密钥'),
    )
    await click(findButtonPrefix('② 自建服务'))
    await setInput(urlInput(), serverUrl)
    const keygenBefore = fetchCounts.keygen ?? 0
    await click(findButton('生成'))
    const oldKey = newKeyInput()?.props.value ?? ''
    check(
      'B17 生成密钥：keygen 立即保存并显示 32 位只读新密钥、keyReady 提示，按钮变为重新生成',
      oldKey.length === 32 && (fetchCounts.keygen ?? 0) === keygenBefore + 1 &&
        hasText('新密钥已立即保存到本机凭据库（只显示这一次，请先复制）') &&
        newKeyInput()?.props.readOnly === true && findButton('重新生成') !== undefined && labelFor('ps-new-key') === '新密钥（只显示这一次）：',
      `len=${oldKey.length}`,
    )
    await click(findButton('保存设置'))
    check('B18 保存设置不会清空刚生成的新密钥', newKeyInput()?.props.value === oldKey && hasStatusWith('设置已保存。'))
    await click(findButton('复制密钥'))
    check(
      'B19 复制密钥：剪贴板为新密钥，按钮进入「密钥已复制」live 状态',
      clipboardText === oldKey && hasText('密钥已复制') && hasStatusWith('密钥已复制'),
    )
    await click(findButton('复制配对信息'))
    const pairingClip = clipboardText
    check(
      'B20 复制配对信息：包含 url/key/mode 且给出含密钥警告',
      pairingClip.includes(`url=${serverUrl}`) && pairingClip.includes(`key=${oldKey}`) && pairingClip.includes('mode=lan') &&
        hasAlertWith('配对信息已复制（含密钥，请走可信渠道）'),
      pairingClip.replace(oldKey, '<key>'),
    )
    const keygenBeforeRegen = fetchCounts.keygen ?? 0
    await click(findButton('重新生成'))
    check(
      'B21 重新生成先内联确认且不发 keygen 请求；取消后原密钥保留',
      hasText('重新生成会替换现有密钥并切换到新的命名空间') && (fetchCounts.keygen ?? 0) === keygenBeforeRegen &&
        newKeyInput()?.props.value === oldKey && findButton('确认重新生成') !== undefined,
      `keygen=${(fetchCounts.keygen ?? 0) - keygenBeforeRegen}`,
    )
    await click(findButton('取消'))
    check('B22 取消重新生成：确认消失，原新密钥仍在、未请求 keygen', !hasText('重新生成会替换现有密钥') && newKeyInput()?.props.value === oldKey && (fetchCounts.keygen ?? 0) === keygenBeforeRegen)
    check('R-U2-B22 取消重新生成后焦点归还「重新生成」按钮', focusReturnedTo('button:重新生成'), focusDetail())
    await click(findButton('重新生成'))
    await click(findButton('确认重新生成'))
    const regeneratedKey = newKeyInput()?.props.value ?? ''
    check(
      'B23 确认重新生成：调用 keygen 一次，显示新的 32 位密钥，旧密钥不再出现',
      regeneratedKey.length === 32 && regeneratedKey !== oldKey && (fetchCounts.keygen ?? 0) === keygenBeforeRegen + 1 &&
        !pageText().includes(oldKey) && hasText('新密钥已立即保存到本机凭据库'),
    )
    check('R-U2-B23 确认重新生成成功（确认块卸载）后焦点归还在场的「重新生成」按钮', focusReturnedTo('button:重新生成'), focusDetail())
    // B4: switching to file mode must not hide the one-time new key block.
    await click(findButtonPrefix('① 文件方式'))
    const b24Detail = {
      keyValue: newKeyInput()?.props.value === regeneratedKey,
      copyKey: copyKeyButton() !== undefined,
      copyPairing: findButton('复制配对信息') !== undefined,
      closeBtn: findButton('我已复制，关闭') !== undefined,
      noUrl: fieldById('ps-server-url') === undefined,
      noKey: fieldById('ps-sync-key') === undefined,
      noOldFileIntro: hasText('文件方式：不连接服务器，也不需要登录账号') === false,
      fileGuide: hasText('导出配置文件发给另一台电脑（或朋友），在那台电脑上导入。'),
      noHelp: !hasText('部署 / 启动帮助'),
      noNeedNewKey: !hasText('配对信息包含新密钥'),
    }
    const keyBlockSurvives =
      newKeyInput()?.props.value === regeneratedKey &&
      copyKeyButton() !== undefined && findButton('复制配对信息') !== undefined && findButton('我已复制，关闭') !== undefined &&
      fieldById('ps-server-url') === undefined && fieldById('ps-sync-key') === undefined &&
      hasText('文件方式：不连接服务器，也不需要登录账号') === false &&
      hasText('导出配置文件发给另一台电脑（或朋友），在那台电脑上导入。') &&
      hasText('文件方式不连接服务器；导出与导入在侧边栏「配置同步」页的「导出与导入」标签页完成。') &&
      !hasText('部署 / 启动帮助') && !hasText('配对信息包含新密钥')
    check('B24 切到文件方式后一次性新密钥块仍可见（复制/配对/关闭），连接字段与部署命令隐藏', keyBlockSurvives, JSON.stringify(b24Detail))
    await click(findButton('我已复制，关闭'))
    check(
      'B25 关闭新密钥块后密钥从界面移除，重新提示需先生成新密钥',
      newKeyInput() === undefined && !pageText().includes(regeneratedKey) && hasText('配对信息包含新密钥') && findButton('粘贴配对信息') !== undefined,
    )
    check('R-U2-B25 关闭新密钥块后焦点归还「粘贴配对信息」按钮', focusReturnedTo('button:粘贴配对信息'), focusDetail())
  }

  // ═══ B3 文件方式配对粘贴 → 转入服务器方式 ═══════════════════════════════
  console.log('\n[B3] 文件方式下粘贴配对并切换方式')
  {
    const FS = await mk('FS', 'FS: 1\n')
    const client = createClient()
    mountSlot(client, 'plugins.bundle.config', FS, { view: 'full' })
    await settle()
    const pasteBtn = findButton('粘贴配对信息')
    check('B26 文件方式设置页初始配对区折叠（aria-expanded=false）、无连接字段', pasteBtn?.props['aria-expanded'] === false && fieldById('ps-server-url') === undefined)
    await click(pasteBtn)
    const pairingArea = fieldById('ps-pairing-input')
    check(
      'B27 展开配对粘贴：aria-expanded=true，textarea 有关联标签，配对保存按钮空值禁用',
      findButton('粘贴配对信息')?.props['aria-expanded'] === true && pairingArea !== undefined &&
        labelFor('ps-pairing-input') === '把另一台电脑生成的配对文本粘贴到这里，自动填写地址、密钥与方式：' &&
        findButton('读取并保存配对信息')?.props.disabled === true && labelProblems().length === 0,
      labelProblems().join(','),
    )
    await setInput(pairingArea, 'not a pairing text')
    const settingsReqBefore = requests.filter((r) => r.action === 'settings').length
    await click(findButton('读取并保存配对信息'))
    check(
      'B28 无效配对信息：就近报错且不写 settings',
      hasAlertWith('配对信息格式不对，需要包含 url= 和 key= 两行。') && requests.filter((r) => r.action === 'settings').length === settingsReqBefore,
      alertNodes().map((n) => textOf(n)).join('|'),
    )
    await setInput(fieldById('ps-pairing-input'), `url=${serverUrl}\nkey=${syncKey}\nmode=lan`)
    await click(findButton('读取并保存配对信息'))
    const fsStatus = (await call(FS, 'status')).data
    check(
      'B29 有效配对直接保存并刷新：成功提示、自动切到自建服务并回填字段、关闭粘贴区',
      hasStatusWith('已读取配对信息并保存设置。') &&
        fsStatus.mode === 'lan' && fsStatus.configured === true && fsStatus.settings.serverUrl === serverUrl &&
        fieldById('ps-server-url')?.props.value === serverUrl && fieldById('ps-sync-key')?.props.value === '' &&
        fieldById('ps-sync-key')?.props.placeholder === '••••••••' &&
        fieldById('ps-pairing-input') === undefined &&
        nodes().filter((n) => n.type === 'button' && n.props['aria-pressed'] === true).some((b) => textOf(b).trim().startsWith('② 自建服务')),
      JSON.stringify({ mode: fsStatus.mode, url: fsStatus.settings.serverUrl, configured: fsStatus.configured }),
    )
    check('R-U2-B29 配对粘贴保存成功（粘贴区卸载）后焦点归还「粘贴配对信息」按钮', focusReturnedTo('button:粘贴配对信息'), focusDetail())
  }

  // ═══ C. main page: loading, tabs, state matrix, confirmations, errors ═══════
  console.log('\n[C] 侧边栏主页面：加载门、tab、状态矩阵与确认')
  {
    const mainClient = createClient()
    const statusGate = installGate('status')
    mountSlot(mainClient, 'main', U1, {})
    await sleep(20)
    check(
      'C1 主页面加载首帧：页头/英雄徽标「检查中…」+ checkingHint，无任何同步 CTA，刷新禁用',
      hasText('检查中…') && hasText('正在读取本地状态与远端信息…') &&
        heroBadgeText() === '检查中…' &&
        heroActionButtons().length === 0 &&
        findButton('刷新')?.props.disabled === true &&
        findButton('推送本机') === undefined && findButton('应用远端') === undefined,
      `badge=${heroBadgeText()} actions=${heroActionLabels().join(',')}`,
    )
    check('C2 加载中默认激活 sync tab，role=tabpanel 结构完整', activeTabId() === 'sync' && tabsWiringProblems().length === 0, tabsWiringProblems().join(','))
    await clickTab('share')
    check(
      'C3 加载中切到导出与导入：导出/导入/文件选择控件全部禁用，tab 可切换',
      activeTabId() === 'share' &&
        findButton('导出配置文件')?.props.disabled === true && findButton('复制配置内容')?.props.disabled === true &&
        findButton('选择文件导入')?.props.disabled === true && findButton('粘贴内容导入')?.props.disabled === true &&
        nodes().filter((n) => n.type === 'button' && n.props['aria-pressed'] !== undefined).every((b) => b.props.disabled === true),
      `exportDisabled=${findButton('导出配置文件')?.props.disabled}`,
    )
    statusGate.release()
    await settle()
    check('C4 加载完成不覆盖用户显式选择的 tab（仍停在 export/import）', activeTabId() === 'share' && findButton('导出配置文件')?.props.disabled === false)
    // While explicit tab is share, no auto preview/pull during load.
    check('C5 加载期间无 pull（in-sync 不自动预览）', (fetchCounts.pull ?? 0) === 0, `pull=${fetchCounts.pull ?? 0}`)
    await clickTab('sync')
    check(
      'C6 in-sync：仅「预览远端」普通按钮（无主按钮/无推送/无应用），不自动 pull',
      heroBadgeText() === '已同步' && hasText('本地与远端一致 · 无需操作') &&
        JSON.stringify(heroActionLabels()) === JSON.stringify(['预览远端']) &&
        !heroActionButtons()[0]?.props.className.includes('ps-primary') &&
        findButton('推送本机') === undefined && findButton('应用远端') === undefined &&
        (fetchCounts.pull ?? 0) === 0,
      `${heroBadgeText()} ${heroActionLabels().join(',')} pull=${fetchCounts.pull ?? 0}`,
    )
    check(
      'C7 主页面不含设置控件/模式卡/保存测试/配对输入（边界 B2）',
      urlInput() === undefined && keyInput() === undefined && fieldById('ps-device-name') === undefined &&
        fieldById('ps-pairing-input') === undefined && findInput((n) => n.props.placeholder === '••••••••') === undefined &&
        ['保存设置', '测试连接', '生成', '重新生成', '粘贴配对信息', '读取并保存配对信息', '打开配置同步页面'].every((l) => findButton(l) === undefined) &&
        tabsWiringProblems().length === 0 && labelProblems().length === 0 && allButtonsTyped(),
      labelProblems().join(','),
    )
    check('C8 主页面静态语义与文案：无旧定位语、标题 h1「配置同步」、模式徽标「自建服务」', !legacyWording() && textOf(nodes().find((n) => n.type === 'h1')) === '配置同步' && hasText('自建服务'), '')

    // Refresh single /status, preview result in hero, refresh clears old feedback.
    await click(findButton('预览远端'))
    check(
      'C9 手动预览 in-sync：成功提示「本地与远端一致，没有差异。」在同步英雄卡内 role=status，仅一次 pull',
      hasStatusWith('本地与远端一致，没有差异。') && (fetchCounts.pull ?? 0) === 1,
      `pull=${fetchCounts.pull ?? 0} alerts=${alertNodes().map((n) => textOf(n)).join('|')}`,
    )
    {
      const cleanCard = sectionWithHeading('差异与冲突')
      const cleanText = cleanCard ? textOf(cleanCard) : ''
      check(
        'R-U4 in-sync 手动预览成功且无差异后，差异卡显示 previewClean 而不再要求点「预览远端」',
        cleanCard !== undefined && cleanText.includes('本地与远端一致，没有差异。') && !cleanText.includes('点「预览远端」'),
        cleanText,
      )
    }
    const statusBeforeRefresh = fetchCounts.status ?? 0
    const pullBeforeRefresh = fetchCounts.pull ?? 0
    await click(findButton('刷新'))
    check(
      'C10 页头刷新：仅一次 GET /status，不发 pull，清除旧结果与预览',
      (fetchCounts.status ?? 0) === statusBeforeRefresh + 1 && (fetchCounts.pull ?? 0) === pullBeforeRefresh &&
        !hasStatusWith('本地与远端一致，没有差异。'),
      `status+${(fetchCounts.status ?? 0) - statusBeforeRefresh} pull+${(fetchCounts.pull ?? 0) - pullBeforeRefresh}`,
    )
    // Keyboard tabs: ArrowRight / End / Home / ArrowLeft (roving) without network requests.
    {
      const reqBeforeKeys = requests.length
      let prevented = false
      tabButton('sync').props.onKeyDown({ key: 'ArrowRight', preventDefault() { prevented = true } })
      await settle()
      const afterRight = activeTabId()
      tabButton('share').props.onKeyDown({ key: 'End', preventDefault() {} })
      await settle()
      const afterEnd = activeTabId()
      tabButton('vault').props.onKeyDown({ key: 'Home', preventDefault() {} })
      await settle()
      const afterHome = activeTabId()
      tabButton('sync').props.onKeyDown({ key: 'ArrowLeft', preventDefault() {} })
      await settle()
      const afterLeft = activeTabId()
      check(
        'C11 tab 键盘 roving：→ 到 share / End 到 vault / Home 回 sync / ← 循环到 vault，全程 0 请求',
        afterRight === 'share' && afterEnd === 'vault' && afterHome === 'sync' && afterLeft === 'vault' && prevented && requests.length === reqBeforeKeys,
        `${afterRight}/${afterEnd}/${afterHome}/${afterLeft} req+${requests.length - reqBeforeKeys}`,
      )
      await clickTab('sync')
    }

    // Sync preview error stays in hero only (D2).
    onceResponder('pull', { error: { code: 'preview-test', message: '模拟预览失败（测试）' } })
    await click(findButton('预览远端'))
    const errorInHero = hasAlertWith('模拟预览失败（测试）')
    const errReqBeforeTabs = requests.length
    await clickTab('share')
    const errorOnShare = hasText('模拟预览失败（测试）')
    await clickTab('backups')
    const errorOnBackups = hasText('模拟预览失败（测试）')
    await clickTab('vault')
    const errorOnVault = hasText('模拟预览失败（测试）')
    await clickTab('sync')
    const errorBackOnSync = hasAlertWith('模拟预览失败（测试）')
    check(
      'C12 同步预览错误只显示在同步英雄卡（role=alert），切到其它 tab 不可见、切回仍在、切 tab 不发请求',
      errorInHero && !errorOnShare && !errorOnBackups && !errorOnVault && errorBackOnSync && requests.length === errReqBeforeTabs,
      `hero=${errorInHero} share=${errorOnShare} backups=${errorOnBackups} vault=${errorOnVault} back=${errorBackOnSync}`,
    )
    await click(findButton('刷新'))
    check('C13 刷新清除同步错误与旧反馈', !hasText('模拟预览失败（测试）'))

    // Refresh failure → page-level alert + blocked actions + retry.
    onceResponder('status', { error: { code: 'status-down', message: '状态接口暂时不可用（测试）' } })
    await click(findButton('刷新'))
    check(
      'C14 刷新失败：页级 role=alert「无法读取同步状态：…」，动作被禁用，页头刷新仍可重试',
      hasAlertWith('无法读取同步状态：状态接口暂时不可用（测试）') &&
        findButton('预览远端')?.props.disabled === true &&
        findButton('刷新')?.props.disabled === false,
      alertNodes().map((n) => textOf(n)).slice(0, 2).join('|'),
    )
    await click(findButton('刷新'))
    check(
      'C15 重试刷新成功：页级错误清除、动作恢复，状态仍为已同步',
      !hasAlertWith('状态接口暂时不可用（测试）') && findButton('预览远端')?.props.disabled === false && heroBadgeText() === '已同步',
    )

    // Synthetic preview: diff rows, conflict/requiredEnv warnings, missing plugins, prompt copy (E1/E2).
    {
      const synth = {
        source: 'remote',
        remote: { revision: 7, digest: 'remote-digest', updatedAt: new Date(Date.now() - 3600_000).toISOString(), device: { name: 'Peer' }, profile: 'desktop', files: {}, bundles: [] },
        local: { digest: 'local-digest', files: {} },
        diff: { changed: ['package.json', 'cordis.patch.yml'], added: ['pnpm-workspace.yaml'], removed: [] },
        files: [
          { name: 'package.json', status: 'local-only' },
          { name: 'cordis.patch.yml', status: 'both' },
          { name: 'pnpm-workspace.yaml', status: 'remote-only' },
          { name: 'same.txt', status: 'same' },
        ],
        diffs: {
          'package.json': { text: '@@ -1 +1 @@\n-old\n+new\n', added: 1, removed: 1, truncated: false },
          'cordis.patch.yml': { text: '@@ -1 +1 @@\n-U2: 1\n+local: 2\n', added: 1, removed: 1, truncated: false },
          'pnpm-workspace.yaml': { text: '', added: 0, removed: 0, truncated: false },
        },
        missing: [
          { name: 'auto-plugin', spec: '1.2.3', localInstall: false, installable: true },
          { name: 'local-plugin', spec: 'file:../local', localInstall: true, installable: false, reason: '本地目录插件，源码在另一台机器上' },
          { name: 'git-plugin', spec: 'github:foo/bar', localInstall: false, installable: false, reason: '不是 registry 版本（git / 压缩包 / 路径），不会自动安装' },
        ],
        manualPrompt: '请在这个 profile 里安装 auto-plugin@1.2.3、local-plugin、git-plugin。',
        requiredEnv: ['UI_TEST_KEY', 'OTHER_KEY'],
        ignored: [],
        state: 'in-sync',
        requiresForce: false,
      }
      onceResponder('pull', { data: synth })
      await click(findButton('预览远端'))
      const diffCard = sectionWithHeading('差异与冲突')
      const missingCard = sectionWithHeading('插件安装')
      const rowNames = ['package.json', 'cordis.patch.yml', 'pnpm-workspace.yaml']
      const rowTexts = rowNames.map((name) => textOf(fileRowFor(name) ?? { children: [] }))
      check(
        'C16 合成预览：英雄卡显示 previewReady(2 changed/1 added)，只渲染 3 个非 same 差异行，状态/计数正确',
        hasStatusWith('远端版本 7：2 个文件内容不同，1 个文件本地缺失。') &&
          diffCard !== undefined && missingCard !== undefined &&
          rowTexts[0].includes('package.json') && rowTexts[0].includes('仅本地改') && rowTexts[0].includes('+1 −1') &&
          rowTexts[1].includes('cordis.patch.yml') && rowTexts[1].includes('两边都改') && rowTexts[1].includes('+1 −1') &&
          rowTexts[2].includes('pnpm-workspace.yaml') && rowTexts[2].includes('仅远端改') &&
          !hasText('same.txt'),
        rowTexts.map((t) => t.slice(0, 80)).join(' || '),
      )
      check(
        'C17 冲突与 requiredEnv 警示：conflictWarn 列出 cordis.patch.yml，requiredEnvLine 列出两项（role=alert）',
        hasAlertWith('本地和远端都改过这些文件，直接应用会丢掉本地改动：cordis.patch.yml') &&
          hasAlertWith('导入后请在「设置 → 模型」里补上这些凭据（API Key 不随文件走）：UI_TEST_KEY, OTHER_KEY'),
        alertNodes().map((n) => textOf(n)).join(' | '),
      )
      const diffBtnPkg = within(fileRowFor('package.json'), (n) => n.type === 'button' && textOf(n).trim() === '看差异')[0]
      const diffBtnYaml = within(fileRowFor('pnpm-workspace.yaml'), (n) => n.type === 'button' && textOf(n).trim() === '看差异')[0]
      check(
        'C18 差异按钮：可用行 aria-expanded=false + aria-controls；无 diff 文本的行按钮禁用',
        diffBtnPkg?.props['aria-expanded'] === false && diffBtnPkg?.props['aria-controls'] === 'ps-diff-0-diff' && diffBtnPkg?.props.disabled === false &&
          diffBtnYaml?.props.disabled === true,
        `pkg=${JSON.stringify({ expanded: diffBtnPkg?.props['aria-expanded'], controls: diffBtnPkg?.props['aria-controls'], disabled: diffBtnPkg?.props.disabled })} yamlDisabled=${diffBtnYaml?.props.disabled}`,
      )
      await click(diffBtnPkg)
      const prePkg = byId('ps-diff-0-diff')
      const expandedBtnPkg = within(fileRowFor('package.json'), (n) => n.type === 'button')[0]
      check(
        'C19 看差异 → 展开 aria-expanded=true、出现 directionHint 与可聚焦 pre（含 diff 文本）',
        expandedBtnPkg?.props['aria-expanded'] === true && textOf(expandedBtnPkg).trim() === '收起' &&
          prePkg?.type === 'pre' && prePkg?.props.tabIndex === 0 && textOf(prePkg).includes('-old') && textOf(prePkg).includes('+new') &&
          allTexts().filter((t) => t.includes('差异方向：本地 → 远端')).length === 1,
        prePkg ? textOf(prePkg) : 'no pre',
      )
      const diffBtnCordis = within(fileRowFor('cordis.patch.yml'), (n) => n.type === 'button' && textOf(n).trim() === '看差异')[0]
      await click(diffBtnCordis)
      check(
        'C20 同一组只展开一行：点开 cordis 行后 package 行收起、cordis 行展开且 pre id 对应',
        within(fileRowFor('package.json'), (n) => n.type === 'button')[0]?.props['aria-expanded'] === false &&
          byId('ps-diff-0-diff') === undefined &&
          within(fileRowFor('cordis.patch.yml'), (n) => n.type === 'button')[0]?.props['aria-expanded'] === true &&
          byId('ps-diff-1-diff')?.type === 'pre',
      )
      await click(within(fileRowFor('cordis.patch.yml'), (n) => n.type === 'button')[0])
      check('C21 收起差异：pre 移除、aria-expanded=false', byId('ps-diff-1-diff') === undefined && within(fileRowFor('cordis.patch.yml'), (n) => n.type === 'button')[0]?.props['aria-expanded'] === false)
      // Re-open package, switch tabs and back → openFile kept.
      await click(within(fileRowFor('package.json'), (n) => n.type === 'button')[0])
      const reqBeforeTabKeep = requests.length
      await clickTab('share')
      const diffHiddenOnShare = !hasText('差异与冲突') && !hasText('插件安装') && byId('ps-diff-0-diff') === undefined
      await clickTab('sync')
      check(
        'C22 切 tab 再回同步：差异展开状态（openFile）保留、预览保留、不发请求；其它 tab 不渲染差异/插件卡',
        diffHiddenOnShare && byId('ps-diff-0-diff') !== undefined && requests.length === reqBeforeTabKeep,
        `hiddenShare=${diffHiddenOnShare} pre=${Boolean(byId('ps-diff-0-diff'))} req+${requests.length - reqBeforeTabKeep}`,
      )
      await click(within(fileRowFor('package.json'), (n) => n.type === 'button')[0])
      // Missing entries + prompt copy + copy failure.
      const missingText = textOf(missingCard ?? { children: [] })
      const promptArea = promptTextarea('ps-prompt-sync')
      const copyPromptBtn = promptCopyButton()
      await click(copyPromptBtn)
      check(
        'C23 插件安装卡：自动/手动标签、本地目录说明、手动原因、只读安装提示词 textarea 与关联标签',
        missingText.includes('auto-plugin@1.2.3') && missingText.includes('应用时自动安装') &&
          missingText.includes('local-plugin（本地目录: file:../local）') && missingText.includes('需手动安装') &&
          missingText.includes('git-plugin@github:foo/bar') && missingText.includes('本地目录插件，源码在另一台机器上') &&
          missingText.includes('不是 registry 版本（git / 压缩包 / 路径），不会自动安装') &&
          promptArea?.props.readOnly === true && promptArea?.props.value === synth.manualPrompt &&
          labelFor('ps-prompt-sync') === '安装提示词' &&
          !hasText('没有需要手动安装的插件。'),
        missingText.slice(0, 260),
      )
      check(
        'C24 复制提示词：剪贴板等于 manualPrompt，按钮/live 区显示已复制提示词',
        clipboardText === synth.manualPrompt && hasText('已复制提示词') && hasStatusWith('已复制提示词'),
        clipboardText.slice(0, 40),
      )
      clipboardFail = true
      await click(promptCopyButton())
      clipboardFail = false
      check('C25 复制提示词失败：就近显示 copyFailed（role=alert）', hasAlertWith('复制失败，请检查剪贴板权限后重试。'), alertNodes().map((n) => textOf(n)).join('|'))
      const statusBeforeClear = fetchCounts.status ?? 0
      const pullBeforeClear = fetchCounts.pull ?? 0
      await click(findButton('刷新'))
      check(
        'C26 刷新清除合成预览：差异行/插件卡/提示词消失并回到 diffEmpty，仅多发一次 status、无额外 pull',
        byId('ps-diff-0-diff') === undefined && fileRowFor('package.json') === undefined && !hasText('插件安装') &&
          promptTextarea('ps-prompt-sync') === undefined && hasText('暂无差异。点「预览远端」查看与远端的差异。') &&
          fileRowFor('cordis.patch.yml') === undefined && !hasText('本地和远端都改过这些文件') &&
          (fetchCounts.status ?? 0) === statusBeforeClear + 1 && (fetchCounts.pull ?? 0) === pullBeforeClear,
        JSON.stringify({
          missing: hasText('插件安装'), prompt: promptTextarea('ps-prompt-sync') !== undefined,
          emptyHint: hasText('暂无差异。点「预览远端」查看与远端的差异。'), both: fileRowFor('cordis.patch.yml') !== undefined,
          statusBeforeClear, status: fetchCounts.status, pullBeforeClear, pull: fetchCounts.pull,
        }),
      )
    }

    // ── local-ahead: auto preview once, apply confirmation cancel/confirm, push ──
    await writeFile(join(U1.profileDir, 'cordis.patch.yml'), 'U1: local\n', 'utf8')
    {
      const statusBefore = fetchCounts.status ?? 0
      const pullBefore = fetchCounts.pull ?? 0
      await click(findButton('刷新'))
      const pullDelta = (fetchCounts.pull ?? 0) - pullBefore
      const primary = heroActionButtons()[0]
      check(
        'C27 local-ahead：自动预览 pull 恰好一次；徽标/提示/动作顺序=推送(主)、预览、应用',
        heroBadgeText() === '本地有改动' && hasText('本地有改动 · 下一步：推送本机（应用远端会先要求确认）') &&
          JSON.stringify(heroActionLabels()) === JSON.stringify(['推送本机', '预览远端', '应用远端']) &&
          primary?.props.className.includes('ps-primary') && primary?.props.style?.fontWeight === 600 &&
          !heroActionButtons()[1]?.props.className.includes('ps-primary') &&
          (fetchCounts.status ?? 0) === statusBefore + 1 && pullDelta === 1,
        `badge=${heroBadgeText()} actions=${heroActionLabels().join(',')} pull+${pullDelta}`,
      )
      const reqBeforeApply = requests.length
      await click(findButton('应用远端'))
      const applyNotice = nodes().find((n) => n.props?.role === 'group' && within(n, (c) => c.type === 'button' && textOf(c).trim() === '确认覆盖本地并应用').length > 0)
      check(
        'C28 local-ahead 点应用远端：不立即写盘，英雄卡内联确认 confirmApplyLocalAhead + 确认/取消',
        hasText('本机有尚未同步的改动；应用远端会覆盖它们（会先自动备份）。只想上传本机请点「推送本机」。') &&
          applyNotice !== undefined && within(applyNotice, (c) => c.type === 'button' && textOf(c).trim() === '取消').length === 1 &&
          applyNotice?.props?.style?.display === 'flex' &&
          (await readFile(join(U1.profileDir, 'cordis.patch.yml'), 'utf8')) === 'U1: local\n',
        `notice=${Boolean(applyNotice)}`,
      )
      const reqAfterApplyAttempt = requests.length
      const reqBeforeCancel = requests.length
      await click(findButton('取消'))
      check(
        'C29 取消应用确认：确认块消失、无 force 写请求、本地改动保留',
        !hasText('只想上传本机请点「推送本机」') && (await readFile(join(U1.profileDir, 'cordis.patch.yml'), 'utf8')) === 'U1: local\n' &&
          requests.length === reqBeforeCancel &&
          requests.slice(reqAfterApplyAttempt - 1).every((r) => !(r.action === 'pull' && r.body?.apply === true && r.body?.force === true)),
      )
      check('R-U2-C29（防回退）取消应用确认后焦点回到触发按钮「应用远端」', focusReturnedTo('button:应用远端'), focusDetail())
      await click(findButton('应用远端'))
      await click(findButton('确认覆盖本地并应用'))
      const applyReq = requests.filter((r) => r.action === 'pull' && r.body?.apply === true && r.body?.force === true).at(-1)
      check(
        'C30 确认应用：pull apply+force 携带预览 digest/revision，成功提示含版本与备份路径并回到已同步',
        applyReq !== undefined && applyReq.body.expectedRemoteRevision === 1 && typeof applyReq.body.expectedLocalDigest === 'string' &&
          hasStatusWith('已应用远端版本 1；备份在') &&
          hasText('已同步') && !hasText('需要重启') && (await readFile(join(U1.profileDir, 'cordis.patch.yml'), 'utf8')) === 'U2: 1\n',
        JSON.stringify(applyReq?.body),
      )
    }

    // Backups tab: relative time exactly once, inline restore confirm cancel/confirm, result stays in tab.
    {
      const reqBeforeTab = requests.length
      await clickTab('backups')
      const backupRows = nodes().filter((n) => n.type === 'span' && typeof n.props.title === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(n.props.title))
      const firstRow = backupRows[0]
      const rowTime = firstRow ? textOf(firstRow).trim() : ''
      const backupCard = nodes().find((n) => n.type === 'section' && n.props?.['aria-label'] === '备份与回滚')
      check(
        'C31 备份 tab：列表含备份，相对时间只出现一次（非 1h1h），有文件数行与备份 id title，无空态',
        backupCard !== undefined && backupRows.length >= 1 &&
          /^\d+[smhd]$/.test(rowTime) && !/(\d+[smhd])\1/.test(rowTime) &&
          hasText('3 个配置文件') && hasText('每次应用/导入前都会备份这 3 个配置文件') &&
          !hasText('还没有备份。') && legacyWording() === false,
        `rows=${backupRows.length} time=${rowTime}`,
      )
      const restoreBtn = within(backupCard, (n) => n.type === 'button' && textOf(n).trim() === '恢复此备份')[0]
      const reqBeforeRestore = requests.length
      await click(restoreBtn)
      const restoreConfirm = nodes()
        .filter(
          (n) => n.type === 'div' && within(n, (c) => c.type === 'button' && textOf(c).trim() === '确认恢复备份').length > 0 &&
            within(n, (c) => c.type === 'span' && firstRow && c.props?.title === firstRow.props.title).length > 0,
        )
        .sort((a, b) => within(a, () => true).length - within(b, () => true).length)[0]
      check(
        'C32 点恢复先内联确认（紧贴该备份行，含 confirmRestore/确认/取消），不发请求',
        restoreConfirm !== undefined && hasText('恢复这份备份会用备份里的配置文件覆盖当前配置（会先备份当前状态；已安装插件不会回滚）。继续？') &&
          requests.length === reqBeforeRestore && findButton('确认恢复备份') !== undefined,
        `req+${requests.length - reqBeforeRestore}`,
      )
      await click(findButton('取消'))
      check(
        'C33 取消恢复：确认消失、无 restore 请求、备份行仍在',
        !hasText('恢复这份备份会用备份里的配置文件覆盖当前配置') && requests.filter((r) => r.action === 'restore').length === 0 &&
          within(backupCard, (n) => n.type === 'button' && textOf(n).trim() === '恢复此备份').length >= 1,
      )
      await click(within(backupCard, (n) => n.type === 'button' && textOf(n).trim() === '恢复此备份')[0])
      await click(findButton('确认恢复备份'))
      const restoreId = requests.filter((r) => r.action === 'restore').at(-1)?.body?.id
      const restoredText = hasStatusWith('已恢复备份') && hasText('恢复前状态已备份到')
      const afterRestore = await readFile(join(U1.profileDir, 'cordis.patch.yml'), 'utf8')
      const reqAfterRestore = requests.length
      await clickTab('sync')
      const hiddenOnSync = !hasText('已恢复备份')
      await clickTab('backups')
      check(
        'C34 确认恢复：restore{id} 成功并显示恢复前备份路径、新备份出现在列表、结果仅属备份 tab 且切回仍在',
        restoreId === firstRow?.props.title && restoredText && (afterRestore === 'U1: local\n') &&
          requests.slice(reqAfterRestore).length === 0 && hiddenOnSync && hasText('已恢复备份'),
        `id=${restoreId} after=${JSON.stringify(afterRestore)} hiddenOnSync=${hiddenOnSync}`,
      )
    }
    // local-ahead push after restore (status now local-ahead) → rev2.
    await clickTab('sync')
    {
      check('C35 恢复后同步 tab 显示本地有改动（刷新后的真实状态）', heroBadgeText() === '本地有改动', `badge=${heroBadgeText()}`)
      await click(findButton('推送本机'))
      const pushReq = requests.filter((r) => r.action === 'push').at(-1)
      check(
        'C36 local-ahead 推送成功：非 force push、回已同步、提示「已推送，远端版本 2。」',
        pushReq?.body?.force === false && hasStatusWith('已推送，远端版本 2。') && heroBadgeText() === '已同步',
        JSON.stringify(pushReq?.body),
      )
      check('R-U2-C36 local-ahead 推送成功（推送按钮卸载）后焦点落到状态标题', focusReturnedTo('#ps-hero-title'), focusDetail())
    }

    // remote-ahead: U2 force pushes rev3; U1 sees remote-ahead. Push → remote-changed → confirm; cancel then confirm → rev4.
    await writeFile(join(U2.profileDir, 'cordis.patch.yml'), 'U2: 3\n', 'utf8')
    await call(U2, 'push', { force: true })
    {
      const pullBefore = fetchCounts.pull ?? 0
      await click(findButton('刷新'))
      const autoPull = (fetchCounts.pull ?? 0) - pullBefore
      check(
        'C37 remote-ahead：自动预览一次；徽标/提示/主按钮=应用远端（主），顺序 应用/预览/推送',
        heroBadgeText() === '远端有更新' && hasText('远端有更新 · 下一步：应用远端（先自动备份）') &&
          JSON.stringify(heroActionLabels()) === JSON.stringify(['应用远端', '预览远端', '推送本机']) &&
          heroActionButtons()[0]?.props.className.includes('ps-primary') && autoPull === 1,
        `${heroBadgeText()} ${heroActionLabels().join(',')} pull+${autoPull}`,
      )
      const forcePushesBefore = requests.filter((r) => r.action === 'push' && r.body?.force === true).length
      await click(findButton('推送本机'))
      check(
        'C38 remote-ahead 推送触发 remote-changed：转成覆盖远端确认（版本号），不显示原始错误；取消后无 force 写',
        hasText('远端已有一份快照（版本 3）') && findButton('确认覆盖远端并推送') !== undefined &&
          !hasText('远端快照比这台机器上的记录更新') &&
          requests.filter((r) => r.action === 'push' && r.body?.force === true).length === forcePushesBefore,
        alertNodes().map((n) => textOf(n)).join('|'),
      )
      await click(findButton('取消'))
      await click(findButton('推送本机'))
      await click(findButton('确认覆盖远端并推送'))
      const forcePush = requests.filter((r) => r.action === 'push' && r.body?.force === true).at(-1)
      check(
        'C39 确认覆盖远端并推送：force:true，远端版本 4，回已同步',
        forcePush !== undefined && hasStatusWith('已推送，远端版本 4。') && heroBadgeText() === '已同步',
        JSON.stringify(forcePush?.body),
      )
    }
    // remote-ahead again (rev6): apply(false) succeeds directly without additional confirm and backs up.
    await writeFile(join(U2.profileDir, 'cordis.patch.yml'), 'U2: 6\n', 'utf8')
    await call(U2, 'push', { force: true })
    {
      await click(findButton('刷新'))
      const autoPull = fetchCounts.pull ?? 0
      await click(findButton('应用远端'))
      const directApply = requests.filter((r) => r.action === 'pull' && r.body?.apply === true).at(-1)
      check(
        'C40 remote-ahead 无本地改动时点应用远端直接成功（force:false，带备份路径），不弹额外确认',
        heroBadgeText() === '已同步' && hasStatusWith('已应用远端版本 5；备份在') &&
          directApply?.body?.force === false && (await readFile(join(U1.profileDir, 'cordis.patch.yml'), 'utf8')) === 'U2: 6\n' &&
          !hasText('确认覆盖本地并应用'),
        JSON.stringify(directApply?.body),
      )
      check('R-U2-C40 remote-ahead 应用成功（应用按钮卸载）后焦点落到状态标题', focusReturnedTo('#ps-hero-title'), focusDetail())
    }

    // diverged: remote rev7 + local edit; conflict row, push/apply confirms, stale-preview.
    await writeFile(join(U2.profileDir, 'cordis.patch.yml'), 'U2: 7\n', 'utf8')
    await call(U2, 'push', { force: true })
    await writeFile(join(U1.profileDir, 'cordis.patch.yml'), 'U1: 7\n', 'utf8')
    {
      const pullBefore = fetchCounts.pull ?? 0
      await click(findButton('刷新'))
      const autoPull = (fetchCounts.pull ?? 0) - pullBefore
      const bothRow = fileRowFor('cordis.patch.yml')
      check(
        'C41 diverged：自动预览一次；徽标/提示；主按钮=预览远端，顺序 预览/推送/应用；存在「两边都改」差异并提示冲突',
        heroBadgeText() === '两端都改过' && hasText('两端都改过 · 先看差异，再选用本地还是远端') &&
          JSON.stringify(heroActionLabels()) === JSON.stringify(['预览远端', '推送本机', '应用远端']) &&
          heroActionButtons()[0]?.props.className.includes('ps-primary') && autoPull === 1 &&
          textOf(bothRow ?? { children: [] }).includes('两边都改') &&
          hasAlertWith('本地和远端都改过这些文件，直接应用会丢掉本地改动：cordis.patch.yml'),
        `${heroBadgeText()} ${heroActionLabels().join(',')} pull+${autoPull}`,
      )
      const toggleBtn = within(bothRow, (n) => n.type === 'button')[0]
      await click(toggleBtn)
      const pre = byId('ps-diff-0-diff')
      check(
        'C42 冲突行展开真实 unified diff：可聚焦 pre 含双方改动内容',
        pre?.type === 'pre' && pre?.props.tabIndex === 0 && textOf(pre).includes('U1: 7') && textOf(pre).includes('U2: 7'),
        pre ? textOf(pre).slice(0, 160) : 'no pre',
      )
      await click(within(fileRowFor('cordis.patch.yml'), (n) => n.type === 'button')[0])
      // Push → diverged remote-changed → push confirm; cancel.
      const forceBefore = requests.filter((r) => r.action === 'push' && r.body?.force === true).length
      await click(findButton('推送本机'))
      check(
        'C43 diverged 推送：remote-changed 也转覆盖远端确认（版本 6），取消无 force 写',
        hasText('远端已有一份快照（版本 6）') && findButton('确认覆盖远端并推送') !== undefined &&
          requests.filter((r) => r.action === 'push' && r.body?.force === true).length === forceBefore && hasText('已推送，远端版本 6。') === false,
        alertNodes().map((n) => textOf(n)).join('|'),
      )
      await click(findButton('取消'))
      // Apply → diverged confirm body; cancel.
      await click(findButton('应用远端'))
      check(
        'C44 diverged 应用：显示通用 confirmApplyBody（先自动备份），取消不写',
        hasText('将用远端快照覆盖本机这 3 个文件') && hasText('会话记录、插件数据与 API Key 不在快照内。') && findButton('确认覆盖本地并应用') !== undefined &&
          (await readFile(join(U1.profileDir, 'cordis.patch.yml'), 'utf8')) === 'U1: 7\n',
      )
      await click(findButton('取消'))
      check('C45 取消 diverged 应用确认后本地改动保留、确认块消失', !hasText('将用远端快照覆盖本机这 3 个文件') && (await readFile(join(U1.profileDir, 'cordis.patch.yml'), 'utf8')) === 'U1: 7\n')
      // Confirm apply → synthetic stale-preview: preview cleared, error in hero, no write.
      await click(findButton('应用远端'))
      onceResponder('pull', (body) => (body?.apply === true ? { error: { code: 'stale-preview', message: '本地配置在预览之后发生了变化，请重新预览再应用。' } } : undefined))
      await click(findButton('确认覆盖本地并应用'))
      check(
        'C46 stale-preview：apply 被拒后就近显示错误、预览/差异清空、本地文件未写、提示可重新预览',
        hasAlertWith('本地配置在预览之后发生了变化，请重新预览再应用。') &&
          !hasText('本地和远端都改过这些文件') && byId('ps-diff-0-diff') === undefined &&
          (await readFile(join(U1.profileDir, 'cordis.patch.yml'), 'utf8')) === 'U1: 7\n' &&
          findButton('预览远端') !== undefined,
        alertNodes().map((n) => textOf(n)).join('|'),
      )
      // Re-preview then apply → success rev7.
      await click(findButton('预览远端'))
      check('C47 stale 后重新预览恢复差异列表与 previewReady 提示', fileRowFor('cordis.patch.yml') !== undefined && hasStatusWith('远端版本 6：1 个文件内容不同'))
      await click(findButton('应用远端'))
      await click(findButton('确认覆盖本地并应用'))
      const lastApply = requests.filter((r) => r.action === 'pull' && r.body?.apply === true).at(-1)
      check(
        'C48 重新预览后确认应用成功：rev6、force:true、写入远端内容并回已同步',
        lastApply?.body?.force === true && lastApply?.body?.expectedRemoteRevision === 6 &&
          hasStatusWith('已应用远端版本 6；备份在') && heroBadgeText() === '已同步' &&
          (await readFile(join(U1.profileDir, 'cordis.patch.yml'), 'utf8')) === 'U2: 7\n',
        JSON.stringify(lastApply?.body),
      )
    }

    // remote-missing: delete remote snapshot → only push (primary), no preview/apply, push rebuilds rev1.
    {
      const delStatus = (await call(U1, 'status')).data
      const delRes = await realFetch(
        `${serverUrl}/v1/snapshot?account=${encodeURIComponent(delStatus.account.userId)}&ns=${encodeURIComponent(delStatus.namespace)}`,
        { method: 'DELETE', headers: { authorization: `Bearer ${syncKey}` } },
      )
      if (!delRes.ok) throw new Error(`DELETE snapshot failed: ${delRes.status}`)
      const pullBefore = fetchCounts.pull ?? 0
      const statusBefore = fetchCounts.status ?? 0
      await click(findButton('刷新'))
      check(
        'C49 remote-missing：徽标「远端没有快照」+ 提示推送；唯一主按钮=推送本机，无预览/应用，不自动 pull，不误报未配置',
        heroBadgeText() === '远端没有快照' && hasText('远端没有快照 · 下一步：推送本机') &&
          JSON.stringify(heroActionLabels()) === JSON.stringify(['推送本机']) &&
          heroActionButtons()[0]?.props.className.includes('ps-primary') &&
          findButton('预览远端') === undefined && findButton('应用远端') === undefined &&
          !hasText('还没有配置同步服务') && !hasAlertWith('未配置') &&
          (fetchCounts.pull ?? 0) === pullBefore && (fetchCounts.status ?? 0) === statusBefore + 1,
        `${heroBadgeText()} ${heroActionLabels().join(',')} pull+${(fetchCounts.pull ?? 0) - pullBefore}`,
      )
      await click(findButton('推送本机'))
      check(
        'C50 remote-missing 推送重建：非 force、远端版本 1、回已同步',
        hasStatusWith('已推送，远端版本 1。') && heroBadgeText() === '已同步' &&
          requests.filter((r) => r.action === 'push').at(-1)?.body?.force === false,
      )
    }

    // remoteError: point U1 at an unreachable URL, refresh → no CTA, error block, no auto pull; restore.
    {
      await call(U1, 'settings', { serverUrl: 'http://127.0.0.1:1' })
      const pullBefore = fetchCounts.pull ?? 0
      await click(findButton('刷新'))
      const remoteErrAlert = alertNodes().find((n) => /:/.test(textOf(n)) && textOf(n).trim().length > 2)
      check(
        'C51 remoteError：徽标「远端不可达」+ hint，错误块显示 code/message，无任何同步 CTA，不自动 pull，刷新仍可用',
        heroBadgeText() === '远端不可达' && hasText('远端不可达 · 检查地址/网络后点刷新') &&
          heroActionButtons().length === 0 && findButton('推送本机') === undefined && findButton('预览远端') === undefined && findButton('应用远端') === undefined &&
          hasAlertWith('远端不可达 · 检查地址/网络后点刷新') === false && remoteErrAlert !== undefined &&
          (fetchCounts.pull ?? 0) === pullBefore && findButton('刷新')?.props.disabled === false,
        `${heroBadgeText()} alerts=${alertNodes().map((n) => textOf(n)).join(' | ')} pull+${(fetchCounts.pull ?? 0) - pullBefore}`,
      )
      await call(U1, 'settings', { serverUrl })
      await click(findButton('刷新'))
      check(
        'C52 远端恢复后刷新回到已同步矩阵（仅预览远端可用），错误块消失',
        heroBadgeText() === '已同步' && JSON.stringify(heroActionLabels()) === JSON.stringify(['预览远端']) &&
          !hasText('远端不可达') && !hasText('尚未同步'),
      )
    }
  }

  // ═══ C. empty / never-synced / not-configured / file mode ═════════════════
  console.log('\n[C] 状态矩阵其余分支与默认落点')
  {
    const E = await mk('E', 'E: empty\n')
    const eKey = (await call(E, 'keygen', {})).data.key
    await call(E, 'settings', { serverUrl, syncKey: eKey })
    const client = createClient()
    mountSlot(client, 'main', E, {})
    await settle()
    const pullCount = fetchCounts.pull ?? 0
    check(
      'C53 empty：徽标「尚未同步」+ 提示推送；仅推送本机主按钮；不自动 pull，不误报未配置',
      heroBadgeText() === '尚未同步' && hasText('远端还没有快照 · 下一步：推送本机') &&
        JSON.stringify(heroActionLabels()) === JSON.stringify(['推送本机']) &&
        heroActionButtons()[0]?.props.className.includes('ps-primary') &&
        pullCount === 0 && !hasText('还没有配置同步服务'),
      `badge=${heroBadgeText()} actions=${heroActionLabels().join(',')} pull=${pullCount}`,
    )
    await click(findButton('推送本机'))
    const pushedReq = requests.filter((r) => r.action === 'push').at(-1)
    check(
      'C54 empty 推送成功：非 force、rev1、回已同步，出现仅预览远端',
      pushedReq?.body?.force === false && hasStatusWith('已推送，远端版本 1。') && heroBadgeText() === '已同步' &&
        JSON.stringify(heroActionLabels()) === JSON.stringify(['预览远端']),
    )
    check('R-U2-C54 empty 推送成功（推送按钮卸载）后焦点落到状态标题', focusReturnedTo('#ps-hero-title'), focusDetail())

    const N = await mk('N', 'N: never\n')
    await call(N, 'settings', { serverUrl, syncKey })
    const clientN = createClient()
    const remoteRev = (await call(N, 'status')).data.remote?.revision
    mountSlot(clientN, 'main', N, {})
    await settle()
    const nPull = fetchCounts.pull ?? 0
    check(
      'C55 never-synced：自动预览一次；徽标「从未同步」；主按钮=应用远端，顺序 应用/预览/推送',
      heroBadgeText() === '从未同步' && hasText('这台电脑从未同步 · 下一步：先预览，再确认应用') &&
        JSON.stringify(heroActionLabels()) === JSON.stringify(['应用远端', '预览远端', '推送本机']) &&
        heroActionButtons()[0]?.props.className.includes('ps-primary') && nPull === 1,
      `badge=${heroBadgeText()} actions=${heroActionLabels().join(',')} pull=${nPull}`,
    )
    const nApplyConfirmsBefore = requests.filter((r) => r.action === 'pull' && r.body?.apply === true && r.body?.force === true).length
    await click(findButton('应用远端'))
    check(
      'C56 never-synced 点应用：先内联确认 confirmApplyBody（不写盘），取消后无 force 写',
      hasText('将用远端快照覆盖本机这 3 个文件') && findButton('确认覆盖本地并应用') !== undefined &&
        requests.filter((r) => r.action === 'pull' && r.body?.apply === true && r.body?.force === true).length === nApplyConfirmsBefore &&
        (await readFile(join(N.profileDir, 'cordis.patch.yml'), 'utf8')) === 'N: never\n',
      alertNodes().map((n) => textOf(n)).join('|'),
    )
    await click(findButton('取消'))
    await click(findButton('推送本机'))
    check(
      'C57 never-synced 点推送：显示覆盖远端确认 confirmPushBody（含远端版本号），取消不发 force push',
      hasText(`远端已有一份快照（版本 ${remoteRev}）`) && findButton('确认覆盖远端并推送') !== undefined &&
        requests.filter((r) => r.action === 'push' && r.body?.force === true).length === 0,
      `rev=${remoteRev}`,
    )
    await click(findButton('取消'))
    await click(findButton('应用远端'))
    await click(findButton('确认覆盖本地并应用'))
    const nApply = requests.filter((r) => r.action === 'pull' && r.body?.apply === true && r.body?.force === true).at(-1)
    check(
      'C58 never-synced 确认应用成功：force:true、带预期摘要/远端版本、写入远端内容并回到已同步',
      nApply !== undefined && nApply.body.expectedRemoteRevision === remoteRev && typeof nApply.body.expectedLocalDigest === 'string' &&
        hasStatusWith(`已应用远端版本 ${remoteRev}；备份在`) && heroBadgeText() === '已同步' &&
        (await readFile(join(N.profileDir, 'cordis.patch.yml'), 'utf8')) === 'U2: 7\n',
      JSON.stringify(nApply?.body),
    )
  }
  {
    const NC = await mk('NC', 'NC: 1\n')
    await call(NC, 'settings', { mode: 'lan' })
    const client = createClient()
    mountSlot(client, 'main', NC, {})
    await settle()
    const pullCount = fetchCounts.pull ?? 0
    check(
      'C59 未配置：徽标「未配置」+ notConfigured/notConfiguredHint 引导去插件设置，无 CTA/不自动 pull/不重复未配置',
      heroBadgeText() === '未配置' && hasText('还没有配置同步服务。') &&
        hasText('请到「配置同步」插件设置页填写服务地址与同步密钥，然后回到这里刷新。') &&
        heroActionButtons().length === 0 && findButton('推送本机') === undefined && findButton('应用远端') === undefined && findButton('去导出与导入') === undefined &&
        pullCount === 0 && countTextOccurrences('还没有配置同步服务') === 1 && hasText('自建服务'),
      `badge=${heroBadgeText()} actions=${heroActionLabels().join(',')} notConfiguredCount=${countTextOccurrences('还没有配置同步服务')} pull=${pullCount}`,
    )
    const statusBefore = fetchCounts.status ?? 0
    await click(findButton('刷新'))
    check('C60 未配置刷新只发一次 status，仍无 CTA', (fetchCounts.status ?? 0) === statusBefore + 1 && heroActionButtons().length === 0)
  }
  {
    const FILE = await mk('FILE', 'FILE: 1\n')
    // Residual URL/key must NOT be probed while mode=file (even pointing at an unreachable port).
    await call(FILE, 'settings', { serverUrl: 'http://127.0.0.1:1', syncKey: 'K'.repeat(32), mode: 'file' })
    const client = createClient()
    mountSlot(client, 'main', FILE, {})
    await settle()
    const pullCount = fetchCounts.pull ?? 0
    check(
      'C61 文件方式默认落「导出与导入」：徽标「文件方式」，不探测远端/无远端错误/无未配置误报，不自动 pull、不显示同步状态',
      activeTabId() === 'share' && hasText('文件方式') && heroBadgeText() === '' &&
        !hasText('还没有配置同步服务') && !hasText('远端不可达') && !hasText('已同步') && !hasText('尚未同步') &&
        pullCount === 0 && fetchCounts.status === 1 &&
        hasText('文件方式：选好档位导出，在另一台电脑导入即可。') &&
        findButton('导出配置文件') !== undefined && findButton('选择文件导入') !== undefined,
      `active=${activeTabId()} pull=${pullCount} status=${fetchCounts.status} notCfg=${hasText('还没有配置同步服务')}`,
    )
    check(
      'C62 文件方式首屏文案去重：hintFile 一次、无「不连接服务器」重复轰炸，导出/导入卡标题齐全',
      countTextOccurrences('文件方式：选好档位导出') === 1 && countTextOccurrences('不连接服务器') <= 1 &&
        hasText('导出配置') && hasText('导入配置') && hasText('导出分三档：完整迁移只给自己的另一台电脑') &&
        !hasText('文件方式不连接服务器；导出与导入在侧边栏'),
      `hintFile=${countTextOccurrences('文件方式：选好档位导出')} noServer=${countTextOccurrences('不连接服务器')}`,
    )
    // State retention across tabs in file mode: choose public tier, switch tabs and back.
    await click(findToggleButton('公开清单'))
    const reqBeforeTabs = requests.length
    await clickTab('sync')
      check(
        'C63 文件方式同步 tab：只显示文件说明卡 + 主样式「去导出与导入」，无推送/预览/应用/同步状态',
        heroBadgeText() === '文件方式' && hasText('导出配置文件发给另一台电脑（或朋友），在那台电脑上导入。') &&
          JSON.stringify(heroActionLabels()) === JSON.stringify(['去导出与导入']) &&
          heroActionButtons()[0]?.props.style?.fontWeight === 600 && String(heroActionButtons()[0]?.props.style?.border ?? '').includes('--dsw-alias-brand-primary') &&
          !hasText('已同步') && !hasText('尚未同步') && !hasText('差异与冲突') &&
          requests.length === reqBeforeTabs,
        `${heroBadgeText()} ${heroActionLabels().join(',')} req=${requests.length - reqBeforeTabs} done=${hasText('已同步')} notdone=${hasText('尚未同步')} diff=${hasText('差异与冲突')} guide=${hasText('导出配置文件发给另一台电脑（或朋友），在那台电脑上导入。')}`,
      )
    await click(findButton('去导出与导入'))
    check(
      'C64 点「去导出与导入」回到导出与导入 tab（0 请求），之前选择的公开清单档位保留',
      activeTabId() === 'share' && requests.length === reqBeforeTabs &&
        nodes().find((n) => n.type === 'button' && n.props['aria-pressed'] === true && textOf(n).trim() === '公开清单') !== undefined,
      `active=${activeTabId()} req+${requests.length - reqBeforeTabs}`,
    )
    check('R-U2-C64 文件方式点「去导出与导入」（按钮随 tab 卸载）后焦点落到「导出与导入」tab', focusReturnedTo('#ps-tab-share'), focusDetail())
    // Tab switching across all five with no network request; file mode tabs 备份/清单/保险箱 remain usable.
    const reqBeforeAllTabs = requests.length
    const seen = {}
    for (const id of ['backups', 'inventory', 'vault', 'sync', 'share']) {
      await clickTab(id)
      if (id === 'backups') seen.backups = hasText('每次应用/导入前都会备份这 3 个配置文件') && hasText('还没有备份。')
      if (id === 'inventory') seen.inventory = hasText('随身切换数据清单') && hasText('不会随配置快照走的数据（本机现状）')
      if (id === 'vault') seen.vault = hasText('加密 API Key 保险箱（可选）') && findButton('导出加密凭据文件') !== undefined
      if (id === 'sync') seen.sync = heroBadgeText() === '文件方式' && JSON.stringify(heroActionLabels()) === JSON.stringify(['去导出与导入'])
      if (id === 'share') seen.share = activeTabId() === 'share' && findButton('导出配置文件') !== undefined
    }
    check(
      'C65 五个 tab 切换（含文件方式）不发任何请求，只渲染当前 panel；备份/清单/保险箱可用',
      requests.length === reqBeforeAllTabs && activeTabId() === 'share' && seen.backups && seen.inventory && seen.vault && seen.sync && seen.share,
      JSON.stringify({ ...seen, req: requests.length - reqBeforeAllTabs }),
    )
  }

  // ═══ D. export/import/share on U1 (in-sync rev1) ═════════════════════════
  console.log('\n[D] 导出与导入 tab：档位、确认、错误、导入预览/确认')
  {
    const shareClient = createClient()
    mountSlot(shareClient, 'main', U1, {})
    await settle()
    await clickTab('share')
    const exportCard = () => sectionByLabelledby('ps-export-title')
    const importCard = () => sectionByLabelledby('ps-import-title')
    const tierPressed = () => nodes().find((n) => n.type === 'button' && n.props['aria-pressed'] === true)
    check(
      'D1 导出卡/导入卡分离：标题、说明、默认档位 team，仅渲染导出文件/复制配置，无 Markdown 按钮',
      exportCard() !== undefined && importCard() !== undefined &&
        hasText('导出配置') && hasText('导入配置') &&
        tierPressed() !== undefined && textOf(tierPressed()).trim() === '团队分享' &&
        nodes().filter((n) => n.type === 'button' && n.props['aria-pressed'] !== undefined).length === 3 &&
        hasText('导出分三档：完整迁移只给自己的另一台电脑，团队分享给队友，公开清单可公开发布。') &&
        findButton('导出配置文件') !== undefined && findButton('复制配置内容') !== undefined &&
        findButton('复制可读清单') === undefined && findButton('下载可读清单 (.md)') === undefined &&
        hasText('团队分享') && hasText('插件清单 + 依赖 + pnpm 工作区'),
      `pressed=${textOf(tierPressed() ?? { children: [] }).trim()}`,
    )
    const downloadCount = () => downloads.length
    const statusBefore = fetchCounts.status ?? 0
    const downloadsBefore = downloadCount()
    // Busy single-flight on gated export (D1), including tab switch while busy.
    const exportGate = installGate('export')
    const exportFileBtn = findButton('导出配置文件')
    const clickPromise = exportFileBtn.props.onClick()
    if (clickPromise && typeof clickPromise.then === 'function') await clickPromise
    await settle()
    const busyVisible = hasStatusWith('处理中…')
    const busyControlsDisabled =
      findButton('导出配置文件')?.props.disabled === true && findButton('复制配置内容')?.props.disabled === true &&
      findButton('选择文件导入')?.props.disabled === true && findButton('粘贴内容导入')?.props.disabled === true &&
      nodes().filter((n) => n.type === 'button' && n.props['aria-pressed'] !== undefined).every((b) => b.props.disabled === true) &&
      findButton('刷新')?.props.disabled === true
    const requestsWhileBusy = requests.length
    findButton('导出配置文件').props.onClick() // direct retry while busy must be a no-op
    await settle()
    const retryNoop = requests.length === requestsWhileBusy
    const reqBeforeSwitch = requests.length
    await clickTab('sync')
    const busyAfterTabSwitch = hasStatusWith('处理中…') && findButton('预览远端')?.props.disabled === true
    const busyHiddenResultInSync = !hasText('已导出')
    exportGate.release()
    await settle()
    const exportReq = requests.filter((r) => r.action === 'export').at(-1)
    const busyDone = !hasStatusWith('处理中…')
    const resultStillOnSyncTab = hasText('已导出') === false
    check(
      'D2 忙碌单飞：导出进行中页头显示「处理中…」(role=status)，全部动作/tab 档位/刷新禁用，再次点击不新增请求',
      exportGate.hits === 1 && busyVisible && busyControlsDisabled && retryNoop,
      `hits=${exportGate.hits} visible=${busyVisible} disabled=${busyControlsDisabled} noop=${retryNoop}`,
    )
    check(
      'D3 忙碌期间允许切 tab，忙碌提示保留、同步动作禁用；完成后导出结果不落在同步 tab',
      busyAfterTabSwitch && busyHiddenResultInSync && busyDone && resultStillOnSyncTab && activeTabId() === 'sync',
      `switchBusy=${busyAfterTabSwitch} done=${busyDone} onSync=${!resultStillOnSyncTab}`,
    )
    check(
      'D4 释放后导出完成：请求 {tier:team}，下载一个 .json，状态未刷新，切换回导出卡才显示成功结果',
      exportReq?.body?.tier === 'team' && downloadCount() === downloadsBefore + 1 && (fetchCounts.status ?? 0) === statusBefore,
      `req=${JSON.stringify(exportReq?.body)} downloads=${downloadCount()} status+${(fetchCounts.status ?? 0) - statusBefore}`,
    )
    await clickTab('share')
    check(
      'D5 回到导出与导入：导出成功结果出现于导出卡（role=status），含文件名/档位/详情；忙碌提示消失',
      hasStatusWith('已导出 dsh-profile-team-') && hasText('团队分享') && hasText('个文件（不含 cordis.patch.yml / 界面与插件偏好）') && !hasStatusWith('处理中…'),
      statusNodes().map((n) => textOf(n)).join('|').slice(0, 160),
    )
    const teamDownload = downloads.at(-1)
    const teamBlobText = teamDownload ? await blobs.get(teamDownload.url)?.text() : ''
    check(
      'D6 下载文件：名以 .json 结尾，内容为 dsh-profile-sync 导出 JSON（team 档不含 patch 手写密钥）',
      teamDownload?.name?.endsWith('.json') && teamDownload?.name?.includes('dsh-profile-team-') &&
        teamBlobText.includes('"format": "dsh-profile-sync"') && teamBlobText.includes('"tier": "team"') && !teamBlobText.includes('U2: 7'),
      `${teamDownload?.name} ${String(teamBlobText).slice(0, 80)}`,
    )
    // Copy config content (team).
    await click(findButton('复制配置内容'))
    check(
      'D7 复制配置内容：剪贴板为导出 JSON，导出卡显示已复制；不新增下载/不发 status',
      clipboardText.includes('"format": "dsh-profile-sync"') && clipboardText.includes('dsh-example') &&
        hasStatusWith('配置内容已复制到剪贴板。') && downloadCount() === downloadsBefore + 1 &&
        (fetchCounts.status ?? 0) === statusBefore,
      clipboardText.slice(0, 60),
    )
    // Public tier: markdown buttons only for public.
    const exportReqsBeforeTier = requests.filter((r) => r.action === 'export').length
    await click(findToggleButton('公开清单'))
    check(
      'D8 切换公开清单：档位 aria-pressed 唯一，提示/按钮切换为公开清单（复制/下载可读清单出现），切换本身不请求',
      textOf(tierPressed()).trim() === '公开清单' && hasText('只有插件名和 registry 版本号（非 registry 版本只保留名字，不带路径），不含配置、设备名或 profile 信息；可以导出 JSON 或复制可读 Markdown 清单。') &&
        findButton('复制可读清单') !== undefined && findButton('下载可读清单 (.md)') !== undefined &&
        requests.filter((r) => r.action === 'export').length === exportReqsBeforeTier,
      textOf(tierPressed()).trim(),
    )
    const pubDownloads = downloadCount()
    await click(findButton('导出配置文件'))
    check(
      'D9 public 导出配置文件：直接 export{tier:public} 并下载 .json；结果含公开清单档位与详情',
      requests.filter((r) => r.action === 'export').at(-1)?.body?.tier === 'public' &&
        downloadCount() === pubDownloads + 1 && downloads.at(-1)?.name?.includes('dsh-profile-plugins-') &&
        hasStatusWith('公开清单') && hasText('1 个插件，仅名称与 registry 版本'),
      requests.filter((r) => r.action === 'export').at(-1)?.body?.tier,
    )
    await click(findButton('复制可读清单'))
    check(
      'D10 复制可读清单：调用 export{public}，剪贴板为 Markdown 清单，显示 markdownCopied',
      requests.filter((r) => r.action === 'export').at(-1)?.body?.tier === 'public' &&
        clipboardText.includes('## DSH 插件清单') && clipboardText.includes('dsh-example') &&
        hasStatusWith('可读清单已复制到剪贴板。') && downloadCount() === pubDownloads + 1,
      clipboardText.slice(0, 60),
    )
    await click(findButton('下载可读清单 (.md)'))
    const mdDownload = downloads.at(-1)
    const mdText = mdDownload ? await blobs.get(mdDownload.url)?.text() : ''
    check(
      'D11 下载可读清单 (.md)：文件名 .md、内容为 Markdown，反馈 markdownDownloaded',
      downloadCount() === pubDownloads + 2 && mdDownload?.name?.endsWith('.md') && mdText.includes('## DSH 插件清单') &&
        hasStatusWith('已下载可读清单') && hasText('已下载可读清单 dsh-profile-plugins-'),
      `${mdDownload?.name} ${String(mdText).slice(0, 40)}`,
    )
    // data.warning is shown as warning (role=alert), no download.
    onceResponder('export', { data: { filename: 'warn.json', content: '{}', tier: 'public', files: [], bundles: 0, warning: '这份公开清单里没有插件（测试警告）' } })
    const warnDownloads = downloadCount()
    await click(findButton('导出配置文件'))
    check(
      'D12 导出 data.warning：按警告显示（role=alert）且不下载、不当成功提示',
      hasAlertWith('这份公开清单里没有插件（测试警告）') && downloadCount() === warnDownloads && !hasText('已导出 warn.json'),
      alertNodes().map((n) => textOf(n)).join('|'),
    )
    // Copy failure.
    clipboardFail = true
    await click(findButton('复制配置内容'))
    clipboardFail = false
    check(
      'D13 复制配置失败：导出卡显示 copyFailed（role=alert），剪贴板未变，无下载',
      hasAlertWith('复制失败，请检查剪贴板权限后重试。') && downloadCount() === warnDownloads && !clipboardText.includes('"format": "dsh-profile-sync"'),
      alertNodes().map((n) => textOf(n)).join('|'),
    )
    // Full tier: confirm gate on export file and copy; cancel → no request; confirm → request.
    await click(findToggleButton('完整迁移'))
    const exportReqBeforeFull = requests.filter((r) => r.action === 'export').length
    const fullDownloads = downloadCount()
    check(
      'D14 切换完整迁移：提示变化，仅导出文件/复制配置两个操作（无 Markdown 按钮）',
      textOf(tierPressed()).trim() === '完整迁移' &&
        hasText('三个配置文件都带上（含 provider/模型设置、设备名、profile 名与本机配置）。只用于自己的另一台电脑，不要发给别人。') &&
        findButton('复制可读清单') === undefined && findButton('下载可读清单 (.md)') === undefined,
    )
    await click(findButton('导出配置文件'))
    check(
      'D15 full 点导出配置文件：先显示 confirmExportBody + 确认/取消，不发 export、不下载',
      hasText('完整迁移包含 cordis.patch.yml（可能含启动时执行的 !!js 表达式、手写密钥）以及设备名、profile 信息，只应发给你自己的另一台电脑。继续导出？') &&
        findButton('确认导出完整迁移') !== undefined && findButton('导出配置文件') !== undefined &&
        requests.filter((r) => r.action === 'export').length === exportReqBeforeFull && downloadCount() === fullDownloads,
      `exportReqs=${requests.filter((r) => r.action === 'export').length - exportReqBeforeFull}`,
    )
    await click(findButton('取消'))
    await click(findButton('导出配置文件'))
    await click(findButton('确认导出完整迁移'))
    check(
      'D16 full 确认后导出：export{tier:full}、下载完整 .json（含 cordis.patch.yml 内容）、结果含完整迁移',
      requests.filter((r) => r.action === 'export').at(-1)?.body?.tier === 'full' &&
        downloadCount() === fullDownloads + 1 && downloads.at(-1)?.name?.endsWith('.json') &&
        hasStatusWith('完整迁移') && hasText('已导出 dsh-profile-') &&
        (await blobs.get(downloads.at(-1).url)?.text() ?? '').includes('U2: 7'),
      requests.filter((r) => r.action === 'export').at(-1)?.body?.tier,
    )
    await click(findButton('复制配置内容'))
    check('D17 full 点复制配置内容同样先显示确认，不立即写剪贴板', hasText('完整迁移包含 cordis.patch.yml（可能含启动时执行的 !!js 表达式、手写密钥）') && findButton('确认导出完整迁移') !== undefined && !clipboardText.includes('U2: 7'))
    await click(findButton('确认导出完整迁移'))
    check(
      'D18 full 确认复制：剪贴板为完整导出 JSON（含 patch 内容），显示 exportCopied',
      requests.filter((r) => r.action === 'export').at(-1)?.body?.tier === 'full' &&
        clipboardText.includes('"tier": "full"') && clipboardText.includes('U2: 7') && hasStatusWith('配置内容已复制到剪贴板。'),
      clipboardText.slice(0, 60),
    )

    // ── import: paste preview, risk gate, tab state retention, confirm, result ──
    // Full export from U2 with a different local patch so the import actually changes U1.
    await writeFile(join(U2.profileDir, 'cordis.patch.yml'), 'U2: import-source\n', 'utf8')
    const fullExport = (await call(U2, 'export', { tier: 'full' })).data
    const statusBeforeImport = fetchCounts.status ?? 0
    await click(findButton('粘贴内容导入'))
    check(
      'D19 展开粘贴导入：aria-expanded=true，textarea 关联标签，空/空白预览按钮禁用',
      findButton('粘贴内容导入')?.props['aria-expanded'] === true && fieldById('ps-import-text') !== undefined &&
        labelFor('ps-import-text') === '把朋友发来的配置内容粘贴到这里' && findButton('预览导入内容（尚未写入）')?.props.disabled === true,
      labelProblems().join(','),
    )
    await setInput(fieldById('ps-import-text'), '   ')
    const emptyDraftDisabled = findButton('预览导入内容（尚未写入）')?.props.disabled === true
    await setInput(fieldById('ps-import-text'), '{not json')
    await click(findButton('预览导入内容（尚未写入）'))
    check(
      'D20 粘贴非法内容预览：导入卡内 role=alert 显示后端错误，草稿保留、粘贴区仍展开、无导入预览',
      hasAlertWith('文件不是合法的 JSON') && fieldById('ps-import-text')?.props.value === '{not json' &&
        findButton('粘贴内容导入')?.props['aria-expanded'] === true && byId('ps-import-preview') === undefined,
      alertNodes().map((n) => textOf(n)).join('|'),
    )
    const importReqBefore = requests.filter((r) => r.action === 'import').length
    await setInput(fieldById('ps-import-text'), fullExport.content)
    await click(findButton('预览导入内容（尚未写入）'))
    const previewImportReq = requests.filter((r) => r.action === 'import').at(-1)
    const importPreviewNode = byId('ps-import-preview')
    const riskCheckbox = findInput((n) => n.props.type === 'checkbox')
    const confirmImportBtn = () => findButton('确认导入并写入')
    check(
      'D21 粘贴完整迁移预览（只读）：请求 import 不带 apply，关闭粘贴区并清空草稿；出现标题/完整迁移警示/风险勾选/摘要/取消/确认禁用',
      requests.filter((r) => r.action === 'import').length === importReqBefore + 1 &&
        previewImportReq?.body?.content === fullExport.content && previewImportReq?.body?.fileName === '粘贴内容' && !('apply' in (previewImportReq?.body ?? {})) &&
        fieldById('ps-import-text') === undefined && findButton('粘贴内容导入')?.props['aria-expanded'] === false &&
        importPreviewNode !== undefined && hasText('待导入：粘贴内容') &&
        hasText('这是「完整迁移」档：会用对方的 cordis.patch.yml 替换你的模型/provider、插件设置与界面偏好。') &&
        hasText('我已了解风险：这份快照来自可信来源，且会替换本机的 provider/模型/插件设置') &&
        hasText('影响摘要：写入') && riskCheckbox !== undefined && confirmImportBtn()?.props.disabled === true &&
        findButton('取消') !== undefined,
      `importBodyKeys=${Object.keys(previewImportReq?.body ?? {}).join(',')} disabled=${confirmImportBtn()?.props.disabled}`,
    )
    // E9: change tier to public, switch tabs, return; preview/risk/tier persist without requests.
    await click(findToggleButton('公开清单'))
    const reqBeforePersistTabs = requests.length
    await clickTab('backups')
    const previewHidden = byId('ps-import-preview') === undefined
    await clickTab('inventory')
    await clickTab('vault')
    await clickTab('share')
    check(
      'D22 切 tab 状态保留：导入预览/未勾选风险/公开清单档位仍在，期间 0 请求，其它 tab 不渲染预览',
      previewHidden && byId('ps-import-preview') !== undefined && confirmImportBtn()?.props.disabled === true &&
        findInput((n) => n.props.type === 'checkbox')?.props.checked === false &&
        textOf(tierPressed()).trim() === '公开清单' && requests.length === reqBeforePersistTabs &&
        byId('ps-import-preview') !== null,
      `hidden=${previewHidden} req+${requests.length - reqBeforePersistTabs}`,
    )
    await setCheckbox(findInput((n) => n.props.type === 'checkbox'), true)
    check('D23 勾选风险确认后确认导入按钮启用（勾选本身不发请求）', confirmImportBtn()?.props.disabled === false && requests.length === reqBeforePersistTabs)
    await click(confirmImportBtn())
    const importApplyReq = requests.filter((r) => r.action === 'import').at(-1)
    const importedCard = importCard()
    check(
      'D24 确认导入：请求 apply/force/acknowledgeRisk/expectedLocalDigest/content；清空预览、刷新状态并成功写入，结果显示在导入卡',
      importApplyReq?.body?.apply === true && importApplyReq?.body?.force === true && importApplyReq?.body?.acknowledgeRisk === true &&
        typeof importApplyReq?.body?.expectedLocalDigest === 'string' && typeof importApplyReq?.body?.content === 'string' &&
        byId('ps-import-preview') === undefined && (fetchCounts.status ?? 0) === statusBeforeImport + 1 &&
        hasStatusWith('已导入 粘贴内容；备份在') && within(importedCard, (c) => c.type === 'div' && textOf(c).includes('已导入 粘贴内容；备份在')).length > 0 &&
        (await readFile(join(U1.profileDir, 'cordis.patch.yml'), 'utf8')) === 'U2: import-source\n',
      JSON.stringify({ bodyKeys: Object.keys(importApplyReq?.body ?? {}), ack: importApplyReq?.body?.acknowledgeRisk }),
    )
    check('R-U2-D24 确认导入成功（预览块/确认按钮卸载）后焦点归还「选择文件导入」按钮', focusReturnedTo('button:选择文件导入'), focusDetail())
    await clickTab('sync')
    const importedHiddenOnSync = !hasText('已导入 粘贴内容')
    await clickTab('share')
    check(
      'D25 导入结果仅属于导出与导入 tab（同步 tab 不可见），切回仍显示；公开清单档位保留',
      importedHiddenOnSync && hasStatusWith('已导入 粘贴内容；备份在') && textOf(tierPressed()).trim() === '公开清单',
      `hidden=${importedHiddenOnSync}`,
    )
    check('D26 整个导出/导入流程全程不出现真实同步密钥与测试密钥值', !pageText().includes(syncKey) && !pageText().includes('Z'.repeat(32)))

    // Synthetic failed-plugin import result → prompt help right under result in import card.
    await writeFile(join(U2.profileDir, 'cordis.patch.yml'), 'U2: second-import\n', 'utf8')
    const fullExport2 = (await call(U2, 'export', { tier: 'full' })).data
    await click(findButton('粘贴内容导入'))
    await setInput(fieldById('ps-import-text'), fullExport2.content)
    await click(findButton('预览导入内容（尚未写入）'))
    await setCheckbox(findInput((n) => n.props.type === 'checkbox'), true)
    onceResponder('import', (body) =>
      body?.apply === true
        ? { data: { ok: true, importedFrom: 'second.json', backupPath: '/tmp/backup-second', written: ['cordis.patch.yml'], installed: [], failed: [{ name: 'bad-plugin', spec: '1.0.0' }], manualPrompt: '请手动安装 bad-plugin（测试提示词）', requiredEnv: ['SOME_KEY'], restartRequired: false } }
        : undefined,
    )
    await click(confirmImportBtn())
    const helpCard = sectionByLabelledby('ps-import-title')
    const promptAreaImport = promptTextarea('ps-prompt-import')
    check(
      'D27 导入成功含失败插件/manualPrompt/requiredEnv：结果拼接 installed/failed/requiredEnv 行，安装提示词帮助紧接导入卡内显示',
      hasStatusWith('已导入 second.json；备份在 /tmp/backup-second。') &&
        hasText('安装失败：bad-plugin') && hasText('导入后请在「设置 → 模型」里补上这些凭据（API Key 不随文件走）：SOME_KEY') &&
        promptAreaImport?.props.readOnly === true && promptAreaImport?.props.value === '请手动安装 bad-plugin（测试提示词）' &&
        labelFor('ps-prompt-import') === '安装提示词' &&
        within(helpCard, (c) => c.type === 'h3' && textOf(c).trim() === '插件安装').length === 1 &&
        hasText('bad-plugin@1.0.0') && hasText('需手动安装'),
      `prompt=${promptAreaImport?.props.value}`,
    )
    await click(findButton('复制提示词'))
    check(
      'D28 复制导入失败提示词：剪贴板等于 manualPrompt，显示已复制提示词，帮助块留在导入卡',
      clipboardText === '请手动安装 bad-plugin（测试提示词）' && hasText('已复制提示词') && promptTextarea('ps-prompt-import') !== undefined &&
        within(helpCard, (c) => c.type === 'textarea' && c.props?.id === 'ps-prompt-import').length === 1,
    )
    await clickTab('sync')
    const promptsHiddenOnSync = promptTextarea('ps-prompt-sync') === undefined && !hasText('请手动安装 bad-plugin')
    await clickTab('share')
    check('D29 导入失败提示词仅在导出与导入 tab 显示，不出现在同步 tab', promptsHiddenOnSync && promptTextarea('ps-prompt-import') !== undefined)
    // stale-preview on import confirm → clears preview/riskAck, error shown, no second write.
    await writeFile(join(U2.profileDir, 'cordis.patch.yml'), 'U2: third-import\n', 'utf8')
    const fullExport3 = (await call(U2, 'export', { tier: 'full' })).data
    await click(findButton('粘贴内容导入'))
    await setInput(fieldById('ps-import-text'), fullExport3.content)
    await click(findButton('预览导入内容（尚未写入）'))
    await setCheckbox(findInput((n) => n.props.type === 'checkbox'), true)
    onceResponder('import', (body) => (body?.apply === true ? { error: { code: 'stale-preview', message: '本地配置在预览之后发生了变化，请重新预览再导入。' } } : undefined))
    const importApplyBeforeStale = requests.filter((r) => r.action === 'import' && r.body?.apply === true).length
    await click(confirmImportBtn())
    check(
      'D30 导入确认返回 stale-preview：预览/风险勾选清空，错误就近显示在导入卡，未继续写入',
      hasAlertWith('本地配置在预览之后发生了变化，请重新预览再导入。') && byId('ps-import-preview') === undefined &&
        requests.filter((r) => r.action === 'import' && r.body?.apply === true).length === importApplyBeforeStale + 1 &&
        (await readFile(join(U1.profileDir, 'cordis.patch.yml'), 'utf8')) === 'U2: import-source\n',
      alertNodes().map((n) => textOf(n)).join('|'),
    )
    // File-pick import: team tier (no ack, team hint), then public plugin-list preview (no change, confirm disabled).
    const teamExport = (await call(U2, 'export', { tier: 'team' })).data
    const publicExport = (await call(U2, 'export', { tier: 'public' })).data
    const filePick = fileInputs().find((n) => n.props.accept === '.json,application/json')
    const pickTarget = { files: [{ name: 'team-share.json', text: async () => teamExport.content }], value: 'C:\\fakepath\\team-share.json' }
    const pickResult = filePick?.props.onChange?.({ target: pickTarget })
    if (pickResult && typeof pickResult.then === 'function') await pickResult
    await settle()
    check(
      'D31 选择文件导入（team）：读取文件内容并预览，标题用文件名，显示团队分享提示、无风险勾选/无需完整迁移警示，input.value 被重置',
      byId('ps-import-preview') !== undefined && hasText('待导入：team-share.json') &&
        hasText('这份文件是「团队分享」档：不含 cordis.patch.yml，你本地的该文件会保持不动。') &&
        findInput((n) => n.props.type === 'checkbox') === undefined &&
        !hasText('这是「完整迁移」档') && pickTarget.value === '' &&
        requests.filter((r) => r.action === 'import').at(-1)?.body?.fileName === 'team-share.json',
      `preview=${Boolean(byId('ps-import-preview'))} title=${hasText('待导入：team-share.json')} value=${JSON.stringify(pickTarget.value)}`,
    )
    // team export carries same package/workspace as U1 → no-op preview, confirm disabled, importNoChange.
    check(
      'D32 无变化预览（requiresForce=false）：显示 importNoChange 且确认导入按钮禁用；取消只清预览、不发写请求',
      hasText('本地已经是这份配置，无需导入。') === (findButton('确认导入并写入')?.props.disabled === true) &&
        findButton('确认导入并写入')?.props.disabled === true,
      `noChange=${hasText('本地已经是这份配置，无需导入。')}`,
    )
    const importApplyBeforeCancel = requests.filter((r) => r.action === 'import' && r.body?.apply === true).length
    await click(findButton('取消'))
    check(
      'D33 取消导入预览：预览清除、无 apply 请求、导出档位保留为公开清单',
      byId('ps-import-preview') === undefined && requests.filter((r) => r.action === 'import' && r.body?.apply === true).length === importApplyBeforeCancel &&
        textOf(tierPressed()).trim() === '公开清单',
    )
    check('R-U2-D33（防回退）取消导入预览后焦点回到「选择文件导入」按钮', focusReturnedTo('button:选择文件导入'), focusDetail())
    // Paste public list -> plugin-list preview, no missing => no-change, button "安装缺少的插件" disabled.
    await click(findButton('粘贴内容导入'))
    await setInput(fieldById('ps-import-text'), publicExport.content)
    await click(findButton('预览导入内容（尚未写入）'))
    check(
      'D34 公开插件清单预览：plugin-list 标题/提示/影响摘要，本机已装齐时显示 importNoChangePlugins、按钮「安装缺少的插件」禁用，无风险勾选',
      hasText('公开插件清单（1 个插件）') && hasText('导入公开清单不会用快照覆盖你的配置，只为清单里缺少的插件执行安装') &&
        hasText('影响摘要：需处理 0 个插件（非 registry 版本不会自动安装）') &&
        hasText('清单里的插件本机都已安装，无需导入。') &&
        findButton('安装缺少的插件')?.props.disabled === true && findInput((n) => n.props.type === 'checkbox') === undefined &&
        byId('ps-import-preview') !== undefined,
      `hasPreview=${Boolean(byId('ps-import-preview'))} btnDisabled=${findButton('安装缺少的插件')?.props.disabled}`,
    )
    await click(findButton('取消'))
  }

  // ═══ E/F. inventory + vault on V (file mode, manual deps, API key refs) ═══
  console.log('\n[E/F] 数据清单与加密保险箱')
  {
    const V = await mk('V', 'llm-pi-ai:\n  config:\n    providers:\n      a:\n        apiKeyEnv: UI_TEST_KEY\n      b:\n        apiKeyEnv: MISSING_KEY\n')
    V.credentialRefs.set('UI_TEST_KEY', 'ui-secret-value')
    const vPkg = {
      name: 'dsh-profile-v',
      private: true,
      version: '1.0.0',
      dependencies: { 'dsh-example': '1.0.0', 'local-tool': 'file:../local-tool', 'git-tool': 'github:foo/bar' },
      dsh: { profile: { bundles: ['dsh-example'] } },
    }
    await writeFile(join(V.profileDir, 'package.json'), `${JSON.stringify(vPkg, null, 2)}\n`, 'utf8')
    const client = createClient()
    mountSlot(client, 'main', V, {})
    await settle()
    await clickTab('inventory')
    const invSection = sectionWithHeading('随身切换数据清单')
    const invText = textOf(invSection ?? { children: [] })
    check(
      'F1 数据清单：只读区含三档摘要卡、换机可移植性（3 依赖/1 自动/2 手动）与手动原因、凭据引用名',
      invSection !== undefined && hasText('随身切换数据清单') &&
        hasText('按这台电脑的当前 profile 实时统计；只用于说明，不改变同步范围。') &&
        invText.includes('完整配置迁移（full）：3 个文件') && invText.includes('dsh-example') === false &&
        invText.includes('完整配置迁移（full）：3 个文件（') && invText.includes('· 插件') && invText.includes('· API Key 引用 2 项') && invText.includes('!!js 0 处') &&
        invText.includes('团队分享（team）：') && invText.includes('不含 cordis.patch.yml、provider 与插件设置 · 已剥离设备名/ID') &&
        invText.includes('公开清单（public）：1 个插件') && invText.includes('不含内置 bundle') &&
        invText.includes('换机可移植性：依赖 3 个，registry 版本可自动安装 1 个；不会自动安装 2 个') &&
        invText.includes('local-tool（本地 link/file 路径）') && invText.includes('git-tool（git / URL 版本）') &&
        invText.includes('配置中 apiKeyEnv 引用的凭据名：UI_TEST_KEY, MISSING_KEY'),
      invText.slice(0, 320),
    )
    check(
      'F2 数据清单不随快照走的数据：凭据行指向「保险箱」标签页而非「下方」，无明文密钥、无可写控件',
      invText.includes('API Key 可到「保险箱」标签页用口令加密后带到新电脑') && !invText.includes('下方') &&
        !pageText().includes('ui-secret-value') && !pageText().includes('ui-passphrase-123') &&
        within(invSection, (c) => ['button', 'input', 'textarea', 'select'].includes(c.type)).length === 0,
      within(invSection, (c) => ['button', 'input', 'textarea', 'select'].includes(c.type)).map((c) => c.type).join(','),
    )
    check('F3 清单 tab 无旧定位语且任何真实密钥值不出现', !legacyWording() && !pageText().includes('ui-secret-value'))

    // Switch to vault tab: two separate cards & passphrase fields.
    const reqBeforeVault = requests.length
    await clickTab('vault')
    const exportVaultCard = sectionByLabelledby('ps-vault-export-title')
    const importVaultCard = sectionByLabelledby('ps-vault-import-title')
    const exportPass = () => inputById('ps-vault-export-pass')
    const importPass = () => inputById('ps-vault-import-pass')
    const previewBtn = () => findButton('解密并预览要导入的 API Key')
    check(
      'F4 保险箱 tab：导出/导入两张卡分离，导出口令/导入口令各自有标签且均 password，初始预览按钮禁用',
      exportVaultCard !== undefined && importVaultCard !== undefined && hasText('导出加密凭据') && hasText('导入加密凭据') &&
        labelFor('ps-vault-export-pass') === '设置加密口令' && labelFor('ps-vault-import-pass') === '输入解密口令' &&
        exportPass()?.props.type === 'password' && importPass()?.props.type === 'password' &&
        exportPass()?.props.autoComplete === 'off' && importPass()?.props.autoComplete === 'off' &&
        exportPass()?.props.id !== importPass()?.props.id && previewBtn()?.props.disabled === true &&
        requests.length === reqBeforeVault && legacyWording() === false && labelProblems().length === 0,
      labelProblems().join(','),
    )
    const vaultExportReqsBefore = requests.filter((r) => r.action === 'vault-export').length
    await setInput(exportPass(), 'short')
    await click(findButton('导出加密凭据文件'))
    check(
      'F5 保险箱导出弱口令：本地校验报错（口令至少 8 个字符），不调用 vault-export',
      hasAlertWith('口令至少 8 个字符。') && requests.filter((r) => r.action === 'vault-export').length === vaultExportReqsBefore && downloads.length === 0,
      alertNodes().map((n) => textOf(n)).join('|'),
    )
    const statusBeforeVaultExport = fetchCounts.status ?? 0
    await setInput(exportPass(), 'ui-passphrase-123')
    await click(findButton('导出加密凭据文件'))
    const vaultExportReq = requests.filter((r) => r.action === 'vault-export').at(-1)
    const vaultDownload = downloads.at(-1)
    const encryptedContent = vaultDownload ? await blobs.get(vaultDownload.url)?.text() : ''
    check(
      'F6 保险箱导出：vault-export{passphrase}、下载加密文件、成功提示计数/文件名与 skipped 警告、导出口令清空、不刷新 status',
      vaultExportReq?.body?.passphrase === 'ui-passphrase-123' && downloads.length === 1 &&
        vaultDownload?.name?.startsWith('dsh-profile-sync-keys-') && vaultDownload?.name?.endsWith('.json') &&
        hasStatusWith('已导出 1 项 API Key 到加密文件 dsh-profile-sync-keys-') &&
        hasStatusWith('以下引用没有保存在本机凭据库（来自环境变量或未设置），未包含：MISSING_KEY') &&
        exportPass()?.props.value === '' && (fetchCounts.status ?? 0) === statusBeforeVaultExport &&
        typeof encryptedContent === 'string' && encryptedContent.length > 50 && !encryptedContent.includes('ui-secret-value'),
      `${vaultDownload?.name} req=${JSON.stringify(vaultExportReq?.body)} pass=${exportPass()?.props.value}`,
    )
    // Vault import: file selection, wrong pass, preview, conflicts, tab retention, cancel.
    await setInput(importPass(), 'x')
    check('F7 保险箱导入未选文件时预览按钮仍禁用', previewBtn()?.props.disabled === true)
    const vaultFileInput = fileInputs().find((n) => n.props.accept === '.json,application/json')
    const vaultPickTarget = { files: [{ name: 'vault.json', text: async () => encryptedContent }], value: 'C:\\fakepath\\vault.json' }
    const vaultPickResult = vaultFileInput?.props.onChange?.({ target: vaultPickTarget })
    if (vaultPickResult && typeof vaultPickResult.then === 'function') await vaultPickResult
    await settle()
    check(
      'F8 选择加密凭据文件：显示已选择文件名、预览按钮启用、无旧预览/无明文；未发 vault-import',
      hasText('已选择：vault.json') && previewBtn()?.props.disabled === false &&
        requests.filter((r) => r.action === 'vault-import').length === 0 && !pageText().includes('ui-secret-value') && vaultPickTarget.value === '',
      `disabled=${previewBtn()?.props.disabled}`,
    )
    await setInput(importPass(), 'wrong-passphrase-9')
    await click(previewBtn())
    const vaultPreviewReqWrong = requests.filter((r) => r.action === 'vault-import').at(-1)
    check(
      'F9 保险箱导入错误口令：调用 vault-import 不带 apply，导入卡内报错，所选文件/口令保留、无预览块',
      vaultPreviewReqWrong?.body?.content === encryptedContent && vaultPreviewReqWrong?.body?.passphrase === 'wrong-passphrase-9' &&
        !('apply' in (vaultPreviewReqWrong?.body ?? {})) && !('overwrite' in (vaultPreviewReqWrong?.body ?? {})) &&
        hasAlertWith('凭据文件无效、已损坏，或口令不正确') && hasText('已选择：vault.json') &&
        importPass()?.props.value === 'wrong-passphrase-9' && !hasText('解密成功') && !pageText().includes('ui-secret-value'),
      alertNodes().map((n) => textOf(n)).join('|'),
    )
    // Correct pass preview (conflict exists).
    await setInput(importPass(), 'ui-passphrase-123')
    await setInput(exportPass(), 'export-pass-456') // must survive import
    await click(previewBtn())
    const vaultPreviewReq = requests.filter((r) => r.action === 'vault-import').at(-1)
    check(
      'F10 保险箱解密预览：成功块显示数量/不显示值、同名项标记「本机已存在 → 将覆盖」与冲突列表、确认/取消出现',
      vaultPreviewReq?.body?.passphrase === 'ui-passphrase-123' && !('apply' in (vaultPreviewReq?.body ?? {})) &&
        hasText('解密成功，共 1 项 API Key；值不会显示。') &&
        hasText('UI_TEST_KEY · 本机已存在 → 将覆盖') && hasText('同名且将被覆盖：UI_TEST_KEY') &&
        findButton('确认导入 API Key') !== undefined && findButton('取消') !== undefined &&
        !pageText().includes('ui-secret-value'),
      `body=${JSON.stringify({ keys: Object.keys(vaultPreviewReq?.body ?? {}), pass: vaultPreviewReq?.body?.passphrase })}`,
    )
    // State retention across tabs for vault: preview/file/passes.
    const reqBeforeVaultTabs = requests.length
    await clickTab('share')
    const vaultHiddenOnShare = !hasText('解密成功') && !hasText('已选择：vault.json')
    await clickTab('backups')
    await clickTab('vault')
    check(
      'F11 保险箱状态跨 tab 保留：预览/已选文件/两个独立口令都在，切换期间 0 请求，其它 tab 不渲染',
      vaultHiddenOnShare && hasText('解密成功') && hasText('已选择：vault.json') &&
        importPass()?.props.value === 'ui-passphrase-123' && exportPass()?.props.value === 'export-pass-456' &&
        requests.length === reqBeforeVaultTabs,
      `hidden=${vaultHiddenOnShare} req+${requests.length - reqBeforeVaultTabs}`,
    )
    await click(findButton('取消'))
    check(
      'F12 取消保险箱预览：预览清除、无写请求、文件和两个口令仍保留',
      !hasText('解密成功') && !hasText('同名且将被覆盖') && hasText('已选择：vault.json') &&
        importPass()?.props.value === 'ui-passphrase-123' && exportPass()?.props.value === 'export-pass-456' &&
        requests.filter((r) => r.action === 'vault-import' && r.body?.apply === true).length === 0,
    )
    check('R-U2-F12（防回退）取消保险箱预览后焦点回到「解密并预览要导入的 API Key」按钮', focusReturnedTo('button:解密并预览要导入的 API Key'), focusDetail())
    // Simulate no existing key -> preview shows vaultNew; then apply with overwrite:false.
    V.credentialRefs.delete('UI_TEST_KEY')
    await click(previewBtn())
    check(
      'F13 本机没有同名 Key 时预览：显示「UI_TEST_KEY · 新导入」，无冲突行',
      hasText('解密成功，共 1 项 API Key') && hasText('UI_TEST_KEY · 新导入') &&
        !hasText('同名且将被覆盖') && findButton('确认导入 API Key') !== undefined,
      pageText().includes('UI_TEST_KEY · 新导入') ? 'new-tag' : 'missing new tag',
    )
    const statusBeforeVaultApply = fetchCounts.status ?? 0
    await click(findButton('确认导入 API Key'))
    const vaultApplyReq = requests.filter((r) => r.action === 'vault-import').at(-1)
    check(
      'F14 确认导入新 Key：vault-import{apply:true,overwrite:false}，显示新增 1 覆盖 0，清预览/文件/导入口令，导出口令保留，刷新 status，凭据写入且全页无明文',
      vaultApplyReq?.body?.apply === true && vaultApplyReq?.body?.overwrite === false &&
        vaultApplyReq?.body?.passphrase === 'ui-passphrase-123' &&
        hasStatusWith('已导入 API Key：新增 1 项，覆盖 0 项。') &&
        !hasText('解密成功') && !hasText('已选择：vault.json') && importPass()?.props.value === '' &&
        exportPass()?.props.value === 'export-pass-456' &&
        (fetchCounts.status ?? 0) === statusBeforeVaultApply + 1 &&
        V.credentialRefs.get('UI_TEST_KEY') === 'ui-secret-value' && !pageText().includes('ui-secret-value'),
      `req=${JSON.stringify({ apply: vaultApplyReq?.body?.apply, overwrite: vaultApplyReq?.body?.overwrite, pass: vaultApplyReq?.body?.passphrase })} imported=${V.credentialRefs.get('UI_TEST_KEY') ? 'yes' : 'no'}`,
    )
    check('R-U2-F14 确认导入 API Key 成功（预览块卸载）后焦点落到「导入加密凭据」卡标题', focusReturnedTo('#ps-vault-import-title'), focusDetail())
    // Second import cycle: existing key → overwrite:true path.
    const vaultPick2 = { files: [{ name: 'vault-again.json', text: async () => encryptedContent }], value: 'C:\\fakepath\\vault-again.json' }
    const vaultPickInput2 = fileInputs().find((n) => n.props.accept === '.json,application/json')
    const pick2 = vaultPickInput2?.props.onChange?.({ target: vaultPick2 })
    if (pick2 && typeof pick2.then === 'function') await pick2
    await settle()
    await setInput(importPass(), 'ui-passphrase-123')
    await click(previewBtn())
    const overwritePreview = hasText('UI_TEST_KEY · 本机已存在 → 将覆盖') && hasText('同名且将被覆盖：UI_TEST_KEY')
    await click(findButton('确认导入 API Key'))
    const overwriteReq = requests.filter((r) => r.action === 'vault-import').at(-1)
    check(
      'F15 覆盖导入：冲突预览后确认发送 overwrite:true，显示新增 0 覆盖 1，成功后清预览/文件/导入口令',
      overwritePreview && overwriteReq?.body?.apply === true && overwriteReq?.body?.overwrite === true &&
        hasStatusWith('已导入 API Key：新增 0 项，覆盖 1 项。') && !hasText('已选择：vault-again.json') &&
        importPass()?.props.value === '' && exportPass()?.props.value === 'export-pass-456' &&
        V.credentialRefs.get('UI_TEST_KEY') === 'ui-secret-value',
      JSON.stringify({ overwrite: overwriteReq?.body?.overwrite, preview: overwritePreview }),
    )
    const stored = [...store.entries()].map(([k, v]) => `${k}=${String(v)}`).join('|')
    check(
      'F16 口令/密钥仅内存：localStorage 不含两个口令、实际 API Key 值或同步密钥；页面文本也无明文',
      !stored.includes('ui-passphrase-123') && !stored.includes('export-pass-456') && !stored.includes('ui-secret-value') &&
        !pageText().includes('ui-passphrase-123') && !pageText().includes('export-pass-456') &&
        !pageText().includes('ui-secret-value') && !pageText().includes(syncKey) && legacyWording() === false,
      stored,
    )
  }

  // ═══ G. English rendering and runtime locale switch ═══════════════════════
  console.log('\n[G] 英文渲染与语言切换')
  {
    const FILE = await mk('FILE_EN', 'FILE: 1\n')
    const enClient = createClient({ locale: 'en' })
    mountSlot(enClient, 'main', FILE, {})
    await settle()
    const enText = pageText()
    const enChinese = /[\u4e00-\u9fff]/.test(enText)
    check(
      'G1 英文主页面（文件方式默认 share）：标题/tab/按钮/提示/模式徽标均为英文且无中文残留',
      textOf(nodes().find((n) => n.type === 'h1')) === 'Profile sync' &&
        nodes().find((n) => n.props?.role === 'tab' && n.props.id === 'ps-tab-sync') && textOf(tabButton('sync')).trim() === 'Sync' &&
        textOf(tabButton('share')).trim() === 'Export & import' && textOf(tabButton('backups')).trim() === 'Backups & rollback' &&
        textOf(tabButton('inventory')).trim() === 'Data inventory' && textOf(tabButton('vault')).trim() === 'Vault' &&
        hasText('File mode') && hasText('Export config') && hasText('Import config') &&
        findButton('Export config file') !== undefined && findButton('Copy config text') !== undefined &&
        findButton('Import from file') !== undefined && findButton('Import by pasting') !== undefined &&
        activeTabId() === 'share' && !enChinese,
      `zh=${enChinese} h1=${textOf(nodes().find((n) => n.type === 'h1'))}`,
    )
    await switchLocale(enClient, 'zh')
    check(
      'G2 运行时切回 zh：同一挂载页面文案即时变中文（tab/按钮/标题），证明 label 非注册时固化',
      textOf(tabButton('sync')).trim() === '同步' && textOf(tabButton('share')).trim() === '导出与导入' &&
        findButton('导出配置文件') !== undefined && findButton('选择文件导入') !== undefined &&
        hasText('文件方式') && !hasText('Export config file'),
      `${textOf(tabButton('sync')).trim()}/${textOf(tabButton('share')).trim()}`,
    )
    const enSettings = createClient({ locale: 'en' })
    mountSlot(enSettings, 'plugins.bundle.config', U1, { view: 'full' })
    await settle()
    check(
      'G3 英文设置页：标题/字段标签/保存/测试/配对/模式/部署帮助为英文且无中文残留',
      hasText('Sync settings') && hasText('Sync service') && labelFor('ps-server-url') === 'Service URL' &&
        labelFor('ps-sync-key') === 'Sync key' && labelFor('ps-device-name') === "This machine's name" &&
        findButton('Save') !== undefined && findButton('Test connection') !== undefined && findButton('Regenerate') !== undefined &&
        findButton('Paste pairing info') !== undefined && hasText('Sync mode (pick one)') && hasText('Deployment help') &&
        findButton('Open Profile sync page') === undefined &&
        hasText('For day-to-day sync, backups, export/import and more, open Profile sync from the sidebar.') &&
        !/[\u4e00-\u9fff]/.test(pageText()) && labelProblems().length === 0,
      `zh=${/[\u4e00-\u9fff]/.test(pageText())} labels=${labelProblems().join(',')}`,
    )
    const enClientLayout = createClient({ locale: 'en', layout: { selectPanel() {} } })
    mountSlot(enClientLayout, 'plugins.bundle.config', U1, { view: 'full' })
    await settle()
    check(
      'G4 英文 + layout：显示「Open Profile sync page」引导按钮',
      findButton('Open Profile sync page') !== undefined && hasText('Sync settings') && !/[\u4e00-\u9fff]/.test(pageText()),
      '',
    )
    // U5 regression: an English missing local-directory plugin must use the
    // localized half-width template, not the Chinese full-width parentheses.
    const ENM = await mk('ENM', 'ENM: base\n')
    await call(ENM, 'settings', { serverUrl, syncKey })
    const pvEn = await call(ENM, 'pull', {})
    await call(ENM, 'pull', {
      apply: true,
      force: true,
      expectedLocalDigest: pvEn.data.local.digest,
      expectedRemoteRevision: pvEn.data.remote.revision,
    })
    const enMissingClient = createClient({ locale: 'en' })
    mountSlot(enMissingClient, 'main', ENM, {})
    await settle()
    onceResponder('pull', {
      data: {
        source: 'remote',
        remote: { revision: 1, digest: 'remote-digest', updatedAt: new Date().toISOString(), device: { name: 'Peer' }, profile: 'desktop', files: {}, bundles: [] },
        local: { digest: 'local-digest', files: {} },
        diff: { changed: [], added: [], removed: [] },
        files: [],
        diffs: {},
        missing: [{ name: 'local-plugin', spec: 'file:../local', localInstall: true, installable: false, reason: 'local directory plugin' }],
        manualPrompt: 'Install local-plugin manually.',
        requiredEnv: [],
        ignored: [],
        state: 'in-sync',
        requiresForce: false,
      },
    })
    await click(findButton('Preview remote'))
    const enMissingCard = sectionWithHeading('Plugin installation')
    const enMissingText = enMissingCard ? textOf(enMissingCard) : ''
    const remainingZh = allTexts().filter((text) => /[\u4e00-\u9fff]/.test(text))
    check(
      'R-U5 英文界面本地目录缺失插件使用半角括号/冒号与英文标签，无全角括号或中文残留',
      enMissingCard !== undefined &&
        enMissingText.includes('local-plugin (local directory: file:../local)') &&
        enMissingText.includes('Manual install') && enMissingText.includes('Install prompt') &&
        !/[（）]/.test(enMissingText) && !/[\u4e00-\u9fff]/.test(enMissingText) &&
        remainingZh.every((text) => text.includes('QA 设备')),
      `text=${enMissingText.slice(0, 240)} fullwidth=${/[（）]/.test(enMissingText)} zh=${JSON.stringify(remainingZh)}`,
    )
  }

  // ═══ G. layout/style rendered checks on main page ═════════════════════════
  console.log('\n[G] 渲染布局与可访问性汇总')
  {
    const FILE = await mk('LAYOUT', 'LAYOUT: 1\n')
    const client = createClient()
    mountSlot(client, 'main', FILE, {})
    await settle()
    const pageRoot = currentTree
    const inner = nodes().find((n) => n.props?.className === 'ps-inner')
    const pageStyle = pageRoot?.props?.style ?? {}
    const innerStyle = inner?.props?.style ?? {}
    check(
      'G5 主页面根布局：全宽全高唯一滚动、boxSizing=border-box、minWidth=0、顶部 frame clearance；内层 maxWidth 1120 + 居中',
      pageRoot?.props?.className?.includes('ps-root') && pageStyle.boxSizing === 'border-box' && pageStyle.width === '100%' &&
        pageStyle.height === '100%' && pageStyle.overflowY === 'auto' && pageStyle.minWidth === 0 && pageStyle.display === 'flex' &&
        String(pageStyle.padding ?? '').includes('--dsh-frame-top-clearance') &&
        innerStyle.width === '100%' && innerStyle.maxWidth === '1120px' && innerStyle.margin === '0 auto',
      `root=${JSON.stringify({ boxSizing: pageStyle.boxSizing, width: pageStyle.width, height: pageStyle.height, overflowY: pageStyle.overflowY, padding: pageStyle.padding })} inner=${JSON.stringify({ maxWidth: innerStyle.maxWidth, margin: innerStyle.margin })}`,
    )
    const settingsClient = createClient()
    mountSlot(settingsClient, 'plugins.bundle.config', U1, { view: 'full' })
    await settle()
    const settingsRoot = currentTree
    const sStyle = settingsRoot?.props?.style ?? {}
    check(
      'G6 设置页根不是全屏滚动页（不设 height:100%/overflowY:auto），宽度随宿主详情列，单列布局',
      settingsRoot?.props?.className?.includes('ps-settings-root') && sStyle.height === undefined && sStyle.overflowY === undefined &&
        sStyle.width === '100%' && sStyle.display === 'flex' && sStyle.flexDirection === 'column' &&
        hasText('同步设置') && hasText('同步方式（三选一）'),
      JSON.stringify({ height: sStyle.height, overflowY: sStyle.overflowY, maxWidth: sStyle.maxWidth }),
    )
    // Main page runtime: all buttons native type=button, all inputs labelled, aria-live/alert roles.
    mountSlot(client, 'main', FILE, {})
    await settle()
    for (const id of ['sync', 'share', 'backups', 'inventory', 'vault']) {
      await clickTab(id)
    }
    check(
      'G7 可访问性汇总：主页面各 tab 全部 button[type=button]，所有输入/文本域有关联 label 或 aria-label，无旧定位语',
      allButtonsTyped() && labelProblems().length === 0 && !legacyWording(),
      labelProblems().join(','),
    )
    // Refresh icon/busy live regions exist when busy? We already checked busy/status in D; verify error role=alert exists in synthetic checks.
    check(
      'G8 CSS 注入仅 style 标签 + class 前缀 ps-，未直接操作宿主 DOM；所有 tab 下结构合法',
      nodes().filter((n) => n.type === 'style').length === 1 &&
        String(nodes().find((n) => n.type === 'style')?.props?.dangerouslySetInnerHTML?.__html ?? '').includes('.ps-ui') &&
        tabsWiringProblems().length === 0,
      tabsWiringProblems().join(','),
    )
  }

  // ═══ H. 0.10 dashboard, three-mode entry and in-sidebar connection setup ════
  console.log('\n[H] 控制台概览、三选一入口与侧边栏内连接设置')
  {
    const clientH = createClient()
    const H = await mk('H', 'H: 1\n')
    await call(H, 'settings', { serverUrl, syncKey, mode: 'lan' })
    mountSlot(clientH, 'main', H, {})
    await settle()
    const dash = nodes().find((n) => n.props?.className === 'ps-dashboard')
    check(
      'H1 主页面常驻控制台概览：标题、3 个方式卡、5 个统计卡、5 个功能入口',
      dash !== undefined && textOf(dash).includes('配置同步控制台') &&
        nodes().filter((n) => n.props?.className === 'ps-stat').length === 5 &&
        nodes().filter((n) => typeof n.props?.className === 'string' && n.props.className.split(' ').includes('ps-mode-option')).length === 3 &&
        nodes().filter((n) => typeof n.props?.id === 'string' && n.props.id.startsWith('ps-feature-')).length === 5,
      `dash=${dash !== undefined} stats=${nodes().filter((n) => n.props?.className === 'ps-stat').length} modes=${nodes().filter((n) => typeof n.props?.className === 'string' && n.props.className.split(' ').includes('ps-mode-option')).length} features=${nodes().filter((n) => typeof n.props?.id === 'string' && n.props.id.startsWith('ps-feature-')).length} title=${dash === undefined ? '' : textOf(dash).includes('配置同步控制台')}`,
    )
    check(
      'H2 三选一入口无需去插件页：方式卡都可见，当前方式有标识',
      ['file', 'lan', 'managed'].every((id) => byId(`ps-overview-mode-${id}`) !== undefined) &&
        byId('ps-overview-mode-lan')?.props['aria-current'] === 'true' &&
        textOf(dash).includes('当前使用'),
      JSON.stringify({ current: byId('ps-overview-mode-lan')?.props['aria-current'] }),
    )
    check(
      'H3 概览统计包含插件/API Key/备份/配置快照/快照外数据',
      ['插件', 'API Key 引用', '本地备份', '配置快照', '快照外数据'].every((label) => textOf(dash).includes(label)),
    )
    await click(findButton('使用方式与连接'))
    check(
      'H4 侧边栏内直接打开使用方式与连接设置（无需去插件页）：表单可见',
      nodes().some((n) => n.props?.className === 'ps-setup-panel') &&
        byId('ps-server-url') !== undefined && findButton('保存设置') !== undefined && findButton('关闭') !== undefined,
      `panel=${nodes().some((n) => n.props?.className === 'ps-setup-panel')} url=${byId('ps-server-url') !== undefined}`,
    )
    check(
      'H5 内嵌设置含三选一与连接字段，当前服务器方式选中',
      nodes().filter((n) => n.type === 'button' && n.props['aria-pressed'] === true).some((b) => textOf(b).trim().startsWith('② 自建服务')) &&
        byId('ps-server-url')?.props.value === serverUrl,
      `pressed=${nodes().filter((n) => n.type === 'button' && n.props['aria-pressed'] === true).map((b) => textOf(b).trim().slice(0, 12)).join('|')}`,
    )
    await click(findButton('关闭'))
    check(
      'H6 关闭内嵌设置后回到使用页，面板消失且刷新仍可用',
      !nodes().some((n) => n.props?.className === 'ps-setup-panel') && findButton('刷新') !== undefined,
    )
    await click(byId('ps-feature-share'))
    check('H7 概览功能卡可直接进入导出与导入 tab', activeTabId() === 'share')
    await click(byId('ps-feature-vault'))
    check('H8 概览功能卡可直接进入保险箱 tab', activeTabId() === 'vault')
    await clickTab('sync')
    const HF = await mk('HF', 'HF: 1\n')
    const clientHF = createClient()
    mountSlot(clientHF, 'main', HF, {})
    await settle()
    const beforeMode = (await call(HF, 'status')).data.mode
    await click(byId('ps-overview-mode-lan'))
    const afterMode = (await call(HF, 'status')).data.mode
    check(
      'H9 从概览点击自建服务即切换 mode 并打开内嵌连接设置（不再需要插件页）',
      beforeMode === 'file' && afterMode === 'lan' &&
        nodes().some((n) => n.props?.className === 'ps-setup-panel') && byId('ps-server-url') !== undefined,
      `before=${beforeMode} after=${afterMode} panel=${nodes().some((n) => n.props?.className === 'ps-setup-panel')} url=${byId('ps-server-url') !== undefined}`,
    )
    await click(findButton('关闭'))
    check(
      'H10 关闭设置后服务器方式落回同步 tab，主页面重新读取到 lan',
      activeTabId() === 'sync' && byId('ps-overview-mode-lan')?.props['aria-current'] === 'true' && byId('ps-overview-mode-lan')?.props.disabled === false,
      `tab=${activeTabId()} current=${byId('ps-overview-mode-lan')?.props['aria-current']}`,
    )
  }

  // ═══ R. S6 回归：U1 设置页 mode 真源 / U3 首次加载失败态 ═════════════════
  console.log('\n[R] S6 回归：U1 设置页 mode 状态真源、U3 首次加载失败态')
  {
    const MODE_KEY = 'dsh-profile-sync:mode'
    const pressedModeButtons = () => nodes().filter((n) => n.type === 'button' && n.props['aria-pressed'] === true)
    const selectedModeText = () => textOf(pressedModeButtons()[0] ?? { children: [] }).trim()

    // U1.1: failed mode switch must not pretend the mode changed or hide connection.
    const A = await mk('U1A', 'U1A: 1\n')
    await call(A, 'settings', { serverUrl, syncKey, mode: 'lan' })
    const clientA = createClient()
    mountSlot(clientA, 'plugins.bundle.config', A, { view: 'full' })
    await settle()
    check(
      'R-U1-1 设置页初始以服务器 mode=lan 为准：自建服务选中、连接区可见、无本地 mode 偏好',
      pressedModeButtons().length === 1 && selectedModeText().startsWith('② 自建服务') &&
        urlInput()?.props.value === serverUrl && fieldById('ps-sync-key')?.props.value === '' &&
        findButton('保存设置') !== undefined && findButton('测试连接') !== undefined &&
        !store.has(MODE_KEY),
      `pressed=${selectedModeText()} store=${[...store.keys()].join(',')}`,
    )
    onceResponder('settings', { error: { code: 'mode-fail', message: '模拟模式切换失败（测试）' } })
    await click(findButtonPrefix('① 文件方式'))
    const modeSectionA = sectionByLabelledby('ps-settings-mode-title')
    const modeErrorNearby = within(modeSectionA ?? { children: [] }, (n) => n.props?.role === 'alert' && textOf(n).includes('模拟模式切换失败（测试）')).length > 0
    const statusAfterFailA = (await call(A, 'status')).data
    check(
      'R-U1-2 方式切换失败：仍显示服务器真实模式自建服务、连接区保留、错误就近显示、不写 localStorage',
      pressedModeButtons().length === 1 && selectedModeText().startsWith('② 自建服务') &&
        urlInput()?.props.value === serverUrl && fieldById('ps-sync-key') !== undefined &&
        fieldById('ps-sync-key')?.props.value === '' &&
        findButton('保存设置')?.props.disabled === false && findButton('测试连接')?.props.disabled === false &&
        modeErrorNearby && hasAlertWith('模拟模式切换失败（测试）') &&
        statusAfterFailA.mode === 'lan' && !store.has(MODE_KEY),
      `pressed=${selectedModeText()} url=${urlInput()?.props.value} err=${modeErrorNearby} store=${[...store.entries()].map(([k, v]) => `${k}=${v}`).join(',')} backend=${statusAfterFailA.mode}`,
    )
    // U1.2: reopen after failure: still follows the server, no stale preference.
    const storageAfterFail = Object.fromEntries(store.entries())
    const clientA2 = createClient()
    mountSlot(clientA2, 'plugins.bundle.config', A, { view: 'full' }, { localStorage: storageAfterFail })
    await settle()
    check(
      'R-U1-3 失败后重新打开设置页：仍按服务器显示自建服务并保留连接区，无陈旧偏好',
      pressedModeButtons().length === 1 && selectedModeText().startsWith('② 自建服务') &&
        urlInput()?.props.value === serverUrl && findButton('保存设置') !== undefined &&
        !store.has(MODE_KEY) && (await call(A, 'status')).data.mode === 'lan',
      `pressed=${selectedModeText()} storage=${JSON.stringify(Object.fromEntries(store.entries()))}`,
    )

    // U1.3: stale localStorage preference=file must not outvote server lan.
    const B = await mk('U1B', 'U1B: 1\n')
    await call(B, 'settings', { serverUrl, syncKey, mode: 'lan' })
    const clientB = createClient()
    mountSlot(clientB, 'plugins.bundle.config', B, { view: 'full' }, { localStorage: { [MODE_KEY]: 'file' } })
    await settle()
    check(
      'R-U1-4 陈旧 localStorage=file 与服务器 lan 冲突：选中自建服务、连接区可见，并清除陈旧偏好',
      pressedModeButtons().length === 1 && selectedModeText().startsWith('② 自建服务') &&
        fieldById('ps-server-url')?.props.value === serverUrl && fieldById('ps-sync-key') !== undefined &&
        findButton('保存设置') !== undefined && findButton('测试连接') !== undefined &&
        !store.has(MODE_KEY) && (await call(B, 'status')).data.mode === 'lan',
      `pressed=${selectedModeText()} url=${fieldById('ps-server-url')?.props.value} store=${[...store.entries()].map(([k, v]) => `${k}=${v}`).join(',')}`,
    )

    // U1.4: success writes preference only after settings accepted AND status reloaded.
    const C = await mk('U1C', 'U1C: 1\n')
    await call(C, 'settings', { serverUrl, syncKey, mode: 'lan' })
    const clientC = createClient()
    mountSlot(clientC, 'plugins.bundle.config', C, { view: 'full' })
    await settle()
    const modeStatusGate = installGate('status')
    await click(findButtonPrefix('① 文件方式'))
    const midPressed = selectedModeText()
    const midState = {
      gateHits: modeStatusGate.hits,
      pressed: midPressed,
      connectionVisible: urlInput()?.props.value === serverUrl,
      buttonsDisabled: findButton('保存设置')?.props.disabled === true && findButton('测试连接')?.props.disabled === true,
      storeHasMode: store.has(MODE_KEY),
      busyVisible: hasStatusWith('处理中…'),
      backendMode: (await call(C, 'status')).data.mode,
    }
    check(
      'R-U1-5 成功切换等待 status 期间：仍显示自建服务/连接区且忙碌，不提前写本地偏好',
      midState.gateHits === 1 && midPressed.startsWith('② 自建服务') && midState.connectionVisible &&
        midState.buttonsDisabled && !midState.storeHasMode && midState.busyVisible && midState.backendMode === 'file',
      JSON.stringify(midState),
    )
    modeStatusGate.release()
    await settle()
    check(
      'R-U1-6 status 返回后才切到文件方式并写入本地偏好 file，连接区随真实模式隐藏',
      selectedModeText().startsWith('① 文件方式') && urlInput() === undefined &&
        store.get(MODE_KEY) === 'file' && (await call(C, 'status')).data.mode === 'file' &&
        !hasStatusWith('处理中…'),
      `pressed=${selectedModeText()} store=${store.get(MODE_KEY)} backend=${(await call(C, 'status')).data.mode}`,
    )

    // U1.5: pairing paste failure does not write preference or close paste box; success does both after server accepts.
    const D = await mk('U1D', 'U1D: 1\n')
    const clientD = createClient()
    mountSlot(clientD, 'plugins.bundle.config', D, { view: 'full' })
    await settle()
    await click(findButton('粘贴配对信息'))
    await setInput(fieldById('ps-pairing-input'), `url=${serverUrl}\nkey=${syncKey}\nmode=lan`)
    onceResponder('settings', { error: { code: 'pairing-fail', message: '模拟配对保存失败（测试）' } })
    await click(findButton('读取并保存配对信息'))
    check(
      'R-U1-7 配对粘贴保存失败：不写本地偏好、保持文件方式与粘贴区展开、错误就近显示',
      pressedModeButtons().length === 1 && selectedModeText().startsWith('① 文件方式') &&
        fieldById('ps-server-url') === undefined && fieldById('ps-pairing-input') !== undefined &&
        findButton('粘贴配对信息')?.props['aria-expanded'] === true &&
        hasAlertWith('模拟配对保存失败（测试）') && !store.has(MODE_KEY) &&
        (await call(D, 'status')).data.mode === 'file',
      `pressed=${selectedModeText()} store=${[...store.entries()].map(([k, v]) => `${k}=${v}`).join(',')} backend=${(await call(D, 'status')).data.mode}`,
    )
    await click(findButton('读取并保存配对信息'))
    check(
      'R-U1-8 配对粘贴保存成功后才写本地偏好并切到自建服务/打开连接区、关闭粘贴区',
      pressedModeButtons().length === 1 && selectedModeText().startsWith('② 自建服务') &&
        store.get(MODE_KEY) === 'lan' && fieldById('ps-pairing-input') === undefined &&
        fieldById('ps-server-url')?.props.value === serverUrl && hasStatusWith('已读取配对信息并保存设置。') &&
        !hasAlertWith('模拟配对保存失败（测试）') && (await call(D, 'status')).data.mode === 'lan',
      `pressed=${selectedModeText()} store=${store.get(MODE_KEY)} backend=${(await call(D, 'status')).data.mode}`,
    )

    // U3: first status load failure — short hero state, one full error, no lingering checking across tabs, retry works.
    const U3M = await mk('U3M', 'U3M: 1\n')
    await call(U3M, 'settings', { serverUrl, syncKey })
    const clientU3 = createClient()
    onceResponder('status', { error: { code: 'status-down', message: '模拟状态读取失败（测试）' } })
    mountSlot(clientU3, 'main', U3M, {})
    await settle()
    const fullErrorCount = alertNodes().filter((n) => textOf(n).includes('模拟状态读取失败（测试）')).length
    check(
      'R-U3-1 首次 status 加载失败（同步 tab）：顶部唯一完整错误 + 英雄短失败态「状态未读取」/刷新指引，无「检查中…」且刷新可重试',
      heroBadgeText() === '状态未读取' && hasText('请点右上角「刷新」重试。') &&
        alertNodes().some((n) => textOf(n).includes('无法读取同步状态：模拟状态读取失败（测试）')) &&
        fullErrorCount === 1 && countTextOccurrences('模拟状态读取失败（测试）') === 1 &&
        !hasText('检查中…') && findButton('刷新')?.props.disabled === false &&
        heroActionButtons().length === 0,
      `badge=${heroBadgeText()} alertCount=${fullErrorCount} fullErrorTexts=${countTextOccurrences('模拟状态读取失败（测试）')} checking=${hasText('检查中…')} refreshDisabled=${findButton('刷新')?.props.disabled}`,
    )
    const reqBeforeU3Tabs = requests.length
    const u3Tabs = {}
    for (const id of ['backups', 'inventory', 'share', 'vault', 'sync']) {
      await clickTab(id)
      u3Tabs[id] = {
        noChecking: !hasText('检查中…'),
        oneError: countTextOccurrences('模拟状态读取失败（测试）') === 1,
        hint: id === 'backups' || id === 'inventory' ? hasText('请点右上角「刷新」重试。') : true,
      }
    }
    check(
      'R-U3-2 首次加载失败时五个 tab 均不显示「检查中…」，完整错误只在顶部出现一次，备份/清单显示刷新指引，切 tab 0 请求',
      requests.length === reqBeforeU3Tabs &&
        ['backups', 'inventory', 'share', 'vault', 'sync'].every((id) => u3Tabs[id].noChecking && u3Tabs[id].oneError && u3Tabs[id].hint),
      JSON.stringify({ ...u3Tabs, reqDelta: requests.length - reqBeforeU3Tabs }),
    )
    await click(findButton('刷新'))
    check(
      'R-U3-3 清除 status 故障后点刷新恢复：错误消失、英雄恢复真实状态（从未同步）并出现可用动作',
      !hasText('模拟状态读取失败（测试）') && heroBadgeText() === '从未同步' &&
        heroActionButtons().length === 3 && findButton('刷新')?.props.disabled === false,
      `badge=${heroBadgeText()} actions=${heroActionLabels().join(',')} err=${hasText('模拟状态读取失败（测试）')}`,
    )
  }
} finally {
  unmountCurrent()
  await server.close()
  await rm(work, { recursive: true, force: true })
}

const failed = checks.filter((entry) => !entry.ok)
console.log(`\n${checks.length - failed.length}/${checks.length} 项通过`)
if (failed.length > 0) {
  console.log('\n失败项：')
  for (const entry of failed) console.log(`  - ${entry.name}`)
  process.exitCode = 1
}
