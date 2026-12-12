#!/usr/bin/env node
/**
 * Regenerate market/index.json — the plugin index the DSH Discover tab reads.
 *
 * The index lists this repository's plugin as a Git source pinned to a commit,
 * so it installs without publishing to npm. Run after bumping the version:
 *
 *   node market/build-index.mjs           # rewrite market/index.json
 *   node market/build-index.mjs --check   # fail if it is out of date (CI)
 *
 * The pinned commit must already contain the plugin at that version, so run it
 * on a clean tree and commit the result in the *next* commit.
 */

import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const pluginDir = 'dsh-profile-sync'
const repoUrl = 'https://github.com/foodcri/dsh-profile-sync'
const indexPath = join(root, 'market', 'index.json')

const plugin = JSON.parse(readFileSync(join(root, pluginDir, 'package.json'), 'utf8'))
const commit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim()
const check = process.argv.includes('--check')

const index = {
  format: 1,
  title: { en: "foodcri's DSH plugins", zh: 'foodcri 的 DSH 插件' },
  description: {
    en: 'Plugins for DeepSeek Harness, installed straight from Git.',
    zh: 'DeepSeek Harness 插件，直接从 Git 安装。',
  },
  metadata: {
    categories: {
      sync: { title: { en: 'Sync & backup', zh: '同步与备份' } },
    },
  },
  plugins: [
    {
      name: plugin.name,
      title: { en: 'Profile sync', zh: '配置同步' },
      description: {
        en: "Move a DSH profile's plugin list, patch layer and provider settings between machines — by file, a self-hosted service, or a managed one.",
        zh: '在电脑之间搬 DSH profile 的插件清单、补丁层和 provider 设置：文件、自建服务、托管服务三种方式。',
      },
      // Absolute and commit-pinned: a raw URL relative to the index would nest
      // under market/, and main moves.
      icon: `https://raw.githubusercontent.com/foodcri/dsh-profile-sync/${commit}/${pluginDir}/icon.svg`,
      author: 'foodcri',
      homepage: repoUrl,
      repository: { url: repoUrl, directory: pluginDir },
      metadata: {
        category: 'sync',
        keywords: plugin.keywords ?? [],
        labels: [],
      },
      versions: [
        {
          version: plugin.version,
          publishTimestamp: Math.floor(Date.now() / 1000),
          source: { type: 'git', url: `${repoUrl}.git`, commit, path: pluginDir },
          engines: {},
        },
      ],
    },
  ],
}

const text = `${JSON.stringify(index, null, 2)}\n`
if (check) {
  let current = ''
  try {
    current = readFileSync(indexPath, 'utf8')
  } catch {
    current = ''
  }
  if (current !== text) {
    console.error('market/index.json is out of date; run: node market/build-index.mjs')
    process.exit(1)
  }
  console.log('market/index.json is up to date')
} else {
  writeFileSync(indexPath, text, 'utf8')
  console.log(`wrote market/index.json — ${plugin.name}@${plugin.version} @ ${commit.slice(0, 7)}`)
}
