# Step-by-step guide

[中文版](GUIDE.zh-CN.md)

0.9.0 splits the UI in two: daily use is the **Profile sync** page in the sidebar (five task tabs: Sync, Export & import, Backups, Inventory, Vault); the plugin settings page (**Plugins → Profile sync → details**) only configures sync mode, service URL, key, device name and pairing, with Save/Test. A button on the settings page opens the sidebar page when the host layout service is available.

---

## Mode ① — File

No server, no network, works offline.

**Export**

Pick one of three tiers under **What to export**:

| Tier | What it carries | Use when |
| --- | --- | --- |
| **① Full migration** | all three files (`package.json`, `cordis.patch.yml`, `pnpm-workspace.yaml`), including provider/model settings, device name and profile name; requires a second confirmation before export and is **config only, not a whole-device backup** | moving to your own another machine; for API keys see the optional vault below |
| **② Team share** (default) | `package.json` + `pnpm-workspace.yaml`, **without** `cordis.patch.yml`; device id/name stripped (dependency specs in `package.json`, including `link:`/git strings, stay as written) | sharing with teammates so they keep their own model setup, keys and UI preferences |
| **③ Public list** | plugin names and registry versions only (non-registry entries become name-only `version: null`), no config or device/profile info | posting online or in a group chat |

The **What travels** section shows live counts for this profile per tier and what stays local: credentials, sessions, attachments, workspace index, rewind checkpoints, Mnemon memory/documents, schedules and storage data. Only names, counts and sizes are shown.

**Encrypted API-key vault (optional)**

- Carry API keys referenced by `apiKeyEnv` from one computer to a new one as a separate passphrase-encrypted file (scrypt + AES-256-GCM). Only keys stored in `~/.dsh/.credentials.yaml` are included; env-only keys and login/authorization records are not.
- The file never goes through the sync service, and the passphrase (8+ characters) is not stored. Choose a trusted transfer channel and a strong unique passphrase.
- Import decrypts and previews names/existing conflicts first; overwriting an existing key needs explicit confirmation. Values are never shown. Vault actions live only in the sidebar Vault tab.

1. Choose a tier.
2. **Export config file** downloads a `.json`; **Copy config text** puts the
   same JSON on the clipboard. In **Public list** tier, **Copy readable list**
   copies a Markdown list for blog posts or chat messages.

**Import**

1. **Import from file** or **Import by pasting**.
2. The preview lists every file that would change, its conflict state, and the
   plugins that are missing here. Open **Diff** on anything you are unsure about.
   A **public list** preview shows only the plugins it would install. For
   snapshots carrying `cordis.patch.yml`, the preview also lists the
   `apiKeyEnv` credential names you must re-enter after import (API keys never
   travel with the file).
3. **Import and overwrite** (or **Install missing plugins** for a public list) →
   backup first, then the three files are written, then missing plugins install,
   then you are told to restart. A **Full migration** import requires ticking
   the `!!js` risk acknowledgement because `cordis.patch.yml` is evaluated at
   profile start.

Only the three synced file names are ever written; unknown fields inside the
snapshot are ignored, so a crafted file cannot drop arbitrary files into your
profile. Importing a **public list** never overwrites your config with a
snapshot — it only installs missing plugins (plugin installation may update the
plugin list and dependencies; non-registry specs fail safely and are reported).

**Sharing with a friend**

1. Send them the `dsh-profile-sync` folder and a **Team share** (or **Public
   list**) export.
2. They install the folder via **Plugins → Add plugin**, restart DSH, open
   **Profile sync → Import from file**, confirm.
3. API keys do not travel. If you did share provider settings with **Full
   migration**, they must add their own keys under **Settings → Models**.

---

## Mode ② — Self-hosted

Runs the bundled service on a machine that is usually on.

On that machine (DSH ships Node, so you may already have it):

```bash
node "<plugin-dir>/worker/dev-server.js" --host 0.0.0.0 --port 8787 --data "<data-dir>"
```

`--host 0.0.0.0` is required for another machine on the LAN to reach it; the
server prints the LAN URLs and an HTTPS warning. Keep the default `127.0.0.1`
for loopback-only testing.

Find its address:

- same LAN → `ipconfig` (Windows) or `ip addr` (Linux/macOS), use the private IP;
- different networks → put both machines on Tailscale or ZeroTier and use the
  virtual IP; the hosting machine must be running;
- loopback only (`127.0.0.1`) works for trying it out on one machine.

In **Plugins → Profile sync → details** (plugin settings) on **both** machines:

1. Service URL: `http://<ip>:8787`
2. Sync key: press **Generate** on the first machine; it is saved immediately
   (shown once). Click **Copy pairing info** to copy URL + key + mode, or use
   **Paste pairing info** on the second machine to fill and save them at once.
3. **Save settings** → **Test connection**.
4. First machine: **Push this machine**.
5. Second machine: **Preview remote** → **Apply remote** (confirm the overwrite)
   → restart DSH.

Put HTTPS in front (Caddy or Nginx) if the traffic leaves `localhost`: the bearer
key is otherwise sent in clear text.

---

## Mode ③ — Managed

For "sync from anywhere" without keeping a machine on.

**Cloudflare Workers**

```bash
cd "<plugin-dir>/worker"
npx wrangler login
npx wrangler kv namespace create DSH_PROFILE_SYNC   # copy the id into wrangler.toml
npx wrangler deploy
```

The default `*.workers.dev` hostname is DNS-poisoned on some networks (it
resolves to unrelated addresses), so bind a custom domain: Cloudflare dashboard →
Workers & Pages → your worker → **Settings → Domains & Routes → Add custom
domain**. Then open `https://<your-domain>/health`; it should answer
`{"ok":true,"service":"dsh-profile-sync","schema":1}`.

**Any VPS**

```bash
node worker/dev-server.js --host 127.0.0.1 --port 8787 --data /var/lib/dsh-profile-sync
```

Run it under systemd or pm2 behind an HTTPS reverse proxy (keep `127.0.0.1`
and only expose 443/80). If clients connect to port 8787 directly instead, use
`--host 0.0.0.0`, restrict the firewall to known IPs, and never send the key
over plain HTTP.

Then use the same four steps as mode ②, with the public URL as the service URL.

---

## Day to day

The badge tells you what to do:

| Badge | Meaning | Action |
| --- | --- | --- |
| In sync | both sides match | nothing |
| Local changes | this machine moved | **Push this machine** |
| Remote is newer | the other machine moved | **Apply remote** |
| Both sides changed | conflict | open the diff, then choose |
| Remote missing | remote is empty (deleted, or a new key/address) | **Push this machine** (no local changes made) |
| Never synced | remote exists, this machine has no record | preview, then apply |
| Empty | nothing on either side | push |

Before switching machines: open the sidebar **Profile sync** page and **Preview remote**. After changing
plugins or provider settings: **Push this machine**.

The agent can do the same: ask it to "push my config" or "pull the config from
home" — it calls `profile_sync` with `action: push` / `apply`.

---

## Conflicts

When both sides changed, the sidebar page lists each file with its state:

1. **Both changed** is the conflict.
2. **Diff** opens a unified diff, direction **local → remote** (what applying
   would write).
3. Choose a winner: **Push this machine** (keep local) or **Apply remote** (take
   remote). Applying backs up local files first; pushing overwrites the remote
   and does not touch local files or create a local backup.

There is no automatic merge, by design.

---

## Backups and rollback

The **Backups** section lists the last 20 backups (taken before every
apply/import). **Restore this backup** first backs up the current state, then
writes the backup's three config files back and keeps installed plugins (it
does not uninstall them). The agent tool exposes the same operation as
`profile_sync` with `action: "restore"` and `backupId`.

---

## Plugins that cannot install automatically

Two cases land in **Plugins that need a manual install**:

| Kind | Why | What to do |
| --- | --- | --- |
| Registry package | install failed — network, version, build scripts | copy the prompt and let an AI retry with `plugin_manager` |
| `link:` / `file:` | names a directory on the *other* machine | copy the source over and **Plugins → Add plugin** it |

**Copy prompt** puts a self-contained instruction on the clipboard, listing each
`name@version`, the failure reason, and what to try.

---

## Troubleshooting

| Symptom | Cause / fix |
| --- | --- |
| "Cannot reach the sync service" | open `<service URL>/health` in a browser; if that fails it is network/domain, not the plugin |
| `401` / `namespace does not match this key` | the two machines use different keys |
| Different namespaces | confirm both are signed into the same DeepSeek account; signed out uses the `unbound` namespace |
| Push asks for confirmation | the remote already has a snapshot, this machine never synced, or both sides changed — confirm. Pushing overwrites the remote only (local files stay, no local backup) |
| Plugins did not load after applying | restart DSH |
| Panel missing and `profile_sync` not in the tool list | check `~/.dsh/dsh-profile-sync/apply.log`; a missing `apply: ok` means the Host half did not mount |
| Button text unreadable | the theme collapsed two tokens onto one colour; report it |

---

## Files and paths

| Path | Content |
| --- | --- |
| `~/.dsh/profiles/<name>/package.json`, `cordis.patch.yml`, `pnpm-workspace.yaml` | the synced files |
| `~/.dsh/dsh-profile-sync/settings.json` | service URL, device name, mode |
| `~/.dsh/dsh-profile-sync/state.json` | last revision and per-file hashes |
| `~/.dsh/dsh-profile-sync/backups/<timestamp>/` | pre-apply backup of the three files |
| `~/.dsh/dsh-profile-sync/apply.log` | activation trace |
| `~/.dsh/.credentials.yaml` | the sync key (record `dsh-profile-sync/sync-key`) |

## Rolling back

Use **Backups → Restore this backup** in the panel (or `profile_sync` action
`restore`). Manual fallback: copy the three files out of
`~/.dsh/dsh-profile-sync/backups/<timestamp>/` back into the profile directory
and restart DSH. Restoring never uninstalls already-installed plugins.
