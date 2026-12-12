#!/usr/bin/env node
/**
 * Validate market/index.json with DSH's own format-1 validator.
 *
 * The validator ships inside the DSH installation, not as a dependency here, so
 * this script takes its path from the environment or an extracted copy:
 *
 *   DSH_MARKET_INDEX_MODULE=path/to/@deepseek-ai/dsh-plugin-market-index/lib/index.js \
 *     node market/validate-index.mjs
 *
 * When the module is not available, the checks below still cover the parts of
 * the format that a hand-written index gets wrong: localized `en`, a 40-hex
 * commit, semver versions, and an install spec DSH will actually run.
 */

import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const indexPath = join(root, 'market', 'index.json')
const raw = readFileSync(indexPath, 'utf8')

const problems = []
const note = (message) => problems.push(message)

let index
try {
  index = JSON.parse(raw)
} catch (error) {
  console.error(`market/index.json is not valid JSON: ${error.message}`)
  process.exit(1)
}

// ── checks that mirror the format rules ─────────────────────────────────────
const localized = (value, path) => {
  if (typeof value === 'string') return
  if (value === null || typeof value !== 'object') return note(`${path} must be a string or a language map`)
  if (!Object.hasOwn(value, 'en')) note(`${path} must contain en`)
  for (const [language, text] of Object.entries(value)) {
    if (!/^[a-z]{2,3}(-[a-z0-9]+)*$/u.test(language)) note(`${path}.${language} must be a lowercase language id`)
    if (typeof text !== 'string') note(`${path}.${language} must be a string`)
  }
}

if (index.format !== 1) note('$.format must be 1')
localized(index.title, '$.title')
if (index.description !== undefined) localized(index.description, '$.description')

const categories = index.metadata?.categories ?? {}
for (const [id, declaration] of Object.entries(categories)) localized(declaration?.title, `$.metadata.categories.${id}.title`)

const seenNames = new Set()
for (const plugin of index.plugins ?? []) {
  const at = `$.plugins[${plugin.name ?? '?'}]`
  if (seenNames.has(plugin.name)) note(`${at}: duplicate name`)
  seenNames.add(plugin.name)
  localized(plugin.title, `${at}.title`)
  if (plugin.description !== undefined) localized(plugin.description, `${at}.description`)
  if (plugin.metadata?.category !== undefined && !(plugin.metadata.category in categories)) {
    note(`${at}.metadata.category "${plugin.metadata.category}" is not declared in $.metadata.categories`)
  }
  if (!Array.isArray(plugin.versions) || plugin.versions.length === 0) note(`${at}.versions must not be empty`)
  for (const version of plugin.versions ?? []) {
    const vat = `${at}.versions[${version.version}]`
    if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/.test(version.version)) note(`${vat}: not an exact SemVer version`)
    if (!Number.isInteger(version.publishTimestamp) || version.publishTimestamp <= 0) note(`${vat}.publishTimestamp must be Unix seconds`)
    const source = version.source ?? {}
    if (source.type === 'git') {
      if (!/^https:\/\/[^/]+\/[^/#?]+\/[^/#?]+$/.test(source.url)) note(`${vat}.source.url must be a canonical https repository URL`)
      if (!/^[0-9a-f]{40}$/.test(source.commit)) note(`${vat}.source.commit must be a lowercase 40-hex commit`)
      if (source.path !== undefined && !/^[A-Za-z0-9._@+-]+(?:\/[A-Za-z0-9._@+-]+)*$/.test(source.path)) {
        note(`${vat}.source.path must be a relative POSIX directory`)
      }
    } else if (source.type !== 'npm') {
      note(`${vat}.source.type must be npm or git`)
    }
  }
}

// ── the install spec DSH will run, printed for eyeballing ───────────────────
for (const plugin of index.plugins ?? []) {
  for (const version of plugin.versions ?? []) {
    const source = version.source ?? {}
    const spec =
      source.type === 'git'
        ? `git+${source.url}#${source.commit}${source.path === undefined ? '' : `&path:/${source.path}`}`
        : `${plugin.name}@${version.version}`
    console.log(`install ${plugin.name}@${version.version}:\n  ${spec}`)
  }
}

// ── optional: run the real validator ────────────────────────────────────────
const modulePath = process.env.DSH_MARKET_INDEX_MODULE
if (modulePath !== undefined && modulePath !== '') {
  try {
    const { parseMarketIndex, marketInstallTarget } = await import(`file://${resolve(modulePath)}`)
    const parsed = parseMarketIndex(index, 'https://raw.githubusercontent.com/foodcri/dsh-profile-sync/main/market/index.json')
    for (const plugin of parsed.plugins) {
      for (const version of plugin.versions) {
        const target = marketInstallTarget(plugin.name, version)
        console.log(`validator install target ${plugin.name}@${version.version}:\n  ${target.spec}`)
      }
    }
    console.log(`DSH validator: OK (${parsed.plugins.length} plugin, ${parsed.plugins[0]?.versions.length ?? 0} version)`)
  } catch (error) {
    note(`DSH validator rejected the index: ${error.message}${error.path === undefined ? '' : ` at ${error.path}`}`)
  }
} else {
  console.log('DSH validator skipped (set DSH_MARKET_INDEX_MODULE to run it)')
}

if (problems.length > 0) {
  console.error(`\n${problems.length} problem(s):`)
  for (const problem of problems) console.error(`  - ${problem}`)
  process.exit(1)
}
console.log('\nlocal format checks: OK')
