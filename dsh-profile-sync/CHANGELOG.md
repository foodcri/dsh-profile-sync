# Changelog

All notable changes to this plugin. Versions follow the `version` field in
`dsh-profile-sync/package.json`.

## 0.10.0 — 2026-12-20

UI capability and discoverability upgrade (feedback: the sidebar page had too few
functions, users did not know they needed the plugin page for the three-mode
choice, and the UI felt bare):

- **Persistent control-center dashboard** on the sidebar page (above the tabs,
  on every tab once status loads): eyebrow/title, current mode and connection
  summary, a prominent **三选一 / pick-a-mode** grid with descriptions and
  current marker, five live stat cards (plugins with auto/manual split, API-key
  refs, local backups, config snapshot size, data outside the snapshot), and
  five icon feature cards that jump to Sync, Export & import, Backups, Data
  inventory and Encrypted vault.
- **Three-mode selection directly in the sidebar**: clicking a mode card calls
  `settings` to switch mode (server mode as truth), resets to the appropriate
  default tab, and opens the connection editor for server modes. Users no longer
  need to know that the plugin settings page contains this choice. Failure
  feedback is shown in the dashboard.
- **Inline “Mode & connection” setup panel**: a header button opens the full
  connection UI inside the sidebar page — mode cards + deployment help, service
  URL, sync key/regenerate, device name, pairing copy/paste, Save/Test — reusing
  the same `SyncSettings` component as the plugin settings page via an
  `embedded` prop. It is an inline card (not an overlay), includes a Close
  button + Escape handling, and closing refreshes status/preview and resets the
  selected tab only when the mode actually changed. The plugin page still keeps
  only plugin settings and its “Open Profile sync page” shortcut.
- **Visual refresh**: gradient/rule dashboard card, rounded mode/feature cards
  with hover transitions, icon set (sync/export/backups/inventory/vault/setup
  and mode icons), tab icons, pill current-state chips, stat typography,
  container-query responsive layouts (5→2 stat columns, 3→1 mode cards, feature
  cards stack), reduced-motion respected, all colours via existing DSH theme
  aliases, no new dependency, no fixed overlays or DOM injection.
- i18n zh/en grew to 324 keys each (dashboard labels/descriptions); no old
  "below/下方" wording, no hex hardcodes, no fixed positioning.
- Tests: panel **206/206** (196 prior + 10 new H1–H10 checks for dashboard
  structure, stat/feature cards, inline setup fields, embedded current-mode
  selection, Escape/close returning to the page, feature-card navigation, and
  switching a fresh file-mode machine to self-hosted from the overview with
  server mode + form verified); e2e **125/125** unchanged.
- Includes the 0.9.1 DSH 0.3.x `connection.requestRejection` compatibility fix.
  No backend/route/protocol/settings changes beyond 0.9.1.

## 0.9.1 — 2026-12-20

Hotfix for "forbidden" on current DSH Desktop Hosts (0.3.x):

- **Cause**: the desktop panel route's trust check unconditionally called
  `connection.requestRejection(req)` whenever a `connection` service existed.
  DSH ≥ 0.2.2 replaced that method with WebServer admission Peers and the
  desktop `connection` service still exists but has no `requestRejection`;
  the call threw `TypeError`, was caught as "connection rejected", and returned
  `403 {ok:false,error:{code:'forbidden',message:'forbidden'}}` for every panel
  request — so status, push/pull, export/import and restore all failed.
- **Fix**: call `requestRejection` only when it is actually a function (old
  Hosts); on current DSH the existing Origin/Host allow-list guard plus the
  WebServer's authenticated route admission remain authoritative. No route,
  protocol, client UI or security-policy change.
- **Regression**: the e2e Host fixture now models DSH 0.3.x (`connection`
  service without `requestRejection`) for every route test; before the fix the
  whole panel suite would fail with 403. `node test/e2e.mjs` **125/125** and
  `node test/panel.mjs` **196/196** pass after the fix.
- **Upgrade**: pull/update to 0.9.1 and **restart DSH** (the Host module is
  loaded at startup). No keys, settings, backups or snapshots need to change.

## 0.9.0 — 2026-12-20

Sidebar UI refactor (from user request: daily use belongs in a dedicated
sidebar page; plugin-page settings stay plugin settings only):

- **Dedicated sidebar page**: `client.js` now registers `sidebar.panellist`
  (`id: 'dsh-profile-sync'`, order 5, localized `navLabel`, inline SVG icon) and
  the matching root `main` keyed slot (`key: 'dsh-profile-sync'`). Selecting the
  row opens a full-width task page with five tabs: **Sync** (state hero and
  primary action, diff/conflicts, missing plugins), **Export & import** (three
  tiers, file/paste import, risk confirmation, inventory), **Backups**
  (row-inline restore confirmation), **Inventory**, **Vault**.
- **Plugin settings only**: `plugins.bundle.config` detail renders only mode
  cards + deployment help, service URL, sync key (generate/regenerate one-time
  flow), device name, pairing copy/paste, Save/Test and an optional "Open
  Profile sync page" button (`ctx.layout.selectPanel('dsh-profile-sync')`, with
  a plain-text fallback when the layout service is unavailable). No status,
  diff, backups, export/import, inventory or vault controls remain there.
  `summary` view still returns the summary text.
- **Interaction logic**: state-driven primary action matrix
  (empty/remote-missing/local-ahead → push; remote-ahead/never-synced → apply;
  diverged → preview; in-sync → no primary CTA; remoteError/unconfigured →
  refresh guidance only), file mode defaults to Export & import, only the
  active tab renders, parent state keeps drafts/previews/confirmations across
  tab switches (no requests on tab change), local result/error feedback next to
  its task, single-flight busy, accessible tablist with Arrow/Home/End, focus
  restoration for actions whose trigger unmounts. i18n zh/en 289/289 keys,
  English UI has no Chinese remnants/old "below" wording.
- **Fixed from review**: settings mode display now uses the server
  `status.mode` as truth (stale localStorage only fallback and cleared on
  conflict); mode change requests happen before any local preference write and
  failures leave display/localStorage untouched; pairing preference is written
  only after success; first-load failure shows a short "state not read" badge
  and single alert instead of repeated "Checking…"; in-sync preview success no
  longer says to click preview; English local-install list uses localized
  parentheses.
- **Tests**: e2e **125/125**; panel **196/196** (multi-slot harness for
  `plugins.bundle.config`, `main`, `sidebar.panellist`; 170 prior panel behaviors
  re-targeted plus 26 U1–U5 regressions). Fixed pre-existing flaky vault tamper
  test (base64url tag last-character padding could leave bytes unchanged; now
  flips a decoded tag byte and ran 10/10 green). Dictionary keys 289/289 and
  literal keys 209 with no missing entries.
- **Docs**: README/GUIDE (en/zh) explain the sidebar page vs plugin settings
  split and update test counts; `docs/RELEASE-0.9.0.md` records release and
  manual-verification boundary. No Host API, route, worker protocol, state or
  snapshot schema changes; upgrading requires only restarting DSH.

Known boundary: real DSH Electron DOM/focus rings/280px sidebar/theme/narrow
screen and real clipboard/download were not manually walked; automated coverage
uses the real `client.js` with a fake React and fake host. All 0.7.2 / 0.8.0
real-machine disclosures still apply. P2/P3 from review (unmounted-trigger focus
paths beyond the fixed set, real locale runtime) remain backlog for 0.9.x.

## 0.8.0 — 2026-12-19

Mobility / “home, office, travel” feature pass (research: `docs/MOBILITY.zh-CN.md`):

- **“What travels” inventory (`status.inventory` + panel section)**: live
  counts and sizes of each tier's contents on this machine — full files/bytes,
  bundles, auto-installable vs manual dependencies with reasons, `apiKeyEnv`
  names, `!!js` occurrences; team/public contents; plus local-only data left
  behind: credentials (bytes/records/referenced keys), sessions, attachments,
  workspace index (projects/archived/pinned), rewind checkpoints, Mnemon
  memory/documents, schedules, storages. Names, counts and sizes only; never
  secret values, file contents or paths. Bounded recursive scan (20k files cap),
  read-only and works in file mode.
- **Optional encrypted API-key vault (panel-only)**: export API keys referenced
  by `apiKeyEnv` in `cordis.patch.yml` that are stored in the local credential
  file (`source: 'file'`) into a passphrase-encrypted file
  (`dsh-profile-sync-vault`, scrypt N=16384,r=8,p=1 + AES-256-GCM, random
  salt/IV, fixed AAD). Passphrase (>=8 chars) is never stored; env-only keys,
  unresolvable refs and all `records` (login/authorization) are excluded. The
  file never goes through the sync service or the agent tool. Import previews
  only names + existing conflicts; values never returned to the client;
  overwriting existing keys requires explicit `overwrite`; wrong passphrase or
  tampered ciphertext/tag is rejected as `vault-invalid`.
  New routes: `vault-export`, `vault-import`.
- Tests: e2e **125/125** (inventory counts/no-leak, vault crypto round-trip,
  wrong passphrase/tamper, preview, conflict overwrite, env-only skip/no refs),
  panel **27/27** (inventory section + vault export error/success/no plaintext).
- Docs: `docs/MOBILITY.zh-CN.md` (measured profile inventory and priority for
  hybrid workers), `docs/RELEASE-0.8.0.md`, README/GUIDE/SECURITY updates; the
  release notice now recommends 0.8.0.

Known boundary unchanged: sessions, attachments, workspaces, rewind checkpoints
and Mnemon memory are **not** synced automatically; the inventory lists their
sizes so the gap is visible. Local `link:`/pinned-git plugins remain manual.
Team tier keeps `package.json` dependency specs as written (including local
paths/git URLs) — use full/public when that matters.

## 0.7.2 — 2026-12-18

Round-3 convergence fixes:
- **Restore at the 20-backup cap**: pre-read the chosen backup into memory
  before creating the pre-restore backup; recovering the oldest entry no
  longer prunes the target first and returns 500. e2e covers the full-cap oldest
  restore plus illegal/missing ids with no side effects.
- **0.7.0 compatibility**: remote/local/last-sync comparisons now use per-file
  SHA-256 hashes (not the old whole-pack digest formula), so partial snapshots
  and old `state.json` records written by 0.7.0 converge to `in-sync` after
  apply. e2e adds an old-digest partial snapshot and an old single-file partial state.
- Agent tool `profile_sync` now accepts and forwards `expectedRemoteRevision`
  and `expectedLocalDigest` on `apply` (matching the panel route).
- Panel: backup rows no longer duplicate the relative time; `remoteError`
  shows a "Remote unreachable" badge instead of "No remote snapshot"; opening
  the Full-migration export confirmation clears the previous success message.
- Tests: the Worker concurrency e2e now uses a delayed fake KV (so it fails
  without the per-env handler cache); added `test/panel.mjs` (22 checks, loads
  the real `client.js` with a minimal fake React and drives loading locks,
  form-key test, refresh-once, local-ahead confirmation, push/apply, backup
  time, remote-missing, file-mode first screen/pairing and key lifecycle) and
  `npm test` / CI run both (e2e 110/110 + panel 22/22).
- Docs: README count 110, push-vs-apply backup wording in English READMEs,
  GUIDE.zh pairing/paste warning and `remote-missing`/unreachable badges, VPS
  reverse-proxy guidance (bind loopback behind Caddy/Nginx; firewall 8787 if
  direct), SECURITY exact-IP wording and a Workers cross-isolate lock
  limitation section, stale `.local` claim removed, SECURITY/reference comment
  resolved.

## 0.7.1 — 2026-12-18

Round-2 convergence fixes (three new P0s found by re-testing 0.7.0):
- **Remote missing**: new `remote-missing` state when local has a sync record
  but remote is empty (deleted, new key/address); push is enabled instead of
  `in-sync` disabling both buttons. Sync state is now bound to the namespace
  in `state.json` (legacy records without a namespace are accepted once).
- **Partial snapshots converge**: digests ignore absent files; sync state
  compares remote files against local content and the last per-file hashes
  instead of whole-pack digests, so a snapshot carrying fewer files no longer
  stays `remote-ahead` forever.
- **Preview → apply TOCTOU**: `expectedRemoteRevision` added to the apply route
  and sent by the panel (alongside `expectedLocalDigest`); stale previews return
  `stale-preview` and clear the old preview. The agent tool can pass them too.

Other fixes:
- Restore validates the backup id and existence (rejects `.`, `..`, missing)
  before backing up/pruning; restore no longer clears the new key; backups show
  relative time; panel list feedback anchored to the section that triggered it
  (settings/actions/backups/share) with old notice clearing; result block is
  placed next to the triggering area.
- `fileNote` is no longer rendered; file mode has a single hint + one actions
  pointer; public export/import skips `@deepseek-ai/*` built-in bundles and
  local selected bundles, marks non-registry entries name-only; `tier: team`
  envelopes carrying `cordis.patch.yml` are rejected as `bad-file`.
- Test connection accepts an unsaved form `syncKey` as well as the URL; empty
  URL in pairing copy gives a clear hint; copy failures on prompt/command show
  errors; `.md` download sends `text/markdown`; refresh button no longer fires
  two `/status` requests.
- Loading state (`status === null`) shows "Checking…" and disables
  generate/save/test/preview/push/apply; weak key/settings validation happens
  before any write and requires a credentials service (no partial saves).
- Worker entry caches the handler per `env` so the per-namespace write lock is
  shared across requests in an isolate (concurrency test with fake KV: one 200
  + one 409). Worker body limit counts UTF-8 bytes; local multi-byte body 413.
- IPv6 `[::1]` handled in Host/origin parsing, dev-server URL display and mode
  detection; `--host 0.0.0.0` added to README/GUIDE commands; English GUIDE
  updated for 0.7.1 (pairing/restore/risk ack/state table); SECURITY drops the
  dead email reference; locale zh no longer says "auto"; CHANGELOG claims made
  true (no fake fileNote/Worker/coverage claims).
- e2e: **106/106** (new: remote-missing, partial snapshot convergence, stale
  expectedRemoteRevision, Worker cache concurrency, team+patch rejection,
  built-in skip, IPv6 host/origin, restore '.'/missing no side effects).

## 0.7.0 — 2026-12-18

**Breaking:** file import accepts only the `dsh-profile-sync` envelope
(`format`, `version: 1`, `tier`), not bare `{snapshot}` objects; the broken
manual `namespaceOverride` field is removed (old settings are ignored).

Security and data-safety fixes (from the five-user UX review):
- `local-ahead`: applying a remote snapshot now requires confirmation, so local
  edits are never overwritten silently.
- `diverged`: push exposes a confirmation path after `remote-changed`; all
  client confirmations branch on error codes instead of Chinese substrings.
- Push confirmation text now describes what actually happens (remote is
  overwritten; local files stay; no local backup) and apply confirmation names
  the files it overwrites.
- Public list export keeps only package names and registry versions: non-registry
  (link/git/file) entries become name-only `version: null` with no path leak;
  team share strips device id/name by default and uses a neutral filename.
- Full migration file import requires `acknowledgeRisk` when the snapshot carries
  `cordis.patch.yml`; the panel explains the `!!js` / provider-replacement risk.
- Host allow-list now parses IPs exactly (`hostAllowed`), closing the
  `127.attacker.com` / `127.0.0.1.nip.io` / `*.local` prefix bypass; dsh-app
  origin is bound to a valid Host.
- Sync service serializes writes per namespace (local server real CAS; Worker
  best-effort within an isolate), history keys include the digest, conflict
  responses include current revision/digest/device, DELETE clears history.
- Envelope validation, known synced file names only, snapshot shape hardening;
  `expectedLocalDigest` TOCTOU checks on apply/import; request bodies limited to
  2 MiB consistently.
- `--host` support in `worker/dev-server.js` (LAN binds print a HTTPS warning);
  `wrangler.toml` is valid TOML (# comments); worker entry included in CI and
  package `files`.

UX fixes:
- File mode gets its own intro, hides server/account/status fields, shows a
  correct badge and no longer renders `fileNote`; mode picker marks the current
  and recommended option.
- Default export tier is Team share; Full migration requires a second
  confirmation; Public list offers readable Markdown copy/download.
- Keys: generation confirms before replacing an existing key, shows "saved
  immediately", keeps the new key visible across "Save settings", supports
  copy pairing info / paste pairing to fill URL+key+mode.
- Test connection uses the form URL, and distinguishes "reachable, no key",
  remote snapshot existing, and auth mismatch.
- Backups list + one-click restore (retention 20, pre-restore backup) in panel
  and `profile_sync` tool (`restore` + `backupId`); restore never uninstalls
  plugins and copies only the 3 synced files.
- `restartRequired` is real: installed plugins / changed `package.json` only,
  with a `restartReason`; no-change imports write nothing and don't ask restart.
- Sync state compares remote digest as well as revision; `in-sync` disables
  push/apply; state hint line explains the next step; refresh button added.
- Export/import preview shows impact summary and non-registry entries; team
  preview no longer shows local `cordis.patch.yml` as a remote deletion.

Tests: **90/90** end-to-end checks pass (red→green coverage for the P0s plus
backup restore, envelope rejection, host prefix bypass, weak-key atomicity).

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
