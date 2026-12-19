# dsh-profile-sync

把一台电脑上的 DSH profile 同步到另一台电脑：插件清单、`cordis.patch.yml`（含模型/provider 设置）、`pnpm-workspace.yaml`。
存储在你自己的同步服务里，命名空间由 **登录的 DeepSeek 账号 + 同步密钥** 派生，所以换电脑登录同一账号就能取回同一份配置。

> **当前推荐版本：0.8.0** — 升级后重启 DSH；无需重新生成密钥或重新配置。新增「随身切换数据清单」和可选的「加密 API Key 保险箱」。详见[发布说明](docs/RELEASE-0.8.0.md)与[三地切换数据调研](docs/MOBILITY.zh-CN.md)。

- 同步范围：`package.json`、`cordis.patch.yml`、`pnpm-workspace.yaml`
- 不同步：会话记录、附件、`~/.dsh/storages` 里的插件数据、Mnemon 长期记忆；API Key 默认留在 `~/.dsh/.credentials.yaml`，不进同步服务（0.8.0 可选「加密 API Key 保险箱」生成独立加密文件，由你自己携带）
- 随身切换数据清单（0.8.0）：面板实时统计三个档位真正带走的文件/插件/凭据引用/`!!js`，以及留在本机的会话、附件、工作区、Mnemon 记忆规模——只显示名称与数量，详见[三地切换数据调研](docs/MOBILITY.zh-CN.md)
- 冲突策略：默认拒绝覆盖；两端都改过时必须显式确认；应用远端/导入前自动备份，推送只覆盖远端、不改本地也不生成本地备份
- 导出三档（默认 **团队分享**）：**完整迁移**（三个文件全带，导入需勾选 `!!js` 风险确认，并列出需要补的 `apiKeyEnv` 凭据）/ **团队分享**（不带 `cordis.patch.yml`，去掉设备名与设备 ID，不含 provider、界面与插件偏好设置）/ **公开清单**（只含插件名与 registry 版本、不含路径或设备信息，跳过内置 `@deepseek-ai/*` bundle；可导出可导入 JSON 或复制/下载可读 Markdown 清单）

## 三种使用方式（面板里三选一）

三种方式同步的是同一组文件，只是传输方式不同，随时可切换（偏好存在 `settings.json`，本地也记一份）。

| 方式 | 需要什么 | 成本 | 适合 |
| --- | --- | --- | --- |
| ① 文件方式 | 什么都不用 | 0 元 | 偶尔搬配置、分享给朋友；离线可用 |
| ② 自建服务 | 一台常开的电脑（NAS / 软路由 / 旧笔记本） | 0 元 | 两台机器经常往返；同一局域网最省事 |
| ③ 托管服务 | Cloudflare Workers 或 VPS + 域名 | 域名约 ¥40/年；VPS 另计 | 随时可达，不依赖任何一台机器开机 |

面板顶部是模式选择卡，选中后只显示该方式需要的输入和步骤（含可直接复制的命令）。


> 分步骤的操作手册（含要不要租服务器、公司电脑/家里电脑各自怎么点）见 [docs/GUIDE.zh-CN.md](docs/GUIDE.zh-CN.md)。
> English: [README.md](README.md) · [docs/GUIDE.md](docs/GUIDE.md)

## 组件

```
dsh-profile-sync/
  index.js        Host 半：快照构建、远端调用、应用/备份、装插件、注册工具和路由
  lib/core.js     纯函数：哈希、快照、差异、备份、应用
  client.js       浏览器半：插件页上的设置/状态面板（无构建步骤）
  worker/         同步服务
    src/handler.js  Cloudflare Worker 与本地 dev server 共用的请求处理
    src/index.js    Worker 入口（KV 绑定）
    dev-server.js   本地/自建 Node 服务（文件系统当 KV）
    wrangler.toml   部署配置
```

## 1. 部署同步服务

> 大陆网络注意：`*.workers.dev` 的默认域名在部分网络下不可直连。如果家里/公司访问不通，两个办法：
> ① 给 Worker 绑一个自己的域名（Cloudflare 自定义域通常比 workers.dev 稳）；
> ② 直接用下面的「自建」方式，把它跑在一台两台机器都能访问的机器上（家里 NAS / 小服务器 / 有公网 IP 的机器）。

### Cloudflare Workers

```bash
cd worker
npx wrangler login
npx wrangler kv namespace create DSH_PROFILE_SYNC   # 把返回的 id 填进 wrangler.toml
npx wrangler deploy
```

部署完成后得到一个 `https://dsh-profile-sync.<你的子域>.workers.dev`，填进插件面板的「服务地址」。

### 自建（任意能跑 Node 的机器）

```bash
node worker/dev-server.js --host 0.0.0.0 --port 8787 --data /var/lib/dsh-profile-sync
# 想让它开机自启就用 systemd / pm2 / nssm
```

服务没有配置文件、没有数据库迁移：所有状态都在 KV（或数据目录）里，键名不含明文密钥。

## 2. 配置插件

1. 打开侧边栏 **Plugins** → 找到 **配置同步** → 进入详情页。
2. 填「服务地址」。
3. 点「生成」得到一段同步密钥 —— **它只显示这一次**，复制下来，另一台电脑要填同一段。
4. 点「保存设置」，再点「测试连接」。

> 同步密钥存在 DSH 的凭据库里（`~/.dsh/.credentials.yaml` 的 record `dsh-profile-sync/sync-key`），
> 不进 `cordis.patch.yml`，也不会出现在任何日志或面板里。

## 3. 日常使用

面板上的四个操作，对应 Agent 工具 `profile_sync` 的四个 `action`：

| 操作 | 作用 | 写本地 | 写远端 |
| --- | --- | --- | --- |
| `status` / 状态 | 本地/远端摘要、同步状态 | 否 | 否 |
| `push` / 推送本机 | 上传本机快照 | 否 | 是 |
| `pull` / 预览远端 | 拉取并列出差异 | 否 | 否 |
| `apply` / 应用远端 | 写回本机 + 安装缺少的插件 | 是 | 否 |

也可以直接对 Agent 说：「把配置推送上去」「拉一下家里的配置」。

### 首次在两台机器之间同步

- 机器 A：生成密钥 → 保存 → 推送。
- 机器 B：填同样的服务地址 + 密钥 → 保存 → 预览 → 应用（第一次会要求确认，因为 B 从未同步过）。
  覆盖前会把 B 的 `package.json` / `cordis.patch.yml` / `pnpm-workspace.yaml` 备份到
  `~/.dsh/dsh-profile-sync/backups/<时间戳>/`。
- 应用后如果安装了新插件，需要重启 DSH 才会加载。

## 4. 状态与冲突

`state` 有七种：

| state | 含义 | 建议 |
| --- | --- | --- |
| `in-sync` | 本地与远端一致 | 不用操作 |
| `empty` | 本地无记录、远端无快照 | 推送 |
| `remote-missing` | 本地有同步记录，但远端没有快照（被删、换密钥或换地址） | 推送 |
| `never-synced` | 远端有快照，本机从未同步 | 预览后确认应用 |
| `local-ahead` | 本机改过，远端没变 | 推送 |
| `remote-ahead` | 远端改过，本机没变 | 应用 |
| `diverged` | 两端都改过 | 先预览，确认要哪边；确认后 `force` |

`diverged` 时插件不会自作主张合并：`cordis.patch.yml` 里可能有 `!!js` 表达式和别人写的注释，自动合并比覆盖更危险。
`cordis.patch.yml` 还可能在启动时被求值：**应用来路不明的快照等同于运行对方的代码**。完整迁移导入必须勾选风险确认；只导入自己的另一台电脑或完全信任的人给的文件。

### 面板里的差异与冲突

进入插件详情页后，如果状态是 `diverged` / `remote-ahead` / `never-synced`，面板会自动拉一次远端快照，把这些内容直接列出来：

- **逐文件归因**：`两边都改`（冲突）、`仅本地改`、`仅远端改`、`本地缺失`、`远端没有`；状态为 `never-synced`（没有共同祖先）时只标「有差异」。
- **可展开的差异**：点「看差异」展开统一 diff（`@@ -行,数 +行,数 @@`），方向是**本地 → 远端**，也就是「应用远端」会怎么改；单个文件最多 260 行，超出会截断并标注。
- **冲突横幅**：只要有 `两边都改` 的文件，顶部会红框列出文件名。

### 自动装不上时的安装提示词

预览或应用时，远端 `package.json` 里这台机器没有的依赖会被列在「需要手动安装的插件」：

- registry 依赖：自动调 `pluginManager.installBundle` 装；失败会记录原因。
- `link:` / `file:` 依赖：命名的是**另一台机器上的目录**，永远装不了，直接标成「本地目录」。
- 只要还有装不上的，面板就生成一段**安装提示词**（textarea 只读 + 「复制提示词」按钮），贴给任意会话里的 AI 即可，里面含每个插件的 `name@version`、失败原因和操作建议。

## 5. 安全模型

- 命名空间 `ns = sha256("dsh-profile-sync:v1:" + accountId + ":" + syncKey)[:40]`。
  服务端用请求里的 `account` 和 Bearer 密钥重算 `ns` 并比对：只知道 `ns` 拿不到数据。
- 服务端不保存密钥，只保存快照；快照内容就是你 profile 的配置，不含 API Key。
- 面板的路由校验 `connection.requestRejection`、`Origin`/`Host` 精确 IP 白名单（挡 DNS rebinding），并要求 POST 为 `application/json`（挡免预检 CSRF）。

## 6. 已知限制

- 不合并 `cordis.patch.yml`：冲突时二选一。
- 远端快照保留最近 20 个版本（`/v1/history` 可查），不做自动回滚。
- 依赖安装走 `pluginManager.installBundle`，需要 pnpm 和网络；失败的插件会列在结果里，不影响其余文件。
- 私有/本地目录安装的插件（`link:` / `file:`）在另一台机器上装不了，需要单独处理。
- 面板配色跟随主题 token：主按钮的文字用 `label-primary`、底色用 `bg-layer-2`，主色只做描边——某些壁纸/主题会把 `brand-primary` 和 `bg-base` 调成同一档浅色，若发现按钮文字看不清，先检查是不是主题改了这两个 token。

## 7. 在另一台电脑上安装本插件

这一步绕不过去（插件本身没法同步自己），但只做一次：

1. 把 `dsh-profile-sync` 整个目录拷到另一台电脑（U 盘 / 网盘都行）。
2. DSH → **Plugins** → **Add plugin** → 选本地目录，指向它。
3. 重启 DSH。
4. 打开「配置同步」，填**同一个**服务地址、**同一个**同步密钥。
5. 点「预览远端」→「应用远端」（第一次会要求确认）→ 按提示重启。

> 密钥只在生成时显示一次。重新生成 = 换命名空间 = 换了一份远端快照，旧快照不会自动迁移。

## 8. 排障

| 现象 | 原因 / 处理 |
| --- | --- |
| 面板里「连不上同步服务」 | 先浏览器打开 `<服务地址>/health`，应返回 `{"ok":true,...}` |
| 插件页没有面板、工具列表里也没有 `profile_sync` | 看 `~/.dsh/dsh-profile-sync/apply.log`：有 `apply: ok` 说明已激活，没有则说明 host 半没挂上（通常是重启后服务就绪顺序问题，v0.3.1 起用 `inject` 声明依赖，重启即恢复） |
| `401 unauthorized` / `namespace does not match this key` | 两台机器的同步密钥不一致 |
| 两台机器命名空间不同 | 确认都登录了同一个 DeepSeek 账号；未登录时用 `unbound` 命名空间 |
| 推送时要求确认 | 远端已有快照、本机从未同步或两端都改过；确认后会用本机配置覆盖远端（本机文件不变，也不生成本地备份） |
| 应用后插件没生效 | 重启 DSH |
| 直接 curl 面板接口返回 403 | 正常：面板路由只接受 DSH 页面同源请求 |

## 9. 验证记录

开发机实测（2026-12-18）：

- `node test/e2e.mjs` → 125/125 通过：推送/预览/确认/应用/备份回滚（列表、恢复、Agent 工具 restore、非法/不存在备份不产生副作用、20 份满额时恢复最旧备份）、local-ahead 与 diverged 防护、`remote-missing`（远端被删/换密钥后可推送）、部分快照收敛（含 0.7.0 旧 digest/旧 state 兼容）与 `expectedRemoteRevision` 过期拒绝、三档导出（默认团队分享、团队档去设备名/ID、伪造 team+patch 被拒、完整迁移风险确认、公开清单只留名称与 registry 版本且跳过内置 bundle）、`!!js` 明确确认、凭据清单、精确 IP Host 白名单（IPv4 前缀绕过与 IPv6 `[::1]`）、非合法封套拒绝、弱密钥/非法 URL 原子校验、Worker 入口缓存后并发 409、文件方式不探测远端、Desktop shell 来源放行；0.8.0 新增随身切换数据清单统计/不泄露值与路径、保险箱口令/加解密/篡改拒绝/预览/覆盖确认等用例。
- `node test/panel.mjs` → 27/27 通过：真实 `client.js` + 极简假 React 驱动面板，覆盖加载锁定、表单密钥测试连接、刷新单次且清旧结果、local-ahead 确认、push/apply、备份行时间、remote-missing 按钮状态、文件方式首屏/粘贴配对、密钥生成/保存不清空/复制配对/重生成确认、数据清单展示与保险箱导出（含短口令错误、清空口令、无明文泄露）。
- 真机：面板保存设置 → 生成密钥 → 测试连接 → 推送本机成功；快照含 3 个文件（`package.json` 1191B、`cordis.patch.yml` 19095B、`pnpm-workspace.yaml` 563B）、12 个依赖、18 个 bundle；应用前后本地 digest 完全一致。
- 面板在 DSH 插件详情页正常显示（用户确认）。
- 冲突视图真机验证：在测试后端里造了一次「远端多改一行」，面板把状态切到「远端有更新」、自动列出 `cordis.patch.yml` 标为「仅远端改」，「看差异」里显示 `+# …` 那一行（用户确认）；随后把远端快照还原，远端/本地/记录三方 digest 重新一致（`a761530b…`）。
- 0.2.1 修了一处配色 bug：主按钮（保存设置 / 应用远端 / 复制提示词）的文字色原本用了 `bg-base`（表面色），在用户的壁纸主题下与按钮底色重合导致文字不可见；改为 `label-primary` 文字 + `bg-layer-2` 底 + 主色描边。

未验证：第二台真机、Cloudflare 实际部署（需要你自己的账号）、深色/浅色主题细节、安装提示词区块的视觉效果（数据链路由 e2e 覆盖）。

