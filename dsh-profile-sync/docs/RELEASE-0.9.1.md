# 0.9.1 — 修复当前 DSH 上“无法读取同步状态：forbidden / 无法导出”

## 现象

在 DSH Desktop（Host 0.3.x）打开侧边栏「配置同步」后，页面显示：

- `无法读取同步状态：forbidden`
- 同步、导出/导入等所有操作都失败（它们共用同一条本机面板路由）。

用真实运行中的页面控制台确认：`GET dsh-app://app/profile-sync/api/status` 返回
`403 {"ok":false,"error":{"code":"forbidden","message":"forbidden"}}`，响应头
`cache-control: no-store`、`content-type: application/json`，是插件 Host 路由的
信任检查拒绝了请求，而不是远端同步服务或网络问题。

## 根因

`index.js` 的 `makeTrustCheck` 在发现 `connection` 服务存在时，无条件调用
`connection.requestRejection(req)`。DSH 从 0.2.2 起改用 WebServer 的 admission
Peer；当前 Host（0.3.x）仍提供 `connection` 对象，但已经没有
`requestRejection` 方法。调用抛出 `TypeError`，被 `catch` 当成
“connection rejected”，于是每个面板请求都得到 403 forbidden。

之前的 e2e 假 Host 的 `connection` 对象总是带 `requestRejection: () => undefined`，
没有模拟真实 0.3.x 的 service 形状，所以测试没有发现；这是测试夹具失真，不是
Desktop 浏览器或用户配置的问题。

## 修复（0.9.1）

- 只在 `typeof connection.requestRejection === 'function'` 时调用旧接口；
  当前 DSH 上跳过它，继续使用原有的 Origin/Host allow-list 守卫（以及
  WebServer 自身的已认证路由准入）。
- 未改变任何路由、协议、客户端 UI、设置或安全策略。
- e2e 假 Host 的 `connection` 改成当前 DSH 0.3.x 的真实形状（无
  `requestRejection`）供**所有路由测试**使用；修复前该夹具会让路由测试失败，
  修复后 `node test/e2e.mjs` **125/125**、`node test/panel.mjs` **196/196**。
- 顺带保留旧 Host 兼容：如果运行的是仍提供 `requestRejection` 的旧 DSH，
  仍会调用它。

## 升级方法

1. 更新到 0.9.1（本地目录/已链接的插件直接拉取仓库即可）。
2. **重启 DSH**（桌面版关闭后重新打开）——Host 半在启动时加载，仅刷新页面不会替换已加载的 Host 代码。
3. 打开侧边栏「配置同步」：状态应正常显示；如仍是 `forbidden`，确认重启后运行的是 0.9.1（或查看插件日志）。

不需要重新生成同步密钥、重新配对或改动 `state.json`/备份/远端快照。

## 验证边界

自动化已用真实 `client.js`（假 React）+ 真实 `index.js` / 本地服务 / 假 `connection` 形状覆盖；实际 DSH 页面在用户重启前仍运行旧 Host 模块，重启后请在侧边栏「配置同步」点一次刷新确认。真实 Cloudflare、真实凭据服务等 0.7.2/0.8.0 披露项仍适用。
