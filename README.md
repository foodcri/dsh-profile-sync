# dsh-profile-sync

[![CI](https://github.com/foodcri/dsh-profile-sync/actions/workflows/plugin-ci.yml/badge.svg)](https://github.com/foodcri/dsh-profile-sync/actions/workflows/plugin-ci.yml)

A **DeepSeek Harness** plugin that moves a profile's declarative configuration
between machines. Your plugin list, provider setup and patch layer follow you to
another computer instead of being rebuilt by hand.

> **Current recommended release: 0.7.2.** Users of 0.7.0 / 0.7.1 should upgrade
> and restart DSH. No need to regenerate sync keys or reconfigure; existing
> `state.json` and backups are compatible. See [release notes](dsh-profile-sync/docs/RELEASE-0.7.2.md)
> for fixes and the real-machine items that are still unverified.

[中文说明](README.zh-CN.md) · [Plugin README](dsh-profile-sync/README.md) · [Guide](dsh-profile-sync/docs/GUIDE.md) · [Security](SECURITY.md)

## What it moves

| File | What is in it |
| --- | --- |
| `package.json` | bundle selection and dependencies |
| `cordis.patch.yml` | provider/model settings, per-plugin config |
| `pnpm-workspace.yaml` | workspace settings, build-approval policy |

Sessions, `~/.dsh/storages` and API keys are never synced.

## Three ways to sync

Pick one in the panel. All three move the same files; switching is free.

| Mode | Needs | Cost | Best for |
| --- | --- | --- | --- |
| **① File** | nothing | free | Occasional moves, offline machines, sharing with a friend |
| **② Self-hosted** | an always-on machine (NAS, router box, spare laptop) | free | Two machines you use regularly, same LAN |
| **③ Managed** | Cloudflare Workers or a VPS, plus a domain | a domain, ~$6/yr | Reachable anywhere, no machine has to stay on |

## Install

**From the Discover tab** (one click, and you get update notices):

```
Plugins → Discover → Add index source
https://raw.githubusercontent.com/foodcri/dsh-profile-sync/main/market/index.json
```

The index serves this plugin as a commit-pinned Git source, so nothing is
published to npm. `Update` appears on the card when a newer version is listed.

**From a local checkout:**

```
Plugins → Add plugin → local directory → <path to dsh-profile-sync>
```

Either way, restart DSH afterwards. The panel lives on the bundle's page under
**Plugins**.

A git dependency works too:

```bash
pnpm add "github:foodcri/dsh-profile-sync#path:dsh-profile-sync"
```

## Features

- **Snapshot sync** over a small HTTP service, namespaced by your signed-in
  account plus a sync key — change either and you get a different namespace.
- **Per-file conflict reporting**: `both`, `local-only`, `remote-only`, `added`,
  `removed`, `same`, each with an expandable unified diff.
- **No automatic merge.** `cordis.patch.yml` holds `!!js` expressions and
  comments; choosing beats merging. Conflicts require confirmation; applying
  remote or importing backs up the previous files first, while pushing only
  overwrites the remote (no local files or backup are touched).
- **Three export tiers** for file-based sharing: **Full migration** (all three
  files, plus a checklist of `apiKeyEnv` credentials to re-enter after import),
  **Team share** (drops `cordis.patch.yml`, so teammates keep their own model
  setup, API keys and UI preferences), and **Public list** (plugin names and
  versions only, with both an importable JSON and a readable Markdown list;
  importing installs missing plugins without overwriting your config).
- **Missing plugins install themselves** through the profile's plugin manager
  when the spec is a plain registry version; anything else produces a copy-ready
  install prompt for an agent.
- **Agent tool** `profile_sync` (`status` / `push` / `pull` / `apply` / `restore`) — the same
  functions the panel calls.
- **No build step, no dependencies.** Plain ES modules on both halves.

## Safety in one paragraph

A snapshot is code, not data: `cordis.patch.yml` supports `!!js` expressions that
the Loader evaluates at startup, so applying one from someone you do not trust is
equivalent to running their code. The panel always shows the diff and backs up
first, and you can pick **Team share** (no patch layer) or **Public list**
(names and versions only) when sharing. API keys stay in
`~/.dsh/.credentials.yaml` and never leave the machine. The local panel writes are
fenced against CSRF and DNS rebinding — see [SECURITY.md](SECURITY.md).

## Repository layout

```
dsh-profile-sync/        the plugin (Host half, browser half, sync service, tests)
market/                  plugin index for the Discover tab + its generators
packages/ scripts/       the original TypeScript monorepo scaffold, kept for reference
```

## Development

Node 20+, no install step:

```bash
cd dsh-profile-sync
node test/e2e.mjs
node worker/dev-server.js --port 8787 --data ./.dev-data
```

[CONTRIBUTING.md](CONTRIBUTING.md) has the details.

## License

[MIT](LICENSE)
