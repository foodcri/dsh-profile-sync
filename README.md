# dsh-profile-sync

[![CI](https://github.com/foodcri/dsh-profile-sync/actions/workflows/plugin-ci.yml/badge.svg)](https://github.com/foodcri/dsh-profile-sync/actions/workflows/plugin-ci.yml)

A **DeepSeek Harness** plugin that moves a profile's declarative configuration
between machines. Your plugin list, provider setup and patch layer follow you to
another computer instead of being rebuilt by hand.

> **Current recommended release: 0.10.0.** Upgrade and restart DSH; no need to
> regenerate sync keys or reconfigure. The sidebar **Profile sync** page now has
> a persistent control center: three-mode picker + **Mode & connection** setup
> inline (no need to visit the plugin page), live stats and feature cards for
> Sync, Export & import, Backups, Inventory and Vault. The plugin page still
> keeps only plugin settings. See [release notes](dsh-profile-sync/docs/RELEASE-0.10.0.md).

[中文说明](README.zh-CN.md) · [Plugin README](dsh-profile-sync/README.md) · [Guide](dsh-profile-sync/docs/GUIDE.md) · [Security](SECURITY.md)

## What it moves

| File | What is in it |
| --- | --- |
| `package.json` | bundle selection and dependencies |
| `cordis.patch.yml` | provider/model settings, per-plugin config |
| `pnpm-workspace.yaml` | workspace settings, build-approval policy |

Sessions, `~/.dsh/storages`, plugin data and attachments are never synced as
part of a config snapshot. API keys stay local by default; the optional vault
(0.8.0) carries only API keys referenced by `apiKeyEnv` in an encrypted file
that never touches the sync service. A local inventory shows counts/sizes of
everything that stays behind, so “full config migration” is not mistaken for a
whole-device backup.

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

Either way, restart DSH afterwards. Daily use is in the sidebar's **Profile sync**
page (five task tabs); the plugin detail page under **Plugins** holds only the
plugin's own settings (sync mode, service URL, key, device name, pairing).

A git dependency works too:

```bash
pnpm add "github:foodcri/dsh-profile-sync#path:dsh-profile-sync"
```

## Features

- **Dedicated sidebar page (0.9.0)**: the sidebar row opens a full task page
  with five tabs — **Sync** (state-driven primary action, diff/conflicts,
  missing plugins), **Export & import** (three tiers, file/paste import, risk
  confirmation), **Backups** (inline restore), **Inventory** (what travels and
  what stays local), **Vault** (encrypted API-key hand-off). Switching tabs
  keeps drafts/previews; the plugin settings page no longer hosts daily use.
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
- **“What travels” inventory (0.8.0)**: the sidebar Inventory tab and `status.inventory` show
  live per-tier contents (files, sizes, bundles, manual-only dependencies,
  `apiKeyEnv` names, `!!js` count) and what stays local (credentials, sessions,
  attachments, workspaces, rewind checkpoints, Mnemon memory, schedules).
  Counts/names only — never secret values or file contents.
- **Encrypted API-key vault (0.8.0, optional)**: export API keys referenced by
  `apiKeyEnv` and stored in the local credential file into a passphrase-
  encrypted file (scrypt + AES-256-GCM); import previews key names and requires
  explicit confirmation before overwriting existing keys. The file never goes
  through the sync service, passphrase is not stored, env-only keys and login
  records are not included.
- **Agent tool** `profile_sync` (`status` / `push` / `pull` / `apply` / `restore`) — the same
  functions the panel calls; vault operations stay in the sidebar Vault tab only.
- **No build step, no dependencies.** Plain ES modules on both halves.

## Safety in one paragraph

A snapshot is code, not data: `cordis.patch.yml` supports `!!js` expressions that
the Loader evaluates at startup, so applying one from someone you do not trust is
equivalent to running their code. The panel always shows the diff and backs up
first, and you can pick **Team share** (no patch layer) or **Public list**
(names and versions only) when sharing. API keys stay in
`~/.dsh/.credentials.yaml` by default and are never sent to the sync service;
the optional 0.8.0 vault writes a passphrase-encrypted file you carry yourself.
The local panel writes are fenced against CSRF and DNS rebinding — see
[SECURITY.md](SECURITY.md).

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
