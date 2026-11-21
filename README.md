# dsh-plugin

DeepSeek Harness plugin workspace.

## Requirements

- Node.js 20 or newer
- npm

## Getting started

```bash
npm install        # install dev dependencies
npm run typecheck  # type-check only
npm run build      # compile src/ -> dist/
npm test           # run the test suite (node:test)
```

## Layout

```
src/
  index.ts         plugin entry: activate / deactivate
  index.test.ts    unit tests
dist/              build output (git-ignored)
```

## Writing the plugin

1. Edit `src/index.ts`.
2. Add tests next to the code as `*.test.ts`.
3. Run `npm run build` and `npm test` before committing.

## Status

Scaffold only - the plugin logic is still a stub.
