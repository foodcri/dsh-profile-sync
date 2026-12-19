# Security model

This plugin moves plain-text configuration between machines. That makes two
questions worth answering precisely: **what a snapshot can do to the machine
that applies it**, and **who can reach the local panel routes**.

## A snapshot is code, not data

`cordis.patch.yml` accepts `!!js` expressions, and the Loader evaluates them
when the profile starts. `pnpm-workspace.yaml` can carry `onlyBuiltDependencies`
entries, which pre-approve dependency install scripts.

So applying a snapshot from an untrusted source is equivalent to running that
person's code inside your DSH process on the next start.

Practical rules:

- Only `pull`/`apply` from a sync service and an account you control.
- Before importing a file a friend sent, either export with **Include provider
  settings** turned off (that drops `cordis.patch.yml`), or read the diff the
  panel shows before you confirm.
- The panel shows the full diff of every file it is about to overwrite, and
  writes a backup first. Read it — it is the only thing standing between you and
  someone else's `!!js`.

API keys are not in a snapshot: `cordis.patch.yml` stores `apiKeyEnv` references
and the values live in `~/.dsh/.credentials.yaml`, which is never synced.

## Local panel routes

The Host half registers `/profile-sync/api/*` on the DSH web server. Those routes
can read the current config and **write** it, so they are guarded in three ways:

1. `ctx.connection.requestRejection` — the shared connection trust check.
2. `Origin` must match `Host`, and `Host` must name a host this server is
   actually reachable as (loopback, a private LAN range, or the server's own
   advertised URL — parsed as exact IPv4/IPv6 addresses, not prefixes). This
   blocks both cross-site requests and DNS rebinding, where a public domain
   re-resolves to `127.0.0.1` and becomes same-origin with the page an attacker
   served.
3. `POST` bodies must be `application/json`. `text/plain` is a CORS "simple"
   content type: a cross-site request with it reaches the handler without a
   preflight, so the write would land even though the attacker cannot read the
   response.

Anything that fails gets `403`, and the reason is written to the DSH log.

## Sync service

- The namespace id is `sha256("dsh-profile-sync:v1:" + accountId + ":" + key)`,
  truncated to 40 hex characters. The server recomputes it from the bearer key
  on every request, so holding the namespace id alone grants nothing.
- The server stores snapshots, never the sync key. It has no configuration file
  and no secrets of its own.
- Keys are generated with 192 bits of entropy; the panel refuses anything
  shorter than 16 characters.
- Over plain HTTP the bearer key crosses the network in clear text. Use HTTPS
  for anything other than `localhost`, including a LAN box — put Caddy or Nginx
  in front, or keep it on loopback and use the file mode instead.

## What gets installed

`apply` installs missing profile dependencies through `pluginManager.installBundle`,
but only when the spec is a plain registry version. `link:` / `file:` names a
directory on the source machine, and a git URL, tarball or path would fetch and
build code from wherever the snapshot says — those are surfaced to the user as
manual steps instead of executed automatically.

Install-prompt text is generated from an untrusted snapshot and is meant to be
pasted into an AI conversation, so package names, specs and failure reasons are
sanitized before they reach it.

## Sync service concurrency limits

The Node server (`worker/dev-server.js`) serializes writes per namespace in
process. A Cloudflare Worker caches its handler per `env` object, so the lock
covers concurrent requests inside one isolate; Cloudflare KV has no
cross-isolate compare-and-set, so two isolates writing the same namespace at
the exact same time can both succeed (last write wins). For strict
serialization, use the Node server or ensure only one writer is active.

## Optional encrypted API-key vault (0.8.0)

The vault is a **manual file hand-off** and is never sent through the sync
service or exposed to the agent tool. Export reads only `apiKeyEnv` names from
`cordis.patch.yml` and resolves each one through the credentials service;
only values whose source is the local credential file (`source: 'file'`) are
included. Environment-only values and the `records` section of
`~/.dsh/.credentials.yaml` (login/authorization grants) are excluded.

- Key derivation: scrypt (`N=16384, r=8, p=1`, 16-byte random salt, 32-byte key).
- Cipher: AES-256-GCM with a 12-byte random IV, 16-byte auth tag and fixed AAD
  `dsh-profile-sync-vault:v1`. Wrong passphrase or modified ciphertext/tag is
  rejected.
- The passphrase (at least 8 characters) is never stored, logged or returned;
  the derived key exists only in memory during the request.
- Export/import responses never include key values; import preview returns only
  names and whether a key already exists. Writing a key that already exists
  requires explicit `overwrite`.
- Anyone holding the vault file and passphrase can recover the keys. Carry the
  file only over a trusted channel and choose a strong, unique passphrase; the
  vault does not protect against a compromised local machine or credential
  store.

## Reporting

Open a private security advisory on the repository. Please do not open a public
issue for a vulnerability.
