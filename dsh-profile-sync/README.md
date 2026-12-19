# dsh-profile-sync

A [DeepSeek Harness](https://github.com/deepseek-ai) plugin that moves a
profile's declarative configuration between machines — so the same plugin list,
provider setup and patch layer follows you to another computer instead of being
rebuilt by hand.

[中文说明](README.zh-CN.md) · [Step-by-step guide](docs/GUIDE.md) · [Security model](https://github.com/foodcri/dsh-profile-sync/blob/main/SECURITY.md)

> **Current recommended release: 0.10.0** — upgrade and restart DSH; no need to regenerate keys or reconfigure. The sidebar **Profile sync** page now opens with a persistent control-center dashboard: three-mode selector + inline **Mode & connection** settings (no plugin page needed), live stats and cards for Sync, Export & import, Backups, Inventory and Vault. The plugin page keeps only plugin settings. See [release notes](docs/RELEASE-0.10.0.md).

```
package.json            bundle selection + dependencies
cordis.patch.yml        provider/model settings, per-plugin config
pnpm-workspace.yaml     workspace + build-approval policy
```

Sessions, attachments, `~/.dsh/storages`, Mnemon memory and plugin data are
**not** part of a config snapshot. API keys stay local by default; the optional
0.8.0 encrypted vault carries only API keys referenced by `apiKeyEnv` in a
separate passphrase-encrypted file that never touches the sync service. The
panel's **What travels** inventory shows the real per-tier contents and what
stays behind (names, counts and sizes only).

## Three ways to sync

Pick one in the panel; all three move the same files, and you can switch at any
time.

| Mode | Needs | Cost | Best for |
| --- | --- | --- | --- |
| **File** | nothing | free | Occasional moves, offline machines, sharing with a friend |
| **Self-hosted** | an always-on machine (NAS, router box, spare laptop) | free | Two machines you use regularly, same LAN |
| **Managed** | Cloudflare Workers or a VPS, plus a domain | a domain, ~$6/yr | Reachable anywhere, no machine has to stay on |

The **Profile sync** page in the sidebar opens a five-tab task page (Sync, Export & import, Backups, Inventory, Vault); the plugin's detail page under **Plugins** keeps only its settings: sync mode, deployment help, service URL, key, device name, pairing, Save/Test. A button on the settings page opens the sidebar page via the host layout service.

## Install

The plugin is a DSH bundle. Install it as a local directory or a git dependency:

```
Plugins → Add plugin → local directory → <path to dsh-profile-sync>
```

Or from the Discover tab with the repository index:

```
https://raw.githubusercontent.com/foodcri/dsh-profile-sync/main/market/index.json
```

either way, restart DSH. Daily use is in the sidebar's **Profile sync** page;
the plugin detail page under **Plugins** holds its settings.

## What it does

- **Snapshot sync** over a small self-hosted HTTP service, keyed by your
  signed-in account plus a sync key. Change the account or the key and you get a
  different namespace; the old snapshot is not migrated.
- **Per-file conflict reporting.** Every file is attributed as `both`,
  `local-only`, `remote-only`, `added`, `removed` or `same` against the last
  successful sync, and any difference opens as a unified diff.
- **No automatic merge.** `cordis.patch.yml` holds `!!js` expressions and
  comments; a merge would be more dangerous than a choice. Conflicts require an
  explicit confirmation; applying remote or importing backs up the previous
  files first, while pushing only overwrites the remote (local files stay and
  no local backup is made).
- **Missing plugins are installed** through the profile's own plugin manager
  when the spec is a plain registry version. Anything else (`link:` dirs, git
  URLs) is reported with a **copy-ready install prompt** you can paste into a DSH
  conversation.
- **Three export tiers** (default **Team share**): **Full migration** exports
  all three files and shows a checklist of `apiKeyEnv` credentials to re-enter
  after import (and requires a second confirmation / `!!js` risk ack on import),
  **Team share** drops `cordis.patch.yml` and strips device id/name so the
  receiver keeps their own model setup, keys and UI/plugin preferences, and
  **Public list** exports only plugin names and registry versions — as
  importable JSON plus a readable Markdown list. Built-in bundles are skipped
  on import; non-registry entries stay name-only and are never auto-installed.
- **Backups and rollback**: every apply/import backs up the 3 config files
  (last 20 kept). The panel lists backups with one-click restore (a pre-restore
  backup is written first; installed plugins are not uninstalled), and the
  `profile_sync` tool exposes the same `restore` action plus `backupId`.
- **“What travels” inventory**: `status.inventory` and a panel section report
  live counts/sizes per tier (files, bundles, manual-only deps, `apiKeyEnv`
  names, `!!js` occurrences) and data left behind (credentials, sessions,
  attachments, workspaces, rewind checkpoints, Mnemon memory, schedules,
  storages). Names and counts only — no secret values or paths.
- **Encrypted API-key vault (optional)**: packs API keys referenced by
  `apiKeyEnv` and stored in the local credential file into a file encrypted
  with scrypt + AES-256-GCM using a passphrase (never stored). Import previews
  names and existing conflicts; overwriting requires explicit confirmation;
  values are never returned to the UI. Environment-only keys and login/record
  entries are excluded, and the vault file never goes through the sync service.
- **An agent tool**, `profile_sync`, with `status` / `push` / `pull` / `apply` /
  `restore` — the same functions the panel calls. Vault operations are
  panel-only because they handle secrets.

## Safety

A snapshot contains `cordis.patch.yml`, which supports `!!js` expressions
evaluated at profile start. **Applying a snapshot from someone you do not trust
is equivalent to running their code.** The panel always shows the diff before
writing and backs up first; choose **Team share** (no patch layer) or **Public
list** (plugin names and versions only) when sharing.

API keys stay in `~/.dsh/.credentials.yaml` and never go to the sync service.
The optional 0.8.0 vault encrypts selected stored API-key refs (`apiKeyEnv`) into
a file you carry yourself; protect the passphrase and the file. Login/authorization
records are never exported.

The local panel routes verify `Origin`/`Host`, require a JSON content type on
writes, and are fenced by the DSH connection check. Details, including the two
attacks those checks exist for, are in [SECURITY.md](https://github.com/foodcri/dsh-profile-sync/blob/main/SECURITY.md).

## Layout

```
index.js            Host half — snapshots, sync operations, routes, agent tool
client.js           Browser half — the panel (no build step)
lib/core.js         Pure functions — hashing, diffing, snapshot validation
worker/src/         Sync service: shared handler, Worker entry, Node server
worker/dev-server.js  Run the service locally or self-host it
test/e2e.mjs        125 end-to-end checks
test/panel.mjs      206 panel checks (real client.js + fake React, multi-slot sidebar/settings harness)
```

## Development

Node 20+ and nothing else — no dependencies, no test framework.

```bash
node test/e2e.mjs      # 125 end-to-end checks (real Host module, local service, fake KV Worker)
node test/panel.mjs    # 206 panel checks (real client.js + minimal fake React, sidebar/settings slots)
node worker/dev-server.js --host 127.0.0.1 --port 8787 --data ./.dev-data
```

See [CONTRIBUTING.md](https://github.com/foodcri/dsh-profile-sync/blob/main/CONTRIBUTING.md).

## License

MIT
