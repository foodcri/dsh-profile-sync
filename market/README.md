# Plugin index

`index.json` lists this repository's plugin for the DSH **Discover** tab. It
describes the plugin as a commit-pinned Git source, so nothing has to be
published to npm.

Add it once in DSH:

```
Plugins → Discover → Add index source
https://raw.githubusercontent.com/foodcri/dsh-profile-sync/main/market/index.json
```

## Regenerating

`index.json` is generated — do not hand-edit it.

```bash
node market/build-index.mjs           # rewrite it from package.json + git HEAD
node market/validate-index.mjs        # check the format rules
node market/build-index.mjs --check   # fail when it is stale (for CI)
```

Order matters, and it is the one thing that is easy to get wrong:

1. Bump `dsh-profile-sync/package.json`'s version and commit it.
2. Push that commit.
3. Run `node market/build-index.mjs` — it pins the new `HEAD`, which must already
   contain the version it writes.
4. Commit `market/index.json` and push.

A commit cannot name itself, which is why the index always trails the release by
one commit. Installing from the index checks out the pinned commit, so the
package it contains must match the listed version.

## What the entry pins

| Field | Value |
| --- | --- |
| `source.url` | `https://github.com/foodcri/dsh-profile-sync.git` |
| `source.commit` | the release commit, 40 hex characters |
| `source.path` | `dsh-profile-sync` |
| `icon` | raw URL of `icon.svg` at that same commit |
| `engines` | empty — every DSH version the plugin's APIs work on |

`validate-index.mjs` re-implements the published format-1 rules (localized `en`,
40-hex commit, exact SemVer, declared category ids). To also run DSH's own
validator, point it at the installed copy:

```bash
DSH_MARKET_INDEX_MODULE="<profile>/node_modules/@deepseek-ai/dsh-plugin-market-index/lib/index.js" \
  node market/validate-index.mjs
```
