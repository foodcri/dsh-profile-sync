# dsh-profile-sync

[![CI](https://github.com/foodcri/dsh-profile-sync/actions/workflows/plugin-ci.yml/badge.svg)](https://github.com/foodcri/dsh-profile-sync/actions/workflows/plugin-ci.yml)

一个 **DeepSeek Harness** 插件：把 profile 的声明式配置在电脑之间搬来搬去。插件清单、
provider 设置和补丁层跟着你走，换一台电脑不用重配一遍。

> **当前推荐版本：0.9.1。** 升级后**重启 DSH**；不需要重新生成同步密钥或重新配置。日常使用在侧边栏**独立的「配置同步」页面**（同步 / 导出与导入 / 备份与回滚 / 数据清单 / 保险箱五个任务页）；插件页只保留同步方式、服务地址、密钥、设备名、配对等插件设置。详见[发布说明](dsh-profile-sync/docs/RELEASE-0.9.1.md)（0.9.1 修复当前 DSH 上读取状态/导出报 forbidden 的问题）。

[English](README.md) · [插件说明](dsh-profile-sync/README.zh-CN.md) · [操作手册](dsh-profile-sync/docs/GUIDE.zh-CN.md) · [安全模型](SECURITY.md)

## 同步哪三个文件

| 文件 | 内容 |
| --- | --- |
| `package.json` | 插件清单与依赖 |
| `cordis.patch.yml` | provider / 模型设置、各插件配置 |
| `pnpm-workspace.yaml` | 工作区设置、构建脚本白名单 |

会话记录、`~/.dsh/storages`、插件数据与附件不随配置快照同步。API Key 默认留在本机；0.8.0 可选「加密 API Key 保险箱」只把 `cordis.patch.yml` 里 `apiKeyEnv` 引用且保存在凭据文件的 API Key 加密成独立文件，从不经过同步服务。侧边栏「数据清单」页与 `status.inventory` 会列出每个档位实际带走的内容，以及留在本机的数据规模，避免把「完整配置迁移」误当成整机备份。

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

两种方式装完都重启 DSH。日常使用在侧边栏**「配置同步」独立页面**（五个任务页）；**插件**页里本插件的详情页只保留插件自身设置（同步方式、服务地址、密钥、设备名、配对）。

也可以从 git 装：

```bash
pnpm add "github:foodcri/dsh-profile-sync#path:dsh-profile-sync"
```

## 特点

- **侧边栏独立使用页（0.9.0）**：侧边栏「配置同步」打开全宽任务页，五个 tab——**同步**（按状态给主操作、差异/冲突、缺失插件）、**导出与导入**（三档、文件/粘贴导入、风险确认）、**备份与回滚**、**数据清单**（真正带走/留在本机）、**保险箱**（加密 API Key 交接）；切 tab 保留草稿/预览，插件设置页不再堆日常功能。
- **快照同步**：一个很小的自建 HTTP 服务，命名空间由「登录账号 + 同步密钥」派生，换账号或换密钥就是另一份数据。
- **逐文件冲突归因**：`两边都改` / `仅本地` / `仅远端` / `本地缺失` / `远端没有` / `一致`，每个差异都能展开统一的 diff。
- **不自动合并**：`cordis.patch.yml` 里有 `!!js` 表达式和注释，二选一比自动合并安全。应用远端/导入写入前会备份；推送本机只覆盖远端，不改本地也不生成本地备份。
- **三档导出**：**完整迁移**（三个文件全带，导入前会列出需要补的 `apiKeyEnv` 凭据清单）、**团队分享**（不带 `cordis.patch.yml`，队友保留自己的模型配置、API Key 和界面偏好）、**公开清单**（只有插件名和版本号，同时提供可导入 JSON 和可读 Markdown 清单；导入只为缺少的插件执行安装，不会用快照覆盖配置）。
- **装不上的插件自动提示**：registry 版本会通过插件管理器自动装；`link:` 目录、git 依赖等会生成一段可复制的安装提示词。
- **随身切换数据清单（0.8.0）**：面板和 `status.inventory` 实时列出三个档位实际带走的文件/大小/插件数/不可自动安装的依赖/`apiKeyEnv` 名称/`!!js` 数量，以及留在本机的凭据、会话、附件、工作区、回滚检查点、Mnemon 记忆与计划任务规模；只计名称与数量，不含密钥值或文件内容。
- **加密 API Key 保险箱（0.8.0，可选）**：把配置引用且保存在本机凭据文件里的 API Key 用口令在本机加密成独立文件（scrypt + AES-256-GCM），带到新电脑后先预览名称、确认后才写入；不经过同步服务、不保存口令、不导出环境变量里的 Key 或登录授权记录。因涉及密钥，只放在面板，不加入 Agent 工具。
- **备份与回滚**：每次应用/导入前备份 3 个配置文件（保留最近 20 份）；面板可列表查看并一键恢复（恢复前先备份当前状态，不会卸载已安装插件）；Agent 工具 `profile_sync` 同步提供 `restore`。
- **Agent 工具** `profile_sync`（`status` / `push` / `pull` / `apply` / `restore`），和面板调用的是同一套函数。
- **无构建步骤、无第三方依赖**：两端都是纯 ES 模块。

## 安全（一句话版）

快照是代码不是数据：`cordis.patch.yml` 支持 Loader 启动时求值的 `!!js` 表达式，
所以应用来路不明的快照等于运行对方的代码。面板永远先显示 diff、先备份；分享时可选
「团队分享」（不带补丁层）或「公开清单」（只有插件名和版本号）。API Key 默认留在 `~/.dsh/.credentials.yaml`，从不发送到同步服务；需要在新电脑少填一次时，可用 0.8.0 可选的加密保险箱生成独立文件自行携带（口令不落盘）。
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
