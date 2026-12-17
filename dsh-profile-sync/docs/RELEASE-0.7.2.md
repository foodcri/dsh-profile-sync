# dsh-profile-sync 0.7.2 发布说明

**当前推荐版本：0.7.2**（插件 commit `c7ef951`；market 索引随本次文档更新重新 pin）。
0.7.0 / 0.7.1 用户请升级到 0.7.2 并**重启 DSH**。不需要重新生成同步密钥、重新配对或重新配置；已有 `state.json`、备份与服务端快照兼容。

## 修复与变化（相对 0.7.1）

- **满 20 份备份时恢复最旧一份**：恢复前先把目标备份读入内存，再创建恢复前备份，不再因 prune 把目标删掉而返回 500；恢复后仍保留 20 份。
- **0.7.0 旧数据兼容**：远端/本地/上次同步比较改为逐文件 SHA-256；0.7.0 的旧 digest 部分快照与旧 `state.json` 应用后收敛为 `in-sync`，不再永久 `remote-ahead`。
- **Agent 工具**：`profile_sync` 的 `apply` 支持 `expectedRemoteRevision` / `expectedLocalDigest`，与面板路由一致。
- **面板**：备份行不再重复相对时间；远端连接失败显示「远端不可达」徽标；完整迁移导出确认清掉旧成功消息；导入遇到 stale-preview 清空预览；内置 `@deepseek-ai/*` 即使旧清单带版本也跳过；导入 stale 清 `importPreview`；`--data` 缺值报错；密钥提示“已有密钥请直接粘贴，不要点生成”。
- **测试**：e2e **110/110**；新增 `test/panel.mjs`（真实 `client.js` + 极简假 React）**22/22**；`npm test` 与 CI 同时运行两者；Worker 并发测试使用延迟假 KV，能真正抓住 per-env 缓存回归。
- **文档**：README 计数、push/apply 备份措辞、中文 GUIDE 配对与 `remote-missing`/不可达徽标、VPS 反代绑定/防火墙、SECURITY 精确 IP 与 Workers 跨 isolate 限制。

验证方式与证据：`node test/e2e.mjs`（110/110）、`node test/panel.mjs`（22/22）、`npm test`、9 个 JS 语法检查、`wrangler.toml` tomllib、`npm pack` 22 文件含 `worker/`、`market/validate-index.mjs` 通过。

## 必须披露：尚未完成的真机验证与规避法

1. **真实 DSH 壳渲染/锚点/剪贴板**：面板由 `client.js` + 假 React harness 验证（22 项 + 额外 70 项），未在真实 DSH Electron 页面逐项点击。若结果/确认框在视口外，滚动面板查看；剪贴板失败会显示红色错误，改用「导出配置文件」。
2. **真实 Cloudflare Workers**：Worker 入口按 `env` 缓存 handler 以串行同 isolate 写；Cloudflare KV 无跨 isolate CAS，不同 isolate/地域同时写同一命名空间可能 last-write-wins（SECURITY 已声明）。需要严格串行请用自建 Node 服务（`worker/dev-server.js`）或确保只有一个写入者。
3. **真实 0.7.0 → 0.7.2 升级与满额恢复**：升级前可保留 `~/.dsh/dsh-profile-sync/state.json` 与 `backups/` 副本；若旧部分快照仍显示 `remote-ahead`，点一次「推送本机」即可自愈；若仍在 0.7.1 且备份已满 20 份，恢复最旧一份前先手动复制该备份目录。
4. **真实 2–3 台电脑/局域网**：按 GUIDE 使用配对复制/粘贴；局域网自建需 `--host 0.0.0.0` 并放行防火墙 8787；跨网络用 Tailscale/ZeroTier 或 HTTPS 反代（反代时服务监听 `127.0.0.1`）。
5. **DSH patch 热加载**：应用后配置未生效时先重启 DSH；面板提示“需要重启”的判定基于已安装插件或 `package.json` 变化。
6. **Discover/市场/真实 profile bundles/大文件/路径/故障注入**：`market/validate-index.mjs` 只做本地格式与 pin 校验（真实 DSH 市场校验器未跑）；`market/build-index.mjs --check` 恒失败属已知 0.8 项；2 MiB 限制、多字节、剪贴板、下载与异常注入未在真机逐项验证。

## 已知非阻塞测试缺口（0.8 第一批）

- F1：panel 的“备份行时间不重复”断言只查 title span，恢复旧重复逻辑时仍能 22/22；运行时已由独立 UI 探针 70/70 验证正确。0.8 改为整行断言，并补 remoteError 徽标、导入 stale 清 preview、导出确认清旧消息等用例。
- 死代码 `core.restoreBackup` / `digestFromHashes` 清理或补单测；`SYNCED_FILES`/协议常量去重；`market --check` 修复并纳入 CI；`engines`；e2e 固定 `.test-work` 目录改用 `mkdtemp` 以避免并发碰撞。

## 0.8 排序建议

1. R-16 并发协议硬化（Durable Object/D1、幂等、冲突回执、真实 Cloudflare 验证、Origin 端口/协议）。
2. R-13 远端历史/恢复 + R-14 doctor。
3. 工程门与 F1–F8 小修（panel 断言、文档/死代码、market `--check`/CI/发布自动化、`engines`、共享协议模块、`node --test`、e2e 临时目录 `mkdtemp`）。
