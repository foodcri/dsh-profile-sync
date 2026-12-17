# Changelog

All notable changes to this plugin. Versions follow the `version` field in
`dsh-profile-sync/package.json`.

## 0.6.0 — 2026-12-18

- Research-informed share tiers (compared with dsh-config-manager /
  dsh-config-transfer / dsh-plugin-sync):
  - **Full migration** stays the own-machine tier, but import previews (file and
    remote) now extract `apiKeyEnv` names from `cordis.patch.yml` and show a
    "credentials to re-enter after import" checklist; results repeat it too.
    API keys still never travel.
  - **Public list** adds a human-readable Markdown export (`markdown` in the
    API, "Copy readable list" button in the panel) next to the importable JSON.
  - **Team share** hint now states it also excludes UI/plugin preferences (the
    whole `cordis.patch.yml`), so the tier's trade-off is explicit.
- 67/67 end-to-end checks (new: required-env extraction, public Markdown).

## 0.5.1 — 2026-12-18

- Team share import: a file whose two carried config files already match no
  longer forces confirmation because the local `cordis.patch.yml` (which the
  team tier deliberately omits) used to make whole-digest comparison always
  differ. The preview now explains that the local patch file stays untouched.
- Public list import now backs up the profile before installing plugins (plugin
  installation may update the manifest), reports the backup path, and its
  wording no longer claims no config file is ever touched.
- File mode skips the remote `/v1/status` probe entirely, so an old or
  unreachable service URL does not slow the panel down.
- Export / copy no longer round-trips `/status` after completing.
- 65/65 end-to-end checks (new: team self-import, public-list backup, file-mode
  probe skip).

## 0.5.0 — 2026-12-18

- **Three export tiers** in the File mode panel: **Full migration** (all three
  synced files, for moving to your own another computer), **Team share** (drops
  `cordis.patch.yml` so teammates keep their own model setup and keys), and
  **Public list** (plugin names and registry versions only — no config, device
  name or profile info, safe to post online).
- **Public list import**: previews the missing plugins and installing the list
  only installs missing plugins — it never writes or overwrites any config file.
  The envelope records the tier (`full` / `team` / `public`) and the legacy
  `includePatch: false` flag still maps to Team share.
- Localized export/import preview shows the file's tier.
- Trust guard accepts the Desktop shell's `dsh-app://app` origin and forwarded
  `Host: app`, while still rejecting a web page that fakes `Host: app`.

## 0.4.0 — 2026-11-22

- **Mode picker**: the panel opens with three ways to sync — file, self-hosted,
  managed — and renders only the inputs and copy-ready commands that mode needs.
  The choice is stored in `settings.json`, mirrored in `localStorage`, and
  inferred from the service URL when unset (loopback/private → self-hosted,
  public host → managed, empty → file).
- **Export / import** a snapshot as a file, with an optional export that drops
  `cordis.patch.yml` so a shared config does not carry your provider setup.
  Imports only ever write the three synced file names, show a per-file diff
  first, and back up before writing.
- Localized repository documents: `README.md` / `docs/GUIDE.md` in English,
  `README.zh-CN.md` / `docs/GUIDE.zh-CN.md` in Chinese.
- CI on Linux, Windows and macOS across Node 20, 22 and 24.

## 0.3.1

- Declare `inject: ['tools', 'webServer']`: on a cold start the Host half could
  mount before those services existed and silently register nothing.
- Write `~/.dsh/dsh-profile-sync/apply.log` on activation so a half-mounted
  plugin is diagnosable.

## 0.3.0

- Export/import a config snapshot file, so config can move between machines with
  no server at all.

## 0.2.1

- Fix unreadable primary buttons: the text colour used the surface token
  `bg-base`, which a themed profile can collapse onto the button fill.

## 0.2.0

- Per-file conflict attribution (`both` / `local-only` / `remote-only` / …) and
  an expandable unified diff in the panel.
- Copy-ready install prompt for plugins that cannot be installed automatically.

## 0.1.0

- First working version: snapshot push/pull/apply over a self-hosted service,
  conflict refusal with confirmation, backup before write, `profile_sync` tool.
