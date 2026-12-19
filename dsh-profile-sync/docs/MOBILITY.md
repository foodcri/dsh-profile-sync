# Mobility research — home, office and travel (0.8.0)

Measured on the `desktop` profile on 2026-12-19 (numbers move as you work).
Chinese full report: [MOBILITY.zh-CN.md](MOBILITY.zh-CN.md).

## What each tier actually carries

| Tier | Contents | Measured on this profile | Not included |
| --- | --- | --- | --- |
| **full** | `package.json`, `cordis.patch.yml`, `pnpm-workspace.yaml` | 3 files ≈ 27 KB; 21 bundles (7 built-in + 14 third-party); 14 deps (12 registry versions + 2 non-registry); 3 `apiKeyEnv` refs; 1 `!!js` occurrence | API key values, login/authorization records, sessions, attachments, workspace index, rewind checkpoints, Mnemon memory, plugin data, runtimes/caches |
| **team** (default) | `package.json`, `pnpm-workspace.yaml` (device name/ID stripped) | 2 files ≈ 3 KB | patch layer (provider/model/UI/plugin settings); dependency specs in `package.json` stay as written, including `link:`/git strings |
| **public** | package names + registry versions (JSON + Markdown) | 14 third-party bundles: 12 registry versions + 2 name-only; 7 built-ins skipped | config, paths, device info, built-ins |

## Local data that does not travel with a config snapshot

- Credentials file ≈ 1.2 KB: 5 API-key refs + 4 records — **highest friction** on each new machine. 0.8.0 adds an optional encrypted API-key vault for keys referenced by `apiKeyEnv` and stored locally; login/authorization records are excluded and the file never goes through the sync service.
- Sessions ≈ 128 session files, ≈ 47 MB — high value (continue chats/search history), privacy-sensitive and append-only; use an additive handoff pack later, not config overwrite.
- Attachments ≈ 267 files, ≈ 137 MiB — tied to sessions; content-addressed, sync additively with sessions later.
- Workspace index ≈ 7.5 KB: 3 projects, about 72 archived sessions, 0 pinned — absolute paths differ across machines; needs path remapping.
- Rewind checkpoints ≈ 360 files, ≈ 2.3 MiB — local history useful alongside sessions.
- Mnemon memory/docs (`~/.mnemon`, outside `~/.dsh`) ≈ 35 files, 0.35 MB including 27 Markdown docs, `USER.md`, `MEMORY.md`, memories.json and a 139 KB SQLite DB — **very high value per byte**; use Mnemon's own ZIP backup/Provider for now.
- Schedules (currently 0) — synchronizing would fire on multiple machines; keep local until a single-executor design exists.
- Plugin data/storages ≈ 7.2 MiB plus device-bound directories/logs (`dsh-ops` ≈ 777 MB, pet logs, workbuddy device state) — local.
- `node_modules` ≈ 330 MB, runtimes ≈ 266 MB, speech models ≈ 230 MB, Electron ≈ 347 MB, caches ≈ 6 MB — rebuild/reinstall, never sync.

## Priority for someone switching between home, office and travel

1. Reproducible config (already: use **full**, not the default **team**).
2. API keys once per new machine (0.8.0 encrypted vault; 3 referenced keys in the measured profile).
3. Mnemon memory/docs (tiny; use Mnemon backup/Provider now).
4. Sessions + attachments + workspace index (later: opt-in additive handoff archive with path remapping; never overwrite existing local sessions).
5. Local `link:` / pinned-git plugins (manual now; optional local-plugin packaging later).
6. Do not sync schedules, authorization records, plugin device state, runtimes or caches.

## 0.8.0 features

- **What travels inventory** (`status.inventory` + panel): live tier contents and local-only data sizes, manual dependency reasons and `apiKeyEnv` names; names/counts/sizes only.
- **Encrypted API-key vault** (optional, panel-only): scrypt (N=16384,r=8,p=1) + AES-256-GCM; passphrase never stored; file never sent to the sync service; import previews names/existing keys and requires explicit overwrite confirmation. See [RELEASE-0.8.0.md](RELEASE-0.8.0.md) and [SECURITY.md](../../SECURITY.md).
