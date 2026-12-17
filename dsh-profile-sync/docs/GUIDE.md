# Step-by-step guide

[中文版](GUIDE.zh-CN.md)

Open **Plugins → Profile sync** to reach the panel. The top row is the mode
picker; everything below it belongs to the selected mode.

---

## Mode ① — File

No server, no network, works offline.

**Export**

Pick one of three tiers under **What to export**:

| Tier | What it carries | Use when |
| --- | --- | --- |
| **① Full migration** | all three files (`package.json`, `cordis.patch.yml`, `pnpm-workspace.yaml`), including provider/model settings | moving to your own another machine |
| **② Team share** | `package.json` + `pnpm-workspace.yaml`, **without** `cordis.patch.yml` | sharing with teammates so they keep their own model setup, keys and UI preferences |
| **③ Public list** | plugin names and registry versions only, no config, device name or profile info | posting online or in a group chat |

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
   then you are told to restart.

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
node "<plugin-dir>/worker/dev-server.js" --port 8787 --data "<data-dir>"
```

Find its address:

- same LAN → `ipconfig` (Windows) or `ip addr` (Linux/macOS), use the private IP;
- different networks → put both machines on Tailscale or ZeroTier and use the
  virtual IP; the hosting machine must be running;
- loopback only (`127.0.0.1`) works for trying it out on one machine.

In the panel on **both** machines:

1. Service URL: `http://<ip>:8787`
2. Sync key: press **Generate** on the first machine, copy it to the second.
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
node worker/dev-server.js --port 8787 --data /var/lib/dsh-profile-sync
```

Run it under systemd or pm2, and reverse-proxy with HTTPS.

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
| Never synced | remote exists, this machine has no record | preview, then apply |
| Empty | nothing on either side | push |

Before switching machines: open the panel and **Preview remote**. After changing
plugins or provider settings: **Push this machine**.

The agent can do the same: ask it to "push my config" or "pull the config from
home" — it calls `profile_sync` with `action: push` / `apply`.

---

## Conflicts

When both sides changed, the panel lists each file with its state:

1. **Both changed** is the conflict.
2. **Diff** opens a unified diff, direction **local → remote** (what applying
   would write).
3. Choose a winner: **Push this machine** (keep local) or **Apply remote** (take
   remote). Both ask for confirmation and back up first.

There is no automatic merge, by design.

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
| Push asks for confirmation | the remote already has a snapshot, or this machine never synced — confirm, it backs up first |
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

Copy the three files out of `~/.dsh/dsh-profile-sync/backups/<timestamp>/` back
into the profile directory and restart DSH.
