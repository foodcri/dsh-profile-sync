# dsh-profile-sync

> **DeepSeek Harness 配置同步插件** — 在两台电脑之间同步 profile 配置（插件清单、`cordis.patch.yml`、provider 设置）。提供三种方式：① 导出/导入配置文件（不用服务器）② 自建同步服务（局域网 / 常开电脑）③ 托管服务（Cloudflare Workers / VPS + 域名）。
>
> 插件说明：[dsh-profile-sync/README.md](dsh-profile-sync/README.md) · 操作手册：[dsh-profile-sync/使用指南.md](dsh-profile-sync/使用指南.md)

仓库里还保留着早期的 TypeScript monorepo 脚手架（`packages/`、`scripts/`、CI），仅作参考，与插件本身无关：

## Monorepo scaffold (legacy)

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
