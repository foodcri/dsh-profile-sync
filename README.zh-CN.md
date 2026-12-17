# dsh-profile-sync

[![CI](https://github.com/foodcri/dsh-profile-sync/actions/workflows/plugin-ci.yml/badge.svg)](https://github.com/foodcri/dsh-profile-sync/actions/workflows/plugin-ci.yml)

一个 **DeepSeek Harness** 插件：把 profile 的声明式配置在电脑之间搬来搬去。插件清单、
provider 设置和补丁层跟着你走，换一台电脑不用重配一遍。

> **当前推荐版本：0.7.2。** 0.7.0 / 0.7.1 用户请升级并**重启 DSH**；不需要重新生成同步密钥或重新配置，已有 `state.json` 与备份兼容。修复内容与尚未做真机验证的项目见[发布说明](dsh-profile-sync/docs/RELEASE-0.7.2.md)。

[English](README.md) · [插件说明](dsh-profile-sync/README.zh-CN.md) · [操作手册](dsh-profile-sync/docs/GUIDE.zh-CN.md) · [安全模型](SECURITY.md)

## 同步哪三个文件

| 文件 | 内容 |
| --- | --- |
| `package.json` | 插件清单与依赖 |
| `cordis.patch.yml` | provider / 模型设置、各插件配置 |
| `pnpm-workspace.yaml` | 工作区设置、构建脚本白名单 |

会话记录、`~/.dsh/storages`、API Key 一律不同步。

## 三种方式（面板里三选一）

| 方式 | 需要什么 | 成本 | 适合 |
| --- | --- | --- | --- |
| **① 文件** | 什么都不用 | 0 元 | 偶尔搬一次、离线机器、分享给朋友 |
| **② 自建服务** | 一台常开的机器（NAS / 软路由 / 旧笔记本） | 0 元 | 两台常用机器，同一局域网 |
| **③ 托管服务** | Cloudflare Workers 或 VPS + 域名 | 域名约 ¥40/年 | 随时可达，不依赖任何一台机器开机 |

## 安装

**从 Discover 标签一键安装**（还能收到更新）：

```
插件 → Discover → Add index source
https://raw.githubusercontent.com/foodcri/dsh-profile-sync/main/market/index.json
```

索引把这个插件描述为**钉死提交的 Git 源**，所以不需要发布到 npm。有新版本时卡片上会出现 `Update`。

**从本地目录安装：**

```
插件 → Add plugin → 本地目录 → <dsh-profile-sync 目录>
```

两种方式装完都重启 DSH，面板在 **插件** 页里本插件的详情页。

也可以从 git 装：

```bash
pnpm add "github:foodcri/dsh-profile-sync#path:dsh-profile-sync"
```

## 特点

- **快照同步**：一个很小的自建 HTTP 服务，命名空间由「登录账号 + 同步密钥」派生，换账号或换密钥就是另一份数据。
- **逐文件冲突归因**：`两边都改` / `仅本地` / `仅远端` / `本地缺失` / `远端没有` / `一致`，每个差异都能展开统一的 diff。
- **不自动合并**：`cordis.patch.yml` 里有 `!!js` 表达式和注释，二选一比自动合并安全。应用远端/导入写入前会备份；推送本机只覆盖远端，不改本地也不生成本地备份。
- **三档导出**：**完整迁移**（三个文件全带，导入前会列出需要补的 `apiKeyEnv` 凭据清单）、**团队分享**（不带 `cordis.patch.yml`，队友保留自己的模型配置、API Key 和界面偏好）、**公开清单**（只有插件名和版本号，同时提供可导入 JSON 和可读 Markdown 清单；导入只为缺少的插件执行安装，不会用快照覆盖配置）。
- **装不上的插件自动提示**：registry 版本会通过插件管理器自动装；`link:` 目录、git 依赖等会生成一段可复制的安装提示词。
- **备份与回滚**：每次应用/导入前备份 3 个配置文件（保留最近 20 份）；面板可列表查看并一键恢复（恢复前先备份当前状态，不会卸载已安装插件）；Agent 工具 `profile_sync` 同步提供 `restore`。
- **Agent 工具** `profile_sync`（`status` / `push` / `pull` / `apply` / `restore`），和面板调用的是同一套函数。
- **无构建步骤、无第三方依赖**：两端都是纯 ES 模块。

## 安全（一句话版）

快照是代码不是数据：`cordis.patch.yml` 支持 Loader 启动时求值的 `!!js` 表达式，
所以应用来路不明的快照等于运行对方的代码。面板永远先显示 diff、先备份；分享时可选
「团队分享」（不带补丁层）或「公开清单」（只有插件名和版本号）。API Key 存在 `~/.dsh/.credentials.yaml`，不会离开本机。
本机面板写入接口有 CSRF 与 DNS rebinding 防护，细节见 [SECURITY.md](SECURITY.md)。

## 仓库结构

```
dsh-profile-sync/        插件本体（Host 半、浏览器半、同步服务、测试）
market/                  Discover 标签用的插件索引及其生成/校验脚本
packages/ scripts/       早期的 TypeScript monorepo 脚手架，仅作参考
```

## 开发

Node 20+，无需安装依赖：

```bash
cd dsh-profile-sync
node test/e2e.mjs
node worker/dev-server.js --port 8787 --data ./.dev-data
```

细节见 [CONTRIBUTING.md](CONTRIBUTING.md)。

## 许可

[MIT](LICENSE)
