# dsh-plugins

Monorepo for DeepSeek Harness plugins.

## Quick start

```bash
npm install          # install workspace dependencies
npm run build        # build every package
npm test             # test every package
```

## Layout

```
packages/
  plugin-core/       shared types + helpers (@dsh-plugins/core)
  example-plugin/    reference plugin implementation
scripts/
  new-plugin.mjs     scaffold a new plugin package
  clean.mjs          remove all build output
```

## Adding a plugin

```bash
npm run new-plugin -- <plugin-name>
```

This creates `packages/<plugin-name>` from the standard template, wires it
into the workspace, and builds it once to verify.

## Conventions

- Every package is private until you decide to publish.
- Package name: `@dsh-plugins/<plugin-name>`.
- Entry point: `src/index.ts`, exporting a `plugin` object with
  `activate()` / `deactivate()`.
- Tests live next to the code as `*.test.ts`.
