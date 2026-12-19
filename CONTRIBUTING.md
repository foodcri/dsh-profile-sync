# Contributing

Thanks for taking a look. This repository ships one DSH plugin,
[`dsh-profile-sync`](dsh-profile-sync/), next to the original TypeScript
monorepo scaffold it started from. Only the plugin is actively developed.

## Layout

```
dsh-profile-sync/
  index.js             Host half: snapshot building, sync operations, routes, agent tool
  client.js            Browser half: the panel on the bundle page (no build step)
  lib/core.js          Pure functions: hashing, diff, validation — unit-testable
  worker/              Sync service: shared handler + Worker entry + Node dev server
  test/e2e.mjs         End-to-end checks, no test framework needed
  locale/ docs/ icon.svg
```

## Running the checks

Everything runs on plain Node 20+. There is no install step and no test runner
dependency.

```bash
cd dsh-profile-sync
node test/e2e.mjs          # 125 checks: sync, conflicts, export/import, security, inventory, vault, Worker concurrency
node test/panel.mjs        # 27 panel checks: real client.js + fake React, loading, confirmations, pairing, inventory/vault UI
node worker/dev-server.js --host 127.0.0.1 --port 8787 --data ./.dev-data   # local sync service
```

The end-to-end script spins the real handler up on a loopback port, loads the
real Host module with a fake Cordis context, and drives two virtual machines
through the whole flow — including the routes, which are exercised with crafted
headers to prove the CSRF and DNS-rebinding guards hold.

## Trying the plugin against a real DSH

1. `Plugins → Add plugin → local directory`, point at `dsh-profile-sync/`.
2. Restart DSH.
3. Open the bundle page; start the dev server above and set the service URL to
   `http://127.0.0.1:8787`.

The Host half writes `~/.dsh/dsh-profile-sync/apply.log` on every activation, so
a plugin that mounts but does nothing is diagnosable.

## Rules of the road

- **Keep `lib/core.js` dependency-free.** It is the part that can be unit tested
  without Cordis, DSH, or a network.
- **No build step in `client.js`.** The DSH module loader takes plain functions;
  adding a bundler would make the plugin unreadable to anyone debugging in the
  Web inspector.
- **A snapshot is untrusted.** Any new path that consumes snapshot content must
  assume it was written by someone hostile: validate names, cap sizes, never
  write outside `SYNCED_FILES`.
- **Never sync secrets.** `~/.dsh/.credentials.yaml`, session logs and plugin
  storage stay out of snapshots.
- **A write must be recoverable.** Anything that rewrites the profile backs it up
  first and reports where the backup went.

## Commits and versions

Conventional Commits style (`feat:`, `fix:`, `docs:`, `chore:`), scoped to the
plugin when it helps (`feat(dsh-profile-sync): ...`). Bump the version in
`dsh-profile-sync/package.json` for user-visible changes and add a
`CHANGELOG.md` entry.

## Releasing

The plugin is distributed as a directory or a git dependency, not from npm
(`dsh-profile-sync` is already taken there). To publish under a scope, flip
`private` to `false` in `dsh-profile-sync/package.json`, rename to
`@<your-scope>/dsh-profile-sync`, and `npm publish --access public`.
