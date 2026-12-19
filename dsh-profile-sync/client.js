/**
 * dsh-profile-sync — browser half.
 *
 * Two separate surfaces share this file:
 *   - `main` (key `dsh-profile-sync`) + `sidebar.panellist` (id `dsh-profile-sync`):
 *     the day-to-day "Profile sync" page. It covers status and next steps,
 *     differences/conflicts, missing plugins, export/import, backups, the data
 *     inventory and the encrypted API-key vault. It never renders service
 *     URL / sync key / device name / mode settings.
 *   - `plugins.bundle.config` (key `dsh-profile-sync`): the plugin's own
 *     settings only — sync mode, service URL, sync key, device name, pairing,
 *     save/test and the one-time new key block.
 *
 * Talks to the host only through the plugin's own /profile-sync routes and the
 * public slot / locale / layout services. No build step, no third-party deps.
 */
window.__ModuleLoader__.load({
  id: 'dsh-profile-sync',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    const PANEL_ID = 'dsh-profile-sync'
    const NS = 'profileSync'
    const MODE_STORAGE_KEY = 'dsh-profile-sync:mode'

    const dictionaries = {
      zh: {
        summary: '按 DeepSeek 账号同步插件和配置',
        title: '配置同步',
        navLabel: '配置同步',
        intro: '把这台电脑的 profile 配置（插件清单、cordis.patch.yml、provider 设置）同步到你的同步服务，另一台电脑登录同一个账号后即可取回。会话记录、插件数据和 API Key 不在同步范围内。',
        fileIntro: '文件方式：不连接服务器，也不需要登录账号。把配置导出成文件发给另一台电脑，在那台电脑导入即可。只包含 package.json、cordis.patch.yml、pnpm-workspace.yaml；会话记录、插件数据和 API Key 不在文件里。',
        modeSection: '同步方式（三选一）',
        modeHint: '三种方式同步的是同一组文件，只是传输方式不同，随时可以切换。不确定选哪个？只搬一次配置 → 文件方式。',
        recommended: '推荐第一次使用',
        currentBadge: '✓ 当前',
        modeFile: '① 文件方式',
        modeLan: '② 自建服务',
        modeManaged: '③ 托管服务',
        modeFileTag: '0 元 · 不用服务器',
        modeLanTag: '0 元 · 要一台常开电脑',
        modeManagedTag: '约 ¥40/年 · 随时可用',
        fileModeTag: '文件方式',
        fileGuide: '导出配置文件发给另一台电脑（或朋友），在那台电脑上导入。完全不需要服务器和域名，适合偶尔搬配置、分享给朋友。',
        lanGuide: '找一台常开的电脑（NAS、软路由、旧笔记本都行）跑一个小服务，两台电脑填同一个地址即可双向同步。',
        lanNote: '那台机器关机时同步不可用；同一局域网直接用内网 IP，跨网络需要 Tailscale / ZeroTier 这类虚拟局域网。HTTP 明文会暴露同步密钥，不可信网络请配 HTTPS。',
        managedGuide: '把服务部署到 Cloudflare Workers 或一台云服务器，再绑域名。好处是不用管哪台机器开着。',
        managedNote: '国内网络下 *.workers.dev 常被 DNS 污染，建议绑自己的域名；或者用国内轻量云 + HTTPS 反代。',
        modeCommands: '在那台机器上执行：',
        lanCommands: '# 1) 在一台常开的电脑上（装过 DSH 就有 Node）\nnode "<插件目录>/worker/dev-server.js" --host 0.0.0.0 --port 8787 --data "<数据目录>"\n\n# 2) 查这台机器的内网 IP\nWindows: ipconfig    macOS: ipconfig getifaddr en0    Linux: hostname -I\n\n# 3) 在「服务地址」填 http://<那个IP>:8787\n# 提示：HTTP 明文会暴露同步密钥，跨网络请配 HTTPS 或 Tailscale',
        managedCommands: '# Cloudflare Workers\ncd "<插件目录>/worker"\nnpx wrangler login\nnpx wrangler kv namespace create DSH_PROFILE_SYNC\n# 把返回的 id 填进 wrangler.toml\nnpx wrangler deploy\n# 再到 Cloudflare 后台绑一个自定义域名，例如 sync.example.com\n\n# 或者任意 VPS（自己加 HTTPS 反代）\nnode worker/dev-server.js --port 8787 --data /var/lib/dsh-profile-sync',
        copyCommand: '复制命令',
        commandCopied: '命令已复制',
        fileNote: '文件方式不连接服务器；导出与导入在侧边栏「配置同步」页的「导出与导入」标签页完成。',
        fileModeActions: '导出与导入在侧边栏「配置同步」页的「导出与导入」标签页完成。',
        serverSection: '同步服务',
        serverUrl: '服务地址',
        serverUrlHint: '例如 https://dsh-profile-sync.example.workers.dev',
        syncKey: '同步密钥',
        syncKeyHint: '两台电脑必须填同一个密钥；已有密钥请直接粘贴，不要点「生成」；生成后立即生效，只显示这一次',
        generate: '生成',
        regenerate: '重新生成',
        checking: '检查中…',
        checkingHint: '正在读取本地状态与远端信息…',
        remoteUnreachable: '远端不可达',
        keyReady: '新密钥已立即保存到本机凭据库（只显示这一次，请先复制）；如刚填了新的服务地址，再点「保存设置」。',
        keySaved: '密钥已保存（不显示）',
        keyCopy: '复制密钥',
        keyCopied: '密钥已复制',
        keyClose: '我已复制，关闭',
        pairingNeedUrl: '请先填写服务地址再复制配对信息。',
        pastedContent: '粘贴内容',
        directionHintImport: '差异方向：本地配置 → 导入文件（预览会写入什么）',
        pairingCopy: '复制配对信息',
        pairingCopied: '配对信息已复制（含密钥，请走可信渠道）',
        pairingPaste: '粘贴配对信息',
        pairingPasteHint: '把另一台电脑生成的配对文本粘贴到这里，自动填写地址、密钥与方式：',
        pairingApply: '读取并保存配对信息',
        pairingPasted: '已读取配对信息并保存设置。',
        pairingInvalid: '配对信息格式不对，需要包含 url= 和 key= 两行。',
        confirmRegenKey: '重新生成会替换现有密钥并切换到新的命名空间：旧远端快照不会迁移，其他电脑都需要改用新密钥。继续？',
        confirmRegenKeyButton: '确认重新生成',
        deviceName: '这台机器的名字',
        save: '保存设置',
        test: '测试连接',
        accountSection: '当前状态',
        account: '账号',
        accountAnon: '未登录（使用本地命名空间）',
        namespaceLabel: '命名空间',
        localLabel: '本地',
        remoteLabel: '远端',
        remoteEmpty: '远端还没有快照',
        files: '个文件',
        synced: '已同步',
        never: '从未同步',
        localAhead: '本地有改动',
        remoteAhead: '远端有更新',
        diverged: '两端都改过',
        remoteMissing: '远端没有快照',
        emptyState: '尚未同步',
        lastSync: '上次同步',
        profileLine: '当前 profile',
        refresh: '刷新',
        refreshHint: '手动刷新状态（远端不可达时会提示）',
        hintEmpty: '远端还没有快照 · 下一步：推送本机',
        hintNeverSynced: '这台电脑从未同步 · 下一步：先预览，再确认应用',
        hintLocalAhead: '本地有改动 · 下一步：推送本机（应用远端会先要求确认）',
        hintRemoteAhead: '远端有更新 · 下一步：应用远端（先自动备份）',
        hintDiverged: '两端都改过 · 先看差异，再选用本地还是远端',
        hintInSync: '本地与远端一致 · 无需操作',
        hintFile: '文件方式：选好档位导出，在另一台电脑导入即可。',
        hintRemoteError: '远端不可达 · 检查地址/网络后点刷新',
        hintRemoteEmpty: '远端没有快照（可能换了密钥或地址）· 确认后推送本机',
        hintRemoteMissing: '远端没有快照 · 下一步：推送本机',
        confirmSection: '确认',
        confirmPushBody: '远端已有一份快照（版本 {revision}）。继续会用本机配置覆盖远端；本机文件不会改动，也不会在本地生成备份。远端旧版本保留在服务端历史中（最近 20 版）。',
        confirmPushButton: '确认覆盖远端并推送',
        confirmApplyBody: '将用远端快照覆盖本机这 3 个文件（package.json / cordis.patch.yml / pnpm-workspace.yaml），先自动备份到 ~/.dsh/dsh-profile-sync/backups。会话记录、插件数据与 API Key 不在快照内。',
        confirmApplyLocalAhead: '本机有尚未同步的改动；应用远端会覆盖它们（会先自动备份）。只想上传本机请点「推送本机」。',
        confirmApplyRemoteAhead: '将用远端快照覆盖本机这 3 个文件（先自动备份）；本机没有未同步改动。',
        confirmApplyButton: '确认覆盖本地并应用',
        confirmExportBody: '完整迁移包含 cordis.patch.yml（可能含启动时执行的 !!js 表达式、手写密钥）以及设备名、profile 信息，只应发给你自己的另一台电脑。继续导出？',
        confirmExportButton: '确认导出完整迁移',
        cancel: '取消',
        actionsSection: '操作',
        push: '推送本机',
        preview: '预览远端',
        apply: '应用远端',
        pushHint: '把本机当前配置上传，覆盖远端快照（本机不变、无本地备份）',
        previewHint: '只读取远端并列出差异，不写本地',
        applyHint: '按远端快照写回本机，并安装缺少的插件（先自动备份）',
        busy: '处理中…',
        resultSection: '最近结果',
        notConfigured: '还没有配置同步服务。',
        saved: '设置已保存。',
        pushed: '已推送，远端版本 {revision}。',
        applied: '已应用远端版本 {revision}；备份在 {backup}。',
        previewReady: '远端版本 {revision}：{changed} 个文件内容不同，{added} 个文件本地缺失。',
        previewClean: '本地与远端一致，没有差异。',
        inSync: '本地与远端一致。',
        restart: '需要重启 DSH 才能让新装的插件生效。',
        restartPlugins: '已安装新插件，需要重启 DSH 后生效。',
        restartManifest: '插件清单/依赖已变化，需要重启 DSH 后生效。',
        restartConfig: '配置已写入；重启 DSH 后生效。',
        noChanges: '本地已是最新，没有写入文件。',
        installed: '已安装插件：{list}',
        failedBundles: '安装失败：{list}',
        diffSection: '差异与冲突',
        diffHint: '只列出有差异的文件；「两边都改」就是冲突，应用前请点开看清楚。',
        diffEmpty: '暂无差异。点「预览远端」查看与远端的差异。',
        diffEmptyNoRemote: '远端暂无快照，没有可对比的差异。',
        diffEmptyFile: '暂无差异（文件方式不连接远端）。',
        diffLoading: '正在对比…',
        showDiff: '看差异',
        hideDiff: '收起',
        sameFile: '一致',
        fileAdded: '本地缺失',
        fileRemoved: '远端没有',
        fileBoth: '两边都改',
        fileLocalOnly: '仅本地改',
        fileRemoteOnly: '仅远端改',
        fileUnknown: '有差异',
        directionHint: '差异方向：本地 → 远端（即「应用远端」会怎么改）',
        missingSection: '插件安装',
        missingHint: '标为「应用时自动安装」的插件会在应用或导入时尝试自动安装；标为「需手动安装」的，复制生成的安装提示词发给任意会话里的 AI 即可。',
        promptLabel: '安装提示词',
        copyPrompt: '复制提示词',
        promptCopied: '已复制提示词',
        localInstallTag: '本地目录',
        noMissing: '没有需要手动安装的插件。',
        conflictWarn: '本地和远端都改过这些文件，直接应用会丢掉本地改动：{list}',
        shareSection: '分享与导入',
        shareIntro: '导出分三档：完整迁移只给自己的另一台电脑，团队分享给队友，公开清单可公开发布。DSH 凭据库里的 API Key 都不会导出；写进 cordis.patch.yml 的手写密钥会随完整迁移外传。',
        exportTier: '导出内容',
        tierFull: '完整迁移',
        tierTeam: '团队分享',
        tierPublic: '公开清单',
        tierFullHint: '三个配置文件都带上（含 provider/模型设置、设备名、profile 名与本机配置）。只用于自己的另一台电脑，不要发给别人。',
        tierTeamHint: '插件清单 + 依赖 + pnpm 工作区，不带 cordis.patch.yml；默认去掉设备名与设备 ID，但仍含 profile 名和依赖里的本机路径。队友保留自己的模型配置、API Key 与界面偏好。',
        tierPublicHint: '只有插件名和 registry 版本号（非 registry 版本只保留名字，不带路径），不含配置、设备名或 profile 信息；可以导出 JSON 或复制可读 Markdown 清单。',
        exportFile: '导出配置文件',
        exportCopy: '复制配置内容',
        exportMarkdown: '复制可读清单',
        markdownCopied: '可读清单已复制到剪贴板。',
        downloadMarkdown: '下载可读清单 (.md)',
        markdownDownloaded: '已下载可读清单 {name}。',
        requiredEnvLine: '导入后请在「设置 → 模型」里补上这些凭据（API Key 不随文件走）：{list}',
        exportDone: '已导出 {name}（{tier}：{detail}）。',
        exportDetailFull: '{files} 个文件 · {bundles} 个插件',
        exportDetailTeam: '{files} 个文件（不含 cordis.patch.yml / 界面与插件偏好）· {bundles} 个插件',
        exportDetailPublic: '{bundles} 个插件，仅名称与 registry 版本',
        tierLabel: '内容等级',
        tierNameFull: '完整迁移',
        tierNameTeam: '团队分享',
        tierNamePublic: '公开清单',
        pluginListPreview: '公开插件清单（{count} 个插件）',
        pluginListHint: '导入公开清单不会用快照覆盖你的配置，只为清单里缺少的插件执行安装（插件安装会更新插件清单与依赖）。只导入你信任的清单。',
        importConfirmPlugins: '安装缺少的插件',
        importedPlugins: '已处理公开清单 {name}：安装 {count} 个插件（已先备份到 {backup}）。',
        importNoChangePlugins: '清单里的插件本机都已安装，无需导入。',
        importTeamHint: '这份文件是「团队分享」档：不含 cordis.patch.yml，你本地的该文件会保持不动。',
        importFullHint: '这是「完整迁移」档：会用对方的 cordis.patch.yml 替换你的模型/provider、插件设置与界面偏好。补丁文件可能包含启动时执行的 !!js 表达式；只导入你自己的另一台电脑或完全信任的人导出的文件。',
        riskAck: '我已了解风险：这份快照来自可信来源，且会替换本机的 provider/模型/插件设置',
        importSummary: '影响摘要：写入 {written} 个文件 · 保持 {kept} 个 · 需补 {keys} 项凭据 · 待装插件 {plugins} 个',
        importSummaryPlugins: '影响摘要：需处理 {plugins} 个插件（非 registry 版本不会自动安装）',
        exportCopied: '配置内容已复制到剪贴板。',
        importPick: '选择文件导入',
        importPaste: '粘贴内容导入',
        importPasteHint: '把朋友发来的配置内容粘贴到这里',
        importPastePlaceholder: '{"format":"dsh-profile-sync", ...}',
        importPreviewButton: '预览导入内容（尚未写入）',
        importPreviewTitle: '待导入：{name}',
        importFrom: '来源',
        importConfirm: '确认导入并写入',
        importCancel: '取消',
        importDone: '已导入 {name}；备份在 {backup}。',
        importIgnored: '已忽略不认识的字段：{list}',
        importNoChange: '本地已经是这份配置，无需导入。',
        importHint: '导入前会自动备份这 3 个配置文件到 ~/.dsh/dsh-profile-sync/backups；备份不含插件，恢复备份也不会卸载已安装插件。',
        backupsSection: '备份与回滚',
        backupsHint: '每次应用/导入前都会备份这 3 个配置文件（保留最近 20 份）。恢复前会先备份当前状态；备份不含插件，恢复也不会卸载插件。',
        backupEmpty: '还没有备份。',
        backupsLine: '{files} 个配置文件',
        restore: '恢复此备份',
        confirmRestore: '恢复这份备份会用备份里的配置文件覆盖当前配置（会先备份当前状态；已安装插件不会回滚）。继续？',
        confirmRestoreButton: '确认恢复备份',
        restored: '已恢复备份 {id}；恢复前状态已备份到 {backup}。',
        copyFailed: '复制失败，请检查剪贴板权限后重试。',
        inventorySection: '随身切换数据清单',
        inventoryHint: '按这台电脑的当前 profile 实时统计；只用于说明，不改变同步范围。',
        inventoryTiersTitle: '三个档位带走什么',
        inventoryEmpty: '暂无数据清单。',
        inventoryFull: '完整配置迁移（full）：{files} 个文件（{bytes}）· 插件 {bundles} 个（可自动装 {auto} / 需手动 {manual} / 内置 {builtin}）· API Key 引用 {keys} 项 · !!js {js} 处',
        inventoryTeam: '团队分享（team）：{files} 个文件（{bytes}）· 不含 cordis.patch.yml、provider 与插件设置 · 已剥离设备名/ID',
        inventoryPublic: '公开清单（public）：{plugins} 个插件（registry 版本 {registry} · 仅名称 {nonRegistry}）· 不含内置 bundle',
        inventoryPortable: '换机可移植性：依赖 {deps} 个，registry 版本可自动安装 {auto} 个；不会自动安装 {manual} 个',
        inventoryManual: '{name}（{reason}）',
        inventoryCredRefs: '配置中 apiKeyEnv 引用的凭据名：{list}',
        inventoryExcludedTitle: '不会随配置快照走的数据（本机现状）',
        inventoryExcludedHint: '配置快照（包括 full）不包含以下数据；需要时按各自方式单独携带。',
        inventoryExcludedCredentials: 'API Key / 登录凭据：配置引用 {refs} 项；凭据文件 {bytes}；授权记录 {records} 条 → 不在配置快照里；API Key 可到「保险箱」标签页用口令加密后带到新电脑',
        inventoryExcludedSessions: '会话历史：{files} 个文件（{bytes}）→ 不随配置同步；换机续聊需另外迁移会话目录',
        inventoryExcludedAttachments: '会话附件/图片：{files} 个文件（{bytes}）→ 不随配置同步',
        inventoryExcludedWorkspace: '工作区索引：{projects} 个项目 · 归档 {archived} · 置顶 {pinned}（{bytes}）→ 与本机绝对路径绑定，不同步',
        inventoryExcludedRewind: '回滚检查点：{files} 个文件（{bytes}）→ 本机历史，不同步',
        inventoryExcludedMemory: 'Mnemon 长期记忆与文档：{docs} 篇 · {files} 个文件（{bytes}）→ 不随本插件同步；用 Mnemon 自己的备份/Provider 迁移',
        inventoryExcludedSchedules: '计划任务：{tasks} 个（{bytes}）→ 多机同时同步会重复触发，当前不同步',
        inventoryExcludedStorages: '插件数据与本地存储：{files} 个文件（{bytes}）→ 设备本地数据，不同步',
        inventoryNoExcluded: '未发现额外本地数据。',
        portabilityReasonLocal: '本地 link/file 路径',
        portabilityReasonGit: 'git / URL 版本',
        portabilityReasonOther: '非标准 registry 版本',
        portabilityReasonInvalid: '包名不合法',
        vaultSection: '加密 API Key 保险箱（可选）',
        vaultHint: '只打包 cordis.patch.yml 里 apiKeyEnv 引用的 API Key，在本机用口令加密成独立文件；文件不经过同步服务，口令也不会保存。只通过可信渠道携带，导入时会先预览并要求确认。',
        vaultPassPlaceholder: '加密口令（至少 8 位，不保存）',
        vaultExport: '导出加密凭据文件',
        vaultImportPick: '选择加密凭据文件',
        vaultFileSelected: '已选择：{name}',
        vaultPreviewButton: '解密并预览要导入的 API Key',
        vaultPassWeak: '口令至少 8 个字符。',
        vaultPassRequired: '先输入口令，再解密预览。',
        vaultFileRequired: '先选择加密凭据文件。',
        vaultExported: '已导出 {count} 项 API Key 到加密文件 {name}。',
        vaultExportedSkipped: '以下引用没有保存在本机凭据库（来自环境变量或未设置），未包含：{list}',
        vaultPreviewText: '解密成功，共 {count} 项 API Key；值不会显示。确认后写入本机凭据库（同名项需要这次确认才会覆盖）：',
        vaultExisting: '本机已存在 → 将覆盖',
        vaultNew: '新导入',
        vaultConflicts: '同名且将被覆盖：{list}',
        vaultApplyButton: '确认导入 API Key',
        vaultImported: '已导入 API Key：新增 {imported} 项，覆盖 {overwritten} 项。',
        pluginListNonRegistry: '非 registry 版本，不自动安装',
        keyOnce: '新密钥（只显示这一次）：',
        copy: '复制',
        copied: '已复制',
        testOk: '连接正常。',
        testNoKey: '服务可达，但还没有设置同步密钥。',
        remoteExists: '远端已有快照',
        remoteNone: '远端没有快照',
        // ── new keys: sidebar page / split settings ──────────────────────────
        tabSync: '同步',
        tabShare: '导出与导入',
        tabBackups: '备份与回滚',
        tabInventory: '数据清单',
        tabVault: '保险箱',
        dashEyebrow: '随身工作台',
        dashTitle: '配置同步控制台',
        dashFileDesc: '文件方式：不需要服务器或账号；在「导出与导入」里选档位导出，另一台电脑导入即可。',
        dashNotConfigured: '还没有配置连接。请在页面上方的三选一卡片里选一种方式，填好服务地址和密钥并保存；也可以直接用零配置的文件方式。',
        dashServerDesc: '当前服务：{host}。可在页面上方的三选一卡片里切换方式，或修改服务地址、密钥与配对。',
        dashNoHost: '已选择服务方式，但还没有填写服务地址。',
        dashSetup: '使用方式与连接',
        dashSetupTitle: '使用方式与连接设置',
        dashSetupHint: '三选一：文件方式零配置；自建服务用自己的常开电脑；托管服务用云或域名。选好后按提示填写并保存；测试连接可确认是否可用。',
        dashClose: '关闭',
        dashCurrent: '当前使用',
        dashModeDescFile: '零配置 · 导出/导入文件，不联网',
        dashModeDescLan: '自己的常开电脑 / NAS，适合家里与公司内网',
        dashModeDescManaged: 'Cloudflare Workers 或 VPS + 域名，出门也能连',
        dashModeSwitched: '已切换到{mode}。',
        dashStatPlugins: '插件',
        dashStatPluginsSub: '{auto} 个可自动装 · {manual} 个需手动',
        dashStatKeys: 'API Key 引用',
        dashStatKeysSub: '仅名字；值可用保险箱带',
        dashStatBackups: '本地备份',
        dashStatBackupsSub: '最近 20 份可一键恢复',
        dashStatConfig: '配置快照',
        dashStatConfigSub: '3 个文件，不含密钥',
        dashStatLocal: '快照外数据',
        dashStatLocalSub: '会话 / 附件 / 记忆留在本机',
        dashFeatureSyncTitle: '同步与差异',
        dashFeatureSyncDesc: '看状态、推送、预览与应用；冲突和缺失插件都在这里。',
        dashFeatureShareTitle: '导出与导入',
        dashFeatureShareDesc: '三档分享、复制配置或导入朋友的文件。',
        dashFeatureBackupsTitle: '备份与回滚',
        dashFeatureBackupsDesc: '回到任意一份应用前状态。',
        dashFeatureInventoryTitle: '数据清单',
        dashFeatureInventoryDesc: '看清各档真正带走什么、本机留下什么。',
        dashFeatureVaultTitle: '加密保险箱',
        dashFeatureVaultDesc: '把配置引用的 API Key 加密带去新电脑。',
        statusDetails: '同步详情',
        modeBadgeLan: '自建服务',
        modeBadgeManaged: '托管服务',
        statusLoadFailed: '无法读取同步状态：{message}',
        statusUnavailable: '状态未读取',
        statusUnavailableHint: '请点右上角「刷新」重试。',
        notConfiguredBadge: '未配置',
        notConfiguredHint: '请到「配置同步」插件设置页填写服务地址与同步密钥，然后回到这里刷新。',
        goShare: '去导出与导入',
        settingsTitle: '同步设置',
        settingsGuide: '这里只配置同步方式与连接。日常同步、备份、导出导入、数据清单与保险箱请到侧边栏的「配置同步」页面。',
        settingsGuideNoLayout: '日常同步、备份、导出导入等操作，请在左侧边栏打开「配置同步」页面。',
        openSidebarPage: '打开配置同步页面',
        deploymentHelp: '部署 / 启动帮助',
        pairingSection: '配对另一台电脑',
        pairingHelp: '本机生成新密钥后可复制配对信息（含地址、密钥与方式）；在另一台电脑粘贴并保存即可。密钥只显示一次。',
        pairingNeedNewKey: '配对信息包含新密钥（只显示一次）。请先点「生成」或「重新生成」取得新密钥，再复制配对信息；重新生成会切换命名空间。',
        pairingPlaceholder: 'url=https://sync.example.com\nkey=…\nmode=managed',
        exportTitle: '导出配置',
        importTitle: '导入配置',
        importLead: '选择文件或粘贴内容；预览不会写入任何配置。',
        autoInstallTag: '应用时自动安装',
        manualInstallTag: '需手动安装',
        vaultExportTitle: '导出加密凭据',
        vaultImportTitle: '导入加密凭据',
        vaultExportPassLabel: '设置加密口令',
        vaultImportPassLabel: '输入解密口令',
        hostUnreachable: '无法连接本机 Host：{message}',
        requestFailedHttp: '请求失败（HTTP {status}）',
        noReadableContent: '没有可读清单内容。',
        localInstallEntry: '{name}（{tag}: {spec}）',
        listSeparator: '、',
      },
      en: {
        summary: 'Sync plugins and config through your DeepSeek account',
        title: 'Profile sync',
        navLabel: 'Profile sync',
        intro: 'Uploads this profile\'s declarative config (bundle list, cordis.patch.yml, provider settings) to your sync service, so another machine signed into the same account can pull it. Sessions, plugin data and API keys are not synced.',
        fileIntro: 'File mode: no server and no account login. Export the config to a file, send it to the other machine, and import it there. Only package.json, cordis.patch.yml and pnpm-workspace.yaml travel; sessions, plugin data and API keys stay out.',
        modeSection: 'Sync mode (pick one)',
        modeHint: 'All three move the same files; they differ only in how the bytes travel. Switch anytime. Moving config once? Pick File mode.',
        recommended: 'Recommended for first use',
        currentBadge: '✓ Current',
        modeFile: '① File',
        modeLan: '② Self-hosted',
        modeManaged: '③ Managed',
        modeFileTag: 'Free · no server',
        modeLanTag: 'Free · needs an always-on PC',
        modeManagedTag: '~$6/yr domain · always reachable',
        fileModeTag: 'File mode',
        fileGuide: 'Export a config file, send it to the other machine (or a friend), import it there. No server and no domain; best for occasional moves and sharing.',
        lanGuide: 'Run a small service on an always-on machine (NAS, router box, old laptop) and point both machines at it — two-way sync, no cost.',
        lanNote: 'Sync is unavailable while that machine is off. Same LAN: use the private IP. Across networks: Tailscale / ZeroTier. Plain HTTP exposes the sync key; use HTTPS on untrusted networks.',
        managedGuide: 'Deploy to Cloudflare Workers or a small VPS and bind a domain, so neither machine has to stay on.',
        managedNote: 'In mainland networks *.workers.dev is often DNS-poisoned; bind your own domain, or use a domestic VPS with HTTPS.',
        modeCommands: 'Run on that machine:',
        lanCommands: '# 1) on an always-on machine (DSH ships Node)\nnode "<plugin-dir>/worker/dev-server.js" --host 0.0.0.0 --port 8787 --data "<data-dir>"\n\n# 2) find this machine\'s private IP\nWindows: ipconfig    macOS: ipconfig getifaddr en0    Linux: hostname -I\n\n# 3) set "Service URL" to http://<that IP>:8787\n# Plain HTTP exposes the sync key; use HTTPS or Tailscale across untrusted networks',
        managedCommands: '# Cloudflare Workers\ncd "<plugin-dir>/worker"\nnpx wrangler login\nnpx wrangler kv namespace create DSH_PROFILE_SYNC\n# put the returned id into wrangler.toml\nnpx wrangler deploy\n# then bind a custom domain in the Cloudflare dashboard, e.g. sync.example.com\n\n# or any VPS (add your own HTTPS reverse proxy)\nnode worker/dev-server.js --port 8787 --data /var/lib/dsh-profile-sync',
        copyCommand: 'Copy commands',
        commandCopied: 'Commands copied',
        fileNote: 'File mode does not connect to a server: export and import live under Export & import on the Profile sync page in the sidebar.',
        fileModeActions: 'Export and import live under Export & import on the Profile sync page in the sidebar.',
        serverSection: 'Sync service',
        serverUrl: 'Service URL',
        serverUrlHint: 'e.g. https://dsh-profile-sync.example.workers.dev',
        syncKey: 'Sync key',
        syncKeyHint: 'Both machines need the same key; paste an existing key instead of clicking Generate; it takes effect immediately and is shown only once',
        generate: 'Generate',
        regenerate: 'Regenerate',
        checking: 'Checking…',
        checkingHint: 'Reading local state and remote status…',
        remoteUnreachable: 'Remote unreachable',
        keyReady: 'The new key is saved to this machine\'s credential store immediately (shown once — copy it first). If you just typed a new service URL, click Save as well.',
        keySaved: 'Key saved (hidden)',
        keyCopy: 'Copy key',
        keyCopied: 'Key copied',
        keyClose: 'I copied it, close',
        pairingNeedUrl: 'Fill in the Service URL before copying pairing info.',
        pastedContent: 'Pasted content',
        directionHintImport: 'Direction: local config → imported file (what the preview would write)',
        pairingCopy: 'Copy pairing info',
        pairingCopied: 'Pairing info copied (contains the key — send over a trusted channel)',
        pairingPaste: 'Paste pairing info',
        pairingPasteHint: 'Paste pairing text from the other machine to fill URL, key and mode:',
        pairingApply: 'Read and save pairing info',
        pairingPasted: 'Pairing info read and settings saved.',
        pairingInvalid: 'Invalid pairing info: expected url= and key= lines.',
        confirmRegenKey: 'Regenerating replaces the current key and switches to a new namespace: old remote snapshots will not migrate and other machines must use the new key. Continue?',
        confirmRegenKeyButton: 'Regenerate key',
        deviceName: 'This machine\'s name',
        save: 'Save',
        test: 'Test connection',
        accountSection: 'Current state',
        account: 'Account',
        accountAnon: 'Signed out (local namespace)',
        namespaceLabel: 'Namespace',
        localLabel: 'Local',
        remoteLabel: 'Remote',
        remoteEmpty: 'No snapshot yet',
        files: 'files',
        synced: 'In sync',
        never: 'Never synced',
        localAhead: 'Local changes',
        remoteAhead: 'Remote is newer',
        diverged: 'Both sides changed',
        remoteMissing: 'No remote snapshot',
        emptyState: 'Not synced yet',
        lastSync: 'Last sync',
        profileLine: 'Current profile',
        refresh: 'Refresh',
        refreshHint: 'Refresh status manually (reports when the remote is unreachable)',
        hintEmpty: 'No remote snapshot yet · next: Push this machine',
        hintNeverSynced: 'This machine never synced · next: Preview, then apply',
        hintLocalAhead: 'Local changes · next: Push this machine (Apply asks first)',
        hintRemoteAhead: 'Remote is newer · next: Apply remote (backup first)',
        hintDiverged: 'Both sides changed · review the diff, then choose local or remote',
        hintInSync: 'Local and remote match · no action needed',
        hintFile: 'File mode: choose a tier to export, then import on the other computer.',
        hintRemoteError: 'Remote unreachable · check URL/network and refresh',
        hintRemoteEmpty: 'No remote snapshot (maybe a new key or URL) · push when ready',
        hintRemoteMissing: 'No remote snapshot · next: Push this machine',
        confirmSection: 'Confirm',
        confirmPushBody: 'The remote already has a snapshot (revision {revision}). Continuing overwrites the remote with this machine\'s config; local files stay untouched and no local backup is made. Old remote versions remain in service history (last 20).',
        confirmPushButton: 'Overwrite remote and push',
        confirmApplyBody: 'This overwrites these 3 local files with the remote snapshot (backup first under ~/.dsh/dsh-profile-sync/backups): package.json / cordis.patch.yml / pnpm-workspace.yaml. Sessions, plugin data and API keys are not in the snapshot.',
        confirmApplyLocalAhead: 'This machine has unsynced changes; applying overwrites them (backup first). To upload this machine instead, click Push this machine.',
        confirmApplyRemoteAhead: 'This overwrites these 3 local files with the newer remote snapshot (backup first).',
        confirmApplyButton: 'Overwrite local and apply',
        confirmExportBody: 'Full migration includes cordis.patch.yml (may contain !!js expressions evaluated at startup and handwritten keys) plus device name and profile info. Only send it to your own other computer. Continue?',
        confirmExportButton: 'Export full migration',
        cancel: 'Cancel',
        actionsSection: 'Actions',
        push: 'Push this machine',
        preview: 'Preview remote',
        apply: 'Apply remote',
        pushHint: 'Uploads the current local config over the remote snapshot (local unchanged, no local backup)',
        previewHint: 'Reads the remote snapshot and lists the differences; writes nothing',
        applyHint: 'Writes the remote snapshot here and installs missing plugins (backup first)',
        busy: 'Working…',
        resultSection: 'Last result',
        notConfigured: 'No sync service configured yet.',
        saved: 'Settings saved.',
        pushed: 'Pushed as revision {revision}.',
        applied: 'Applied revision {revision}; backup at {backup}.',
        previewReady: 'Remote revision {revision}: {changed} file(s) differ, {added} missing locally.',
        previewClean: 'Local and remote match; nothing to apply.',
        inSync: 'Local and remote match.',
        restart: 'Restart DSH for newly installed plugins to take effect.',
        restartPlugins: 'New plugins installed — restart DSH to load them.',
        restartManifest: 'Plugin list/dependencies changed — restart DSH to apply.',
        restartConfig: 'Config written; restart DSH to apply.',
        noChanges: 'Already up to date; no files written.',
        installed: 'Installed: {list}',
        failedBundles: 'Failed: {list}',
        diffSection: 'Differences and conflicts',
        diffHint: 'Only files that differ are listed; "Both changed" is a conflict — open it before applying.',
        diffEmpty: 'No differences yet. Click Preview remote to compare.',
        diffEmptyNoRemote: 'No remote snapshot yet, so there is nothing to compare.',
        diffEmptyFile: 'No differences (file mode does not connect to a remote).',
        diffLoading: 'Comparing…',
        showDiff: 'Diff',
        hideDiff: 'Hide',
        sameFile: 'Same',
        fileAdded: 'Missing locally',
        fileRemoved: 'Not on remote',
        fileBoth: 'Both changed',
        fileLocalOnly: 'Local only',
        fileRemoteOnly: 'Remote only',
        fileUnknown: 'Differs',
        directionHint: 'Direction: local → remote (what "Apply remote" would write)',
        missingSection: 'Plugin installation',
        missingHint: 'Plugins marked "Installs on Apply" are installed when you apply or import. For "Manual install", copy the generated prompt and send it to any AI session.',
        promptLabel: 'Install prompt',
        copyPrompt: 'Copy prompt',
        promptCopied: 'Prompt copied',
        localInstallTag: 'local directory',
        noMissing: 'Nothing needs a manual install.',
        conflictWarn: 'Both sides changed these files; applying would drop the local edits: {list}',
        shareSection: 'Share and import',
        shareIntro: 'Three tiers: Full migration for your own other computer, Team share for teammates, Public list for posting. API keys in the DSH credential store are never exported; handwritten keys inside cordis.patch.yml travel with Full migration.',
        exportTier: 'What to export',
        tierFull: 'Full migration',
        tierTeam: 'Team share',
        tierPublic: 'Public list',
        tierFullHint: 'All three files, including provider/model settings, device name, profile name and machine config. Only for your own other computer — never send it to someone else.',
        tierTeamHint: 'Plugin list + dependencies + pnpm workspace without cordis.patch.yml; device name/id stripped by default, still includes profile name and local paths in dependencies. Teammates keep their own model setup, API keys and UI preferences.',
        tierPublicHint: 'Plugin names and registry versions only (non-registry plugins keep just the name, no paths), no config, device name or profile info. Export JSON or copy a readable Markdown list.',
        exportFile: 'Export config file',
        exportCopy: 'Copy config text',
        exportMarkdown: 'Copy readable list',
        markdownCopied: 'Readable list copied to clipboard.',
        downloadMarkdown: 'Download readable list (.md)',
        markdownDownloaded: 'Downloaded readable list {name}.',
        requiredEnvLine: 'After importing, add these credentials under Settings → Models (API keys never travel with the file): {list}',
        exportDone: 'Exported {name} ({tier}: {detail}).',
        exportDetailFull: '{files} files · {bundles} plugins',
        exportDetailTeam: '{files} files (no cordis.patch.yml / UI & plugin preferences) · {bundles} plugins',
        exportDetailPublic: '{bundles} plugins, names and registry versions only',
        tierLabel: 'Tier',
        tierNameFull: 'Full migration',
        tierNameTeam: 'Team share',
        tierNamePublic: 'Public list',
        pluginListPreview: 'Public plugin list ({count} plugins)',
        pluginListHint: 'Importing a public list never overwrites your config with a snapshot; it only installs the plugins missing there (plugin installation may update the plugin list and dependencies). Only import lists you trust.',
        importConfirmPlugins: 'Install missing plugins',
        importedPlugins: 'Processed public list {name}: {count} plugin(s) installed (backup at {backup}).',
        importNoChangePlugins: 'Every plugin in the list is already installed; nothing to do.',
        importTeamHint: 'This file is a Team share export: it has no cordis.patch.yml, so your local copy of that file stays untouched.',
        importFullHint: 'This is a Full migration export: it replaces your model/provider, plugin settings and UI preferences with the sender\'s cordis.patch.yml. The patch file may contain !!js expressions evaluated at startup; import only files from your own other computer or someone you fully trust.',
        riskAck: 'I understand the risk: this snapshot is from a trusted source and will replace local provider/model/plugin settings',
        importSummary: 'Impact: write {written} file(s) · keep {kept} · re-enter {keys} credential(s) · install {plugins} plugin(s)',
        importSummaryPlugins: 'Impact: {plugins} plugin(s) to handle (non-registry versions are not auto-installed)',
        exportCopied: 'Config text copied to clipboard.',
        importPick: 'Import from file',
        importPaste: 'Import by pasting',
        importPasteHint: 'Paste the config text a friend sent you',
        importPastePlaceholder: '{"format":"dsh-profile-sync", ...}',
        importPreviewButton: 'Preview import (not written yet)',
        importPreviewTitle: 'To import: {name}',
        importFrom: 'Source',
        importConfirm: 'Confirm and write',
        importCancel: 'Cancel',
        importDone: 'Imported {name}; backup at {backup}.',
        importIgnored: 'Ignored unknown fields: {list}',
        importNoChange: 'The local profile already matches this file.',
        importHint: 'A backup of the 3 config files is written to ~/.dsh/dsh-profile-sync/backups before importing; backups do not contain plugins, and restoring one does not uninstall plugins.',
        backupsSection: 'Backups and rollback',
        backupsHint: 'Every apply/import backs up the 3 config files first (last 20 kept). Restoring backs up the current state first; backups do not include plugins and restoring does not uninstall them.',
        backupEmpty: 'No backups yet.',
        backupsLine: '{files} config file(s)',
        restore: 'Restore this backup',
        confirmRestore: 'Restoring overwrites the current config with this backup (current state is backed up first; installed plugins are not rolled back). Continue?',
        confirmRestoreButton: 'Restore backup',
        restored: 'Restored backup {id}; pre-restore state backed up to {backup}.',
        copyFailed: 'Copy failed; check clipboard permissions and retry.',
        inventorySection: 'What travels (this profile)',
        inventoryHint: 'Live counts from this machine; informational only, it does not change sync scope.',
        inventoryTiersTitle: 'What each tier carries',
        inventoryEmpty: 'No data inventory yet.',
        inventoryFull: 'Full config migration (full): {files} files ({bytes}) · {bundles} plugins (auto {auto} / manual {manual} / builtin {builtin}) · {keys} API-key refs · {js} !!js expression(s)',
        inventoryTeam: 'Team share (team): {files} files ({bytes}) · no cordis.patch.yml, provider or plugin settings · device name/ID stripped',
        inventoryPublic: 'Public list (public): {plugins} plugins (registry versions {registry} · name-only {nonRegistry}) · built-in bundles excluded',
        inventoryPortable: 'Portability: {deps} dependencies; {auto} registry versions auto-install; {manual} cannot install automatically',
        inventoryManual: '{name} ({reason})',
        inventoryCredRefs: 'apiKeyEnv credential names referenced by config: {list}',
        inventoryExcludedTitle: 'Data that stays out of the config snapshot',
        inventoryExcludedHint: 'The config snapshot (even full) does not carry these. Use a dedicated path for each.',
        inventoryExcludedCredentials: 'API keys / credentials: {refs} referenced; credential file {bytes}; {records} records → not in config snapshots; carry API keys to the new computer in a passphrase-encrypted file from the Vault tab',
        inventoryExcludedSessions: 'Session history: {files} files ({bytes}) → not synced with config; carry the session directory separately to continue chats elsewhere',
        inventoryExcludedAttachments: 'Session attachments / images: {files} files ({bytes}) → not synced',
        inventoryExcludedWorkspace: 'Workspace index: {projects} projects · archived {archived} · pinned {pinned} ({bytes}) → tied to absolute paths; not synced',
        inventoryExcludedRewind: 'Rewind checkpoints: {files} files ({bytes}) → local history; not synced',
        inventoryExcludedMemory: 'Mnemon memory & documents: {docs} docs · {files} files ({bytes}) → not part of this plugin; migrate with Mnemon backup/Provider',
        inventoryExcludedSchedules: 'Scheduled tasks: {tasks} ({bytes}) → syncing would fire on multiple machines; not synced',
        inventoryExcludedStorages: 'Plugin data & local storage: {files} files ({bytes}) → machine-local; not synced',
        inventoryNoExcluded: 'No additional local data found.',
        portabilityReasonLocal: 'local link/file path',
        portabilityReasonGit: 'git / URL spec',
        portabilityReasonOther: 'non-standard registry spec',
        portabilityReasonInvalid: 'invalid package name',
        vaultSection: 'Encrypted API-key vault (optional)',
        vaultHint: 'Packs only API keys referenced by apiKeyEnv in cordis.patch.yml into a passphrase-encrypted file on this machine. The file never goes through the sync service and the passphrase is not stored. Carry it over a trusted channel; importing previews and asks for confirmation.',
        vaultPassPlaceholder: 'Vault passphrase (8+ chars, never stored)',
        vaultExport: 'Export encrypted vault file',
        vaultImportPick: 'Choose encrypted vault file',
        vaultFileSelected: 'Selected: {name}',
        vaultPreviewButton: 'Decrypt and preview keys',
        vaultPassWeak: 'Passphrase must be at least 8 characters.',
        vaultPassRequired: 'Enter the passphrase before decrypting.',
        vaultFileRequired: 'Choose an encrypted vault file first.',
        vaultExported: 'Exported {count} API key(s) to encrypted file {name}.',
        vaultExportedSkipped: 'Not included (not stored in the local credential file; env-provided or unset): {list}',
        vaultPreviewText: 'Decrypted {count} API key(s); values are never shown. Confirming writes them to the local credential store (existing names are overwritten only after this confirmation):',
        vaultExisting: 'exists here → will overwrite',
        vaultNew: 'new',
        vaultConflicts: 'Existing keys to be overwritten: {list}',
        vaultApplyButton: 'Import API keys',
        vaultImported: 'Imported API keys: {imported} new, {overwritten} overwritten.',
        pluginListNonRegistry: 'non-registry version, not auto-installed',
        keyOnce: 'New key (shown once):',
        copy: 'Copy',
        copied: 'Copied',
        testOk: 'Connection OK.',
        testNoKey: 'Service reachable, but no sync key is set yet.',
        remoteExists: 'Remote snapshot exists',
        remoteNone: 'No remote snapshot',
        // ── new keys: sidebar page / split settings ──────────────────────────
        tabSync: 'Sync',
        tabShare: 'Export & import',
        tabBackups: 'Backups & rollback',
        tabInventory: 'Data inventory',
        tabVault: 'Vault',
        dashEyebrow: 'Portable workspace',
        dashTitle: 'Profile sync control center',
        dashFileDesc: 'File mode: no server or account needed. Choose a tier in Export & import, export, then import on the other computer.',
        dashNotConfigured: 'No connection configured yet. Pick one of the three mode cards above, enter the service URL and key, and save — or use zero-setup File mode.',
        dashServerDesc: 'Current service: {host}. Pick a mode above to switch, or change the service URL, key and pairing.',
        dashNoHost: 'A service mode is selected, but no service URL is set yet.',
        dashSetup: 'Mode & connection',
        dashSetupTitle: 'Mode and connection',
        dashSetupHint: 'Choose one: File (zero setup), Self-hosted (your always-on computer), or Managed (cloud or domain). Fill in the fields and save; Test connection checks it.',
        dashClose: 'Close',
        dashCurrent: 'In use',
        dashModeDescFile: 'Zero setup · export/import files, no network',
        dashModeDescLan: 'Your own always-on PC / NAS for home and office LANs',
        dashModeDescManaged: 'Cloudflare Workers or a VPS + domain, reachable on trips',
        dashModeSwitched: 'Switched to {mode}.',
        dashStatPlugins: 'Plugins',
        dashStatPluginsSub: '{auto} auto-install · {manual} manual',
        dashStatKeys: 'API key refs',
        dashStatKeysSub: 'Names only; carry values with the vault',
        dashStatBackups: 'Local backups',
        dashStatBackupsSub: 'Last 20, one-click restore',
        dashStatConfig: 'Config snapshot',
        dashStatConfigSub: '3 files, no secrets',
        dashStatLocal: 'Outside the snapshot',
        dashStatLocalSub: 'Sessions / attachments / memory stay local',
        dashFeatureSyncTitle: 'Sync & diff',
        dashFeatureSyncDesc: 'Status, push, preview and apply; conflicts and missing plugins live here.',
        dashFeatureShareTitle: 'Export & import',
        dashFeatureShareDesc: 'Three tiers, copy config, or import a friend’s file.',
        dashFeatureBackupsTitle: 'Backups & rollback',
        dashFeatureBackupsDesc: 'Return to any pre-apply state.',
        dashFeatureInventoryTitle: 'Data inventory',
        dashFeatureInventoryDesc: 'See what each tier really carries and what stays local.',
        dashFeatureVaultTitle: 'Encrypted vault',
        dashFeatureVaultDesc: 'Carry API keys referenced by config to a new computer.',
        statusDetails: 'Sync details',
        modeBadgeLan: 'Self-hosted',
        modeBadgeManaged: 'Managed',
        statusLoadFailed: 'Could not load sync status: {message}',
        statusUnavailable: 'Status unavailable',
        statusUnavailableHint: 'Click Refresh at the top right to try again.',
        notConfiguredBadge: 'Not configured',
        notConfiguredHint: 'Enter the service URL and sync key in Profile sync\'s plugin settings, then refresh here.',
        goShare: 'Go to Export & import',
        settingsTitle: 'Sync settings',
        settingsGuide: 'Configure sync mode and connection here. Day-to-day sync, backups, export/import, data inventory and the vault live on the Profile sync page in the sidebar.',
        settingsGuideNoLayout: 'For day-to-day sync, backups, export/import and more, open Profile sync from the sidebar.',
        openSidebarPage: 'Open Profile sync page',
        deploymentHelp: 'Deployment help',
        pairingSection: 'Pair another computer',
        pairingHelp: 'After generating a new key here, copy the pairing info (URL, key, mode) and paste it on the other computer. The key is shown only once.',
        pairingNeedNewKey: 'Pairing info contains the new key, shown only once. Generate or regenerate a key first, then copy the pairing info; regenerating switches namespaces.',
        pairingPlaceholder: 'url=https://sync.example.com\nkey=…\nmode=managed',
        exportTitle: 'Export config',
        importTitle: 'Import config',
        importLead: 'Choose a file or paste its text; previewing writes nothing.',
        autoInstallTag: 'Installs on Apply',
        manualInstallTag: 'Manual install',
        vaultExportTitle: 'Export encrypted vault',
        vaultImportTitle: 'Import encrypted vault',
        vaultExportPassLabel: 'Encryption passphrase',
        vaultImportPassLabel: 'Decryption passphrase',
        hostUnreachable: 'Cannot reach the local DSH Host: {message}',
        requestFailedHttp: 'Request failed (HTTP {status})',
        noReadableContent: 'No readable list content was returned.',
        localInstallEntry: '{name} ({tag}: {spec})',
        listSeparator: ', ',
      },
    }

    const TABS = [
      ['sync', 'tabSync'],
      ['share', 'tabShare'],
      ['backups', 'tabBackups'],
      ['inventory', 'tabInventory'],
      ['vault', 'tabVault'],
    ]
    const MODES = [
      ['file', 'modeFile', 'modeFileTag'],
      ['lan', 'modeLan', 'modeLanTag'],
      ['managed', 'modeManaged', 'modeManagedTag'],
    ]
    const TIERS = [
      ['full', 'tierFull'],
      ['team', 'tierTeam'],
      ['public', 'tierPublic'],
    ]
    const AUTO_PREVIEW_STATES = ['local-ahead', 'remote-ahead', 'never-synced', 'diverged']
    const MONO_FONT = 'ui-monospace, SFMono-Regular, Menlo, monospace'

    // Component-local CSS: only .ps-* classes, only --dsw-alias-* tokens. Flow
    // layout is inline so the page degrades cleanly without this stylesheet;
    // the rules here add focus rings and the narrow-container touch sizing.
    const PS_CSS = [
      '.ps-ui{container-type:inline-size;--ps-control-h:32px;--ps-tab-h:36px;--ps-card-pad:16px}',
      '.ps-ui button:focus-visible,.ps-ui input:focus-visible,.ps-ui textarea:focus-visible,.ps-ui summary:focus-visible,.ps-ui [tabindex]:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}',
      '.ps-btn{transition:border-color 120ms ease,background-color 120ms ease}',
      '.ps-btn:hover:not(:disabled){border-color:var(--dsw-alias-brand-primary)}',
      '.ps-btn:disabled{opacity:.55;cursor:default}',
      '@media (prefers-reduced-motion:reduce){.ps-btn{transition:none}}',
      '@container (max-width:559px){.ps-inner{--ps-control-h:40px;--ps-tab-h:40px;--ps-card-pad:12px}.ps-inner .ps-action{flex:1 1 100%}}',
      '@container (max-width:559px){.ps-settings{--ps-control-h:40px;--ps-card-pad:12px}.ps-settings .ps-action{flex:1 1 100%}}',
      '.ps-dashboard{position:relative;display:flex;flex-direction:column;gap:14px;padding:20px;border:1px solid var(--dsw-alias-border-l1);border-radius:16px;background:linear-gradient(135deg,var(--dsw-alias-bg-layer-1) 0%,var(--dsw-alias-bg-layer-2) 58%,var(--dsw-alias-bg-layer-1) 100%);box-shadow:0 1px 2px rgba(0,0,0,.04);overflow:hidden;min-width:0}',
      '.ps-dashboard::before{content:"";position:absolute;left:0;right:0;top:0;height:3px;background:linear-gradient(90deg,var(--dsw-alias-brand-primary),transparent 68%);opacity:.85}',
      '.ps-dash-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;flex-wrap:wrap;min-width:0}',
      '.ps-eyebrow{font-size:10px;font-weight:700;letter-spacing:.1em;text-transform:uppercase;color:var(--dsw-alias-brand-primary);line-height:1.5}',
      '.ps-dash-title{margin:2px 0 0;font-size:21px;font-weight:650;line-height:1.35;letter-spacing:-.01em}',
      '.ps-dash-desc{margin:5px 0 0;font-size:12px;line-height:1.6;color:var(--dsw-alias-label-secondary);max-width:68ch;overflow-wrap:anywhere}',
      '.ps-dash-cta{flex:0 0 auto}',
      '.ps-mode-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;min-width:0}',
      '.ps-mode-option{appearance:none;box-sizing:border-box;display:flex;flex-direction:column;align-items:flex-start;justify-content:flex-start;gap:4px;min-width:0;min-height:86px;padding:12px 14px;border:1px solid var(--dsw-alias-border-l1);border-radius:12px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font:inherit;text-align:left;cursor:pointer;transition:border-color 120ms ease,transform 120ms ease,box-shadow 120ms ease}',
      '.ps-mode-option:hover:not(:disabled){border-color:var(--dsw-alias-brand-primary);transform:translateY(-1px);box-shadow:0 4px 12px rgba(0,0,0,.07)}',
      '.ps-mode-option.is-current{border-color:var(--dsw-alias-brand-primary);box-shadow:inset 0 0 0 1px var(--dsw-alias-brand-primary);background:var(--dsw-alias-bg-layer-1)}',
      '.ps-mode-option:disabled{opacity:.55;cursor:default}',
      '.ps-mode-head{display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;min-width:0}',
      '.ps-mode-title{font-size:13px;font-weight:650;line-height:1.5;overflow-wrap:anywhere}',
      '.ps-mode-desc{font-size:11px;line-height:1.5;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}',
      '.ps-current-chip{flex:0 0 auto;font-size:10px;line-height:1.5;padding:1px 7px;border-radius:999px;color:var(--dsw-alias-brand-primary);border:1px solid currentColor}',
      '.ps-stat-grid{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:10px;min-width:0}',
      '.ps-stat{display:flex;flex-direction:column;gap:3px;min-width:0;padding:12px 13px;border:1px solid var(--dsw-alias-border-l1);border-radius:12px;background:var(--dsw-alias-bg-layer-1)}',
      '.ps-stat-value{font-size:21px;font-weight:650;line-height:1.25;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}',
      '.ps-stat-label{font-size:11px;color:var(--dsw-alias-label-secondary);line-height:1.4}',
      '.ps-stat-sub{font-size:10px;line-height:1.45;color:var(--dsw-alias-label-tertiary);overflow-wrap:anywhere}',
      '.ps-feature-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,188px),1fr));gap:10px;min-width:0}',
      '.ps-feature{appearance:none;box-sizing:border-box;display:flex;flex-direction:column;align-items:flex-start;justify-content:flex-start;gap:4px;min-width:0;padding:12px 14px;border:1px solid var(--dsw-alias-border-l1);border-radius:12px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font:inherit;text-align:left;cursor:pointer;transition:border-color 120ms ease,transform 120ms ease,box-shadow 120ms ease}',
      '.ps-feature:hover:not(:disabled){border-color:var(--dsw-alias-brand-primary);transform:translateY(-1px);box-shadow:0 4px 12px rgba(0,0,0,.07)}',
      '.ps-feature:disabled{opacity:.55;cursor:default}',
      '.ps-feature-head{display:flex;align-items:center;gap:8px;width:100%;min-width:0}',
      '.ps-feature-title{font-size:12px;font-weight:650;line-height:1.5}',
      '.ps-feature-desc{font-size:11px;line-height:1.5;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}',
      '.ps-setup-panel{box-sizing:border-box;width:100%;display:flex;flex-direction:column;gap:14px;padding:18px;border:1px solid var(--dsw-alias-brand-primary);border-radius:16px;background:var(--dsw-alias-bg-layer-1);box-shadow:0 6px 24px rgba(0,0,0,.08)}',
      '.ps-setup-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;min-width:0}',
      '.ps-setup-head h2{margin:0;font-size:18px;font-weight:650;line-height:1.4}',
      '.ps-setup-head p{margin:4px 0 0;font-size:12px;line-height:1.6;color:var(--dsw-alias-label-secondary);max-width:72ch;overflow-wrap:anywhere}',
      '.ps-tab{display:inline-flex;align-items:center;gap:6px}',
      '@container (max-width:800px){.ps-stat-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.ps-feature-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}',
      '@container (max-width:600px){.ps-mode-grid{grid-template-columns:1fr}.ps-feature-grid{grid-template-columns:1fr}.ps-dashboard{padding:14px;border-radius:14px}.ps-dash-head{align-items:stretch}.ps-dash-cta{width:100%}.ps-setup-panel{padding:14px;border-radius:14px}}',
      '@media (prefers-reduced-motion:reduce){.ps-mode-option,.ps-feature{transition:none}}',
    ].join('\n')

    const buttonBase = {
      boxSizing: 'border-box',
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      gap: '6px',
      minHeight: 'var(--ps-control-h, 32px)',
      padding: '4px 12px',
      margin: 0,
      fontSize: '12px',
      lineHeight: 1.4,
      fontWeight: 500,
      color: 'var(--dsw-alias-label-primary)',
      background: 'var(--dsw-alias-bg-layer-2)',
      border: '1px solid var(--dsw-alias-border-l1)',
      borderRadius: '6px',
      cursor: 'pointer',
      textAlign: 'center',
      whiteSpace: 'normal',
      overflowWrap: 'anywhere',
      maxWidth: '100%',
    }

    const feedbackBase = {
      boxSizing: 'border-box',
      minWidth: 0,
      margin: 0,
      padding: '8px 10px',
      borderRadius: '8px',
      border: '1px solid var(--dsw-alias-border-l1)',
      fontSize: '12px',
      lineHeight: 1.6,
      whiteSpace: 'pre-wrap',
      overflowWrap: 'anywhere',
    }

    const styles = {
      // Main page root: fills the main column, the only vertical scroll container.
      page: {
        boxSizing: 'border-box',
        width: '100%',
        minWidth: 0,
        height: '100%',
        minHeight: 0,
        display: 'flex',
        flexDirection: 'column',
        overflowY: 'auto',
        overflowX: 'hidden',
        containerType: 'inline-size',
        padding: 'calc(24px + var(--dsh-frame-top-clearance, 0px)) clamp(16px, 3vw, 32px) 32px',
        color: 'var(--dsw-alias-label-primary)',
      },
      pageInner: {
        width: '100%',
        maxWidth: '1120px',
        margin: '0 auto',
        display: 'flex',
        flexDirection: 'column',
        gap: '20px',
        minWidth: 0,
      },
      settingsRoot: {
        boxSizing: 'border-box',
        width: '100%',
        maxWidth: '100%',
        minWidth: 0,
        display: 'flex',
        flexDirection: 'column',
        color: 'var(--dsw-alias-label-primary)',
        containerType: 'inline-size',
      },
      settingsInner: {
        display: 'flex',
        flexDirection: 'column',
        gap: '16px',
        width: '100%',
        minWidth: 0,
        maxWidth: '100%',
        boxSizing: 'border-box',
      },
      header: { display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '8px 12px', minWidth: 0 },
      pageTitle: {
        display: 'flex',
        alignItems: 'center',
        gap: '8px',
        margin: 0,
        fontSize: '20px',
        fontWeight: 600,
        lineHeight: 1.3,
        minWidth: 0,
      },
      settingsTitle: { margin: 0, fontSize: '15px', fontWeight: 600, lineHeight: 1.4 },
      card: {
        boxSizing: 'border-box',
        minWidth: 0,
        border: '1px solid var(--dsw-alias-border-l1)',
        borderRadius: '10px',
        background: 'var(--dsw-alias-bg-layer-1)',
        padding: 'var(--ps-card-pad, 16px)',
        display: 'flex',
        flexDirection: 'column',
        gap: '10px',
      },
      subCard: {
        boxSizing: 'border-box',
        minWidth: 0,
        border: '1px solid var(--dsw-alias-border-l1)',
        borderRadius: '8px',
        background: 'var(--dsw-alias-bg-layer-2)',
        padding: '12px',
        display: 'flex',
        flexDirection: 'column',
        gap: '8px',
      },
      callout: {
        boxSizing: 'border-box',
        minWidth: 0,
        display: 'flex',
        flexDirection: 'column',
        gap: '8px',
        padding: '10px 12px',
        border: '1px dashed var(--dsw-alias-border-l1)',
        borderRadius: '8px',
        background: 'var(--dsw-alias-bg-layer-2)',
      },
      sectionTitle: { margin: 0, fontSize: '15px', fontWeight: 600, lineHeight: 1.4, overflowWrap: 'anywhere' },
      subTitle: { margin: 0, fontSize: '13px', fontWeight: 600, lineHeight: 1.5, overflowWrap: 'anywhere' },
      miniTitle: { margin: 0, fontSize: '12px', fontWeight: 600, lineHeight: 1.5, overflowWrap: 'anywhere' },
      body: {
        margin: 0,
        fontSize: '13px',
        lineHeight: 1.6,
        color: 'var(--dsw-alias-label-primary)',
        overflowWrap: 'anywhere',
      },
      hintText: {
        margin: 0,
        fontSize: '12px',
        lineHeight: 1.6,
        color: 'var(--dsw-alias-label-secondary)',
        overflowWrap: 'anywhere',
      },
      label: { fontSize: '12px', lineHeight: 1.5, color: 'var(--dsw-alias-label-secondary)', overflowWrap: 'anywhere' },
      field: { display: 'flex', flexDirection: 'column', gap: '4px', minWidth: 0 },
      row: { display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '8px', minWidth: 0 },
      stack: { display: 'flex', flexDirection: 'column', gap: '12px', minWidth: 0 },
      panel: { display: 'flex', flexDirection: 'column', gap: '16px', minWidth: 0, outlineOffset: '4px' },
      tablist: {
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: '6px',
        paddingBottom: '8px',
        borderBottom: '1px solid var(--dsw-alias-border-l1)',
        minWidth: 0,
      },
      gridFields: {
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))',
        gap: '10px',
        minWidth: 0,
      },
      gridCards: {
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 360px), 1fr))',
        gap: '16px',
        alignItems: 'start',
        minWidth: 0,
      },
      gridTiers: {
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))',
        gap: '10px',
        minWidth: 0,
      },
      modeRow: { display: 'flex', flexWrap: 'wrap', gap: '8px', minWidth: 0 },
      modeIdle: {
        ...buttonBase,
        flex: '1 1 160px',
        minWidth: 0,
        flexDirection: 'column',
        alignItems: 'flex-start',
        justifyContent: 'flex-start',
        gap: '2px',
        padding: '10px 12px',
        textAlign: 'left',
        fontWeight: 400,
      },
      modeActive: {
        ...buttonBase,
        flex: '1 1 160px',
        minWidth: 0,
        flexDirection: 'column',
        alignItems: 'flex-start',
        justifyContent: 'flex-start',
        gap: '2px',
        padding: '10px 12px',
        textAlign: 'left',
        fontWeight: 400,
        background: 'var(--dsw-alias-bg-layer-1)',
        border: '1px solid var(--dsw-alias-brand-primary)',
        boxShadow: 'inset 0 0 0 1px var(--dsw-alias-brand-primary)',
      },
      modeLabel: { fontSize: '12px', fontWeight: 600, lineHeight: 1.5, overflowWrap: 'anywhere' },
      modeTag: { fontSize: '10px', lineHeight: 1.5, color: 'var(--dsw-alias-label-tertiary)', overflowWrap: 'anywhere' },
      button: buttonBase,
      primary: { ...buttonBase, border: '1px solid var(--dsw-alias-brand-primary)', fontWeight: 600 },
      danger: {
        ...buttonBase,
        color: 'var(--dsw-alias-state-error-primary)',
        border: '1px solid var(--dsw-alias-state-error-primary)',
        fontWeight: 600,
      },
      tierIdle: { ...buttonBase, padding: '6px 12px' },
      tierActive: {
        ...buttonBase,
        padding: '6px 12px',
        border: '1px solid var(--dsw-alias-brand-primary)',
        boxShadow: 'inset 0 0 0 1px var(--dsw-alias-brand-primary)',
        fontWeight: 600,
      },
      tab: {
        ...buttonBase,
        minHeight: 'var(--ps-tab-h, 36px)',
        padding: '4px 12px',
        background: 'transparent',
        border: '1px solid transparent',
        color: 'var(--dsw-alias-label-secondary)',
      },
      tabActive: {
        ...buttonBase,
        minHeight: 'var(--ps-tab-h, 36px)',
        padding: '4px 12px',
        background: 'var(--dsw-alias-bg-layer-2)',
        border: '1px solid var(--dsw-alias-brand-primary)',
        color: 'var(--dsw-alias-label-primary)',
        fontWeight: 600,
      },
      badge: {
        display: 'inline-flex',
        alignItems: 'center',
        gap: '6px',
        fontSize: '11px',
        lineHeight: 1.5,
        padding: '2px 8px',
        borderRadius: '999px',
        border: '1px solid var(--dsw-alias-border-l1)',
        color: 'var(--dsw-alias-label-secondary)',
        whiteSpace: 'nowrap',
      },
      heroBadge: {
        margin: 0,
        display: 'inline-flex',
        alignItems: 'center',
        alignSelf: 'flex-start',
        gap: '6px',
        maxWidth: '100%',
        fontSize: '15px',
        fontWeight: 600,
        lineHeight: 1.4,
        padding: '4px 12px',
        borderRadius: '999px',
        border: '1px solid currentColor',
        whiteSpace: 'normal',
        overflowWrap: 'anywhere',
      },
      dot: { width: '8px', height: '8px', borderRadius: '50%', background: 'currentColor', flex: '0 0 auto' },
      tag: {
        display: 'inline-block',
        fontSize: '10px',
        lineHeight: 1.5,
        padding: '1px 6px',
        borderRadius: '999px',
        border: '1px solid currentColor',
        color: 'var(--dsw-alias-label-secondary)',
        whiteSpace: 'nowrap',
      },
      input: {
        boxSizing: 'border-box',
        width: '100%',
        minWidth: 0,
        minHeight: 'var(--ps-control-h, 32px)',
        padding: '4px 8px',
        margin: 0,
        fontSize: '12px',
        lineHeight: 1.5,
        color: 'var(--dsw-alias-label-primary)',
        background: 'var(--dsw-alias-bg-base)',
        border: '1px solid var(--dsw-alias-border-l1)',
        borderRadius: '6px',
      },
      textarea: {
        boxSizing: 'border-box',
        width: '100%',
        minWidth: 0,
        minHeight: '96px',
        padding: '8px',
        margin: 0,
        fontSize: '12px',
        lineHeight: 1.5,
        color: 'var(--dsw-alias-label-primary)',
        background: 'var(--dsw-alias-bg-base)',
        border: '1px solid var(--dsw-alias-border-l1)',
        borderRadius: '6px',
        fontFamily: MONO_FONT,
        resize: 'vertical',
      },
      mono: { fontFamily: MONO_FONT, fontSize: '11px' },
      pre: {
        margin: 0,
        padding: '8px',
        maxWidth: '100%',
        maxHeight: '320px',
        overflow: 'auto',
        border: '1px solid var(--dsw-alias-border-l1)',
        borderRadius: '8px',
        background: 'var(--dsw-alias-bg-base)',
        fontFamily: MONO_FONT,
        fontSize: '11px',
        lineHeight: 1.5,
        whiteSpace: 'pre',
        color: 'var(--dsw-alias-label-primary)',
      },
      kv: {
        display: 'grid',
        gridTemplateColumns: 'minmax(84px, auto) minmax(0, 1fr)',
        gap: '6px 12px',
        margin: '8px 0 0',
        fontSize: '12px',
        minWidth: 0,
      },
      kvKey: { color: 'var(--dsw-alias-label-secondary)', margin: 0 },
      kvValue: { color: 'var(--dsw-alias-label-primary)', margin: 0, wordBreak: 'break-all', overflowWrap: 'anywhere', minWidth: 0 },
      fileRow: {
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: '6px 8px',
        padding: '6px 0',
        borderTop: '1px solid var(--dsw-alias-border-l1)',
        fontSize: '12px',
        minWidth: 0,
      },
      fileName: { flex: '1 1 160px', minWidth: 0, fontFamily: MONO_FONT, fontSize: '11px', overflowWrap: 'anywhere' },
      plainList: { margin: 0, paddingLeft: '18px', fontSize: '12px', lineHeight: 1.6, display: 'flex', flexDirection: 'column', gap: '4px', minWidth: 0 },
      listItem: { overflowWrap: 'anywhere', minWidth: 0, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '4px 6px' },
      okBox: { ...feedbackBase, color: 'var(--dsw-alias-state-success-primary)', borderColor: 'var(--dsw-alias-state-success-primary)' },
      errorBox: { ...feedbackBase, color: 'var(--dsw-alias-state-error-primary)', borderColor: 'var(--dsw-alias-state-error-primary)' },
      warnBox: { ...feedbackBase, color: 'var(--dsw-alias-state-warn-primary)', borderColor: 'var(--dsw-alias-state-warn-primary)' },
      dangerBox: {
        ...feedbackBase,
        color: 'var(--dsw-alias-state-error-primary)',
        borderColor: 'var(--dsw-alias-state-error-primary)',
        display: 'flex',
        flexDirection: 'column',
        gap: '8px',
      },
      confirmBox: {
        ...feedbackBase,
        color: 'var(--dsw-alias-state-warn-primary)',
        borderColor: 'var(--dsw-alias-state-warn-primary)',
        display: 'flex',
        flexDirection: 'column',
        gap: '8px',
      },
      summary: {
        cursor: 'pointer',
        fontSize: '13px',
        fontWeight: 600,
        lineHeight: 1.6,
        color: 'var(--dsw-alias-label-primary)',
        overflowWrap: 'anywhere',
      },
      details: { minWidth: 0 },
      backupItem: { display: 'flex', flexDirection: 'column', gap: '0', minWidth: 0 },
      backupConfirm: { marginBottom: '8px' },
    }

    /** Resolve one host route against the page base (reverse-proxy and shell safe). */
    function routeUrl(action) {
      return new URL(`profile-sync/api/${action}`, document.baseURI)
    }

    /** Dictionary lookup used for messages raised outside a component render (call()). */
    function localText(t, key, values) {
      const template = typeof t === 'function' ? t(key) : (dictionaries.zh[key] ?? dictionaries.en[key] ?? key)
      const text = typeof template === 'string' ? template : key
      return values === undefined ? text : fmt(text, values)
    }

    async function call(action, body, t) {
      const isStatus = action === 'status'
      let response
      try {
        response = await fetch(routeUrl(action), {
          method: isStatus ? 'GET' : 'POST',
          // Every write must carry a JSON content type: it is what makes a
          // cross-site caller need a preflight this server never grants.
          headers: isStatus ? {} : { 'content-type': 'application/json' },
          body: isStatus ? undefined : JSON.stringify(body ?? {}),
        })
      } catch (error) {
        const detail = error instanceof Error ? error.message : String(error)
        throw new Error(localText(t, 'hostUnreachable', { message: detail }))
      }
      const payload = await response.json().catch(() => ({}))
      if (payload?.ok !== true) {
        const error = new Error(payload?.error?.message ?? localText(t, 'requestFailedHttp', { status: response.status }))
        error.code = payload?.error?.code ?? `http-${response.status}`
        error.details = payload?.error ?? {}
        throw error
      }
      return payload.data
    }

    /** Parse the pairing text: url= / key= / optional mode= lines. */
    function parsePairing(text) {
      const fields = {}
      for (const line of String(text ?? '').split(/\r?\n/)) {
        const match = /^\s*(url|key|mode)\s*=\s*(.+?)\s*$/i.exec(line)
        if (match) fields[match[1].toLowerCase()] = match[2]
      }
      if (!fields.url || !fields.key) return null
      return {
        serverUrl: fields.url,
        syncKey: fields.key,
        mode: fields.mode === 'file' || fields.mode === 'lan' || fields.mode === 'managed' ? fields.mode : undefined,
      }
    }

    function fmt(template, values) {
      return String(template).replace(/\{(\w+)\}/g, (match, key) => (key in values ? String(values[key]) : match))
    }

    /** Localized label for one export tier. */
    function tierName(t, tier) {
      return t(tier === 'team' ? 'tierNameTeam' : tier === 'public' ? 'tierNamePublic' : 'tierNameFull')
    }

    function restartMessage(t, data) {
      if (data.restartRequired !== true) return ''
      if (data.restartReason === 'plugins-installed') return t('restartPlugins')
      if (data.restartReason === 'manifest-changed') return t('restartManifest')
      return t('restartConfig')
    }

    function relativeTime(iso) {
      if (typeof iso !== 'string' || iso === '') return '—'
      const then = Date.parse(iso)
      if (Number.isNaN(then)) return iso
      const seconds = Math.max(0, Math.round((Date.now() - then) / 1000))
      if (seconds < 60) return `${seconds}s`
      if (seconds < 3600) return `${Math.round(seconds / 60)}m`
      if (seconds < 86400) return `${Math.round(seconds / 3600)}h`
      return `${Math.round(seconds / 86400)}d`
    }

    function formatBytes(bytes) {
      if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes < 0) return '—'
      if (bytes < 1024) return `${bytes} B`
      if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
      return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
    }

    async function copyText(text) {
      try {
        await navigator.clipboard.writeText(text)
        return true
      } catch {
        return false
      }
    }

    /** Hand a generated file to the browser; the shell's download handler saves it. */
    function downloadFile(name, text, type = 'application/json;charset=utf-8') {
      const blob = new Blob([text], { type })
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = name
      anchor.rel = 'noopener'
      anchor.click()
      setTimeout(() => URL.revokeObjectURL(url), 2000)
    }

    /** Whether a service URL is reachable only from this machine or its LAN. */
    function isLocalAddress(rawUrl) {
      try {
        const host = new URL(rawUrl).hostname.toLowerCase()
        if (host === 'localhost' || host === '::1') return true
        const parts = host.split('.')
        if (parts.length !== 4 || parts.some((part) => !/^\d{1,3}$/.test(part))) return false
        const [a, b] = parts.map(Number)
        return a === 127 || a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31)
      } catch {
        return false
      }
    }

    /** The mode to show in the settings page, from the host, the last local choice, or the address. */
    function resolveClientMode(status, localChoice) {
      if (localChoice === 'file' || localChoice === 'lan' || localChoice === 'managed') return localChoice
      if (status?.mode === 'file' || status?.mode === 'lan' || status?.mode === 'managed') return status.mode
      const url = status?.settings?.serverUrl ?? ''
      if (url === '') return 'file'
      return isLocalAddress(url) ? 'lan' : 'managed'
    }

    function validMode(mode) {
      return mode === 'file' || mode === 'lan' || mode === 'managed'
    }

    function failureMessage(failure) {
      return failure instanceof Error ? failure.message : String(failure)
    }

    const stateLabels = {
      'in-sync': 'synced',
      'never-synced': 'never',
      'local-ahead': 'localAhead',
      'remote-ahead': 'remoteAhead',
      diverged: 'diverged',
      'remote-missing': 'remoteMissing',
      empty: 'emptyState',
    }

    const stateHintKeys = {
      'in-sync': 'hintInSync',
      'never-synced': 'hintNeverSynced',
      'local-ahead': 'hintLocalAhead',
      'remote-ahead': 'hintRemoteAhead',
      diverged: 'hintDiverged',
      'remote-missing': 'hintRemoteMissing',
      empty: 'hintEmpty',
    }

    const stateColors = {
      'in-sync': 'var(--dsw-alias-state-success-primary)',
      'local-ahead': 'var(--dsw-alias-state-warn-primary)',
      'remote-ahead': 'var(--dsw-alias-state-warn-primary)',
      diverged: 'var(--dsw-alias-state-error-primary)',
      'remote-missing': 'var(--dsw-alias-state-warn-primary)',
      'never-synced': 'var(--dsw-alias-state-idle-primary)',
      empty: 'var(--dsw-alias-state-idle-primary)',
    }

    const fileLabels = {
      added: 'fileAdded',
      removed: 'fileRemoved',
      both: 'fileBoth',
      'local-only': 'fileLocalOnly',
      'remote-only': 'fileRemoteOnly',
      unknown: 'fileUnknown',
    }

    const fileColors = {
      added: 'var(--dsw-alias-state-warn-primary)',
      removed: 'var(--dsw-alias-label-secondary)',
      both: 'var(--dsw-alias-state-error-primary)',
      'local-only': 'var(--dsw-alias-state-warn-primary)',
      'remote-only': 'var(--dsw-alias-state-warn-primary)',
      unknown: 'var(--dsw-alias-label-secondary)',
    }

    // ── tiny pure presentational helpers (no hooks: all state lives above) ──

    function SyncIcon({ size = 16, active = false } = {}) {
      const edge = typeof size === 'number' && Number.isFinite(size) && size > 0 ? size : 16
      return h(
        'svg',
        {
          width: edge,
          height: edge,
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: active === true ? 2.4 : 2,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
          'aria-hidden': 'true',
          focusable: 'false',
        },
        h('path', { d: 'M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8' }),
        h('path', { d: 'M21 3v5h-5' }),
        h('path', { d: 'M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16' }),
        h('path', { d: 'M8 21H3v-5' }),
      )
    }

    const DASH_ICON_PATHS = {
      sync: ['M20 11a8 8 0 0 0-14-5l-2 2', 'M4 4v4h4', 'M4 13a8 8 0 0 0 14 5l2-2', 'M20 20v-4h-4'],
      share: ['M12 3v12', 'M8 7l4-4 4 4', 'M5 13v6h14v-6'],
      backups: ['M4 12a8 8 0 1 0 2.3-5.7L4 8', 'M4 4v4h4', 'M12 8v4l3 2'],
      inventory: ['M8 6h12', 'M8 12h12', 'M8 18h12', 'M4 6h.01', 'M4 12h.01', 'M4 18h.01'],
      vault: ['M6 11V8a6 6 0 0 1 12 0v3', 'M5 11h14v9H5z', 'M12 15v2'],
      setup: ['M4 7h8', 'M16 7h4', 'M4 17h4', 'M12 17h8', 'M14 5v4', 'M8 15v4'],
      file: ['M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z', 'M14 3v5h5'],
      lan: ['M4 5h16v10H4z', 'M8 19h8', 'M12 15v4', 'M8 9h8'],
      managed: ['M7 18a5 5 0 1 1 1-9.9A6 6 0 0 1 19 10a4 4 0 0 1 0 8z'],
    }

    function DashIcon({ kind, size = 15 }) {
      const paths = DASH_ICON_PATHS[kind] ?? DASH_ICON_PATHS.sync
      const edge = typeof size === 'number' && Number.isFinite(size) && size > 0 ? size : 15
      return h(
        'svg',
        {
          width: edge,
          height: edge,
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 1.8,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
          'aria-hidden': 'true',
          focusable: 'false',
          style: { flex: '0 0 auto' },
        },
        ...paths.map((d, index) => h('path', { key: index, d })),
      )
    }

    function Field({ id, label, hint, hintId, children }) {
      return h(
        'div',
        { style: styles.field },
        h('label', { htmlFor: id, style: styles.label }, label),
        children,
        hint === undefined ? null : h('span', { id: hintId, style: styles.hintText }, hint),
      )
    }

    function Feedback({ kind, text }) {
      if (kind === 'error') return h('div', { role: 'alert', style: styles.errorBox }, text)
      if (kind === 'warn') return h('div', { role: 'alert', style: styles.warnBox }, text)
      return h('div', { role: 'status', 'aria-live': 'polite', style: styles.okBox }, text)
    }

    function NoticeBlock({ t, text, confirmLabel, busy, onConfirm, onCancel }) {
      return h(
        'div',
        { style: styles.confirmBox, role: 'group' },
        h('div', { style: { whiteSpace: 'pre-wrap' } }, text),
        h(
          'div',
          { style: styles.row },
          h(
            'button',
            { type: 'button', className: 'ps-btn ps-action', style: styles.danger, disabled: busy, onClick: onConfirm },
            confirmLabel,
          ),
          h(
            'button',
            { type: 'button', className: 'ps-btn ps-action', style: styles.button, disabled: busy, onClick: onCancel },
            t('cancel'),
          ),
        ),
      )
    }

    function copyLabel(t, copied, copiedKey, idleKey) {
      return h(
        'span',
        copied ? { role: 'status', 'aria-live': 'polite' } : { 'aria-live': 'polite' },
        t(copied ? copiedKey : idleKey),
      )
    }

    function FileRow({ t, row, diff, open, onToggle, direction, rowId, disabled }) {
      const label = t(fileLabels[row.status] ?? 'fileUnknown')
      const color = fileColors[row.status] ?? 'var(--dsw-alias-label-secondary)'
      const addedCount = diff !== undefined && typeof diff.added === 'number' ? diff.added : 0
      const removedCount = diff !== undefined && typeof diff.removed === 'number' ? diff.removed : 0
      const counts = addedCount + removedCount === 0 ? '' : ` +${addedCount} −${removedCount}`
      const hasDiff = diff !== undefined && typeof diff.text === 'string' && diff.text !== ''
      const panelId = `${rowId}-diff`
      return h(
        'div',
        null,
        h(
          'div',
          { style: styles.fileRow },
          h('span', { style: styles.fileName }, row.name),
          h('span', { style: { ...styles.tag, color } }, label),
          counts === '' ? null : h('span', { style: styles.hintText }, counts),
          h(
            'button',
            {
              type: 'button',
              className: 'ps-btn ps-action',
              style: styles.button,
              disabled: disabled === true || !hasDiff,
              'aria-expanded': open === true,
              'aria-controls': panelId,
              onClick: onToggle,
            },
            open ? t('hideDiff') : t('showDiff'),
          ),
        ),
        open
          ? h(
              'div',
              { style: { paddingBottom: '8px', minWidth: 0 } },
              h('div', { style: styles.hintText }, direction ?? t('directionHint')),
              h('pre', { id: panelId, tabIndex: 0, style: styles.pre }, diff?.text ?? ''),
            )
          : null,
      )
    }

    /** Read-only missing / manual-install plugin list, shared by sync and import. */
    function MissingEntries({ t, entries }) {
      if (!Array.isArray(entries) || entries.length === 0) return null
      return h(
        'ul',
        { style: styles.plainList },
        ...entries.map((entry, index) => {
          const auto = entry.installable === true && entry.localInstall !== true
          const reason =
            typeof entry.reason === 'string' && entry.reason !== ''
              ? entry.reason
              : typeof entry.message === 'string' && entry.message !== ''
                ? entry.message
                : ''
          const target =
            entry.localInstall === true
              ? fmt(t('localInstallEntry'), {
                  name: entry.name ?? '',
                  tag: t('localInstallTag'),
                  spec: entry.spec ?? '',
                })
              : `${entry.name}${entry.spec === undefined || entry.spec === '' ? '' : `@${entry.spec}`}`
          return h(
            'li',
            {
              key: `${entry.name ?? 'entry'}:${index}`,
              style: styles.listItem,
              title: reason === '' ? undefined : reason,
            },
            h('span', { style: { ...styles.mono, overflowWrap: 'anywhere' } }, target),
            h('span', { style: styles.tag }, auto ? t('autoInstallTag') : t('manualInstallTag')),
            reason === '' ? null : h('span', { style: styles.hintText }, reason),
          )
        }),
      )
    }

    /** Copy-ready install prompt (only rendered when the prompt is non-empty). */
    function PromptBlock({ t, prompt, id, copied, busy, onCopy }) {
      if (typeof prompt !== 'string' || prompt === '') return null
      return h(
        'div',
        { style: { display: 'flex', flexDirection: 'column', gap: '6px', minWidth: 0 } },
        h('label', { htmlFor: id, style: styles.label }, t('promptLabel')),
        h('textarea', {
          id,
          readOnly: true,
          value: prompt,
          spellCheck: false,
          style: { ...styles.textarea, height: '160px' },
          onFocus: (event) => {
            try {
              event.target.select()
            } catch {
              // selection is a convenience only
            }
          },
        }),
        h(
          'div',
          { style: styles.row },
          h(
            'button',
            { type: 'button', className: 'ps-btn ps-action', style: styles.button, disabled: busy === true, onClick: onCopy },
            copyLabel(t, copied === true, 'promptCopied', 'copyPrompt'),
          ),
        ),
      )
    }

    // ── main page: the day-to-day Profile sync workspace ────────────────────

    function ProfileSyncPage({ t }) {
      const [status, setStatus] = React.useState(null)
      const [pageError, setPageError] = React.useState('')
      const [busy, setBusy] = React.useState('')
      const [selectedTab, setSelectedTab] = React.useState(null)
      const [preview, setPreview] = React.useState(null)
      const [previewLoading, setPreviewLoading] = React.useState(false)
      const [applyResult, setApplyResult] = React.useState(null)
      const [feedback, setFeedback] = React.useState(null)
      const [notice, setNotice] = React.useState(null)
      const [openFile, setOpenFile] = React.useState(null)
      const [exportTier, setExportTier] = React.useState('team')
      const [importPreview, setImportPreview] = React.useState(null)
      const [importText, setImportText] = React.useState('')
      const [showPaste, setShowPaste] = React.useState(false)
      const [openImportFile, setOpenImportFile] = React.useState(null)
      const [riskAck, setRiskAck] = React.useState(false)
      const [vaultExportPass, setVaultExportPass] = React.useState('')
      const [vaultImportPass, setVaultImportPass] = React.useState('')
      const [vaultFile, setVaultFile] = React.useState(null)
      const [vaultPreview, setVaultPreview] = React.useState(null)
      const [refreshEpoch, setRefreshEpoch] = React.useState(0)
      const [showSetup, setShowSetup] = React.useState(false)
      const [setupModeBefore, setSetupModeBefore] = React.useState(null)
      const [copiedMark, setCopiedMark] = React.useState('')
      const tabRefs = React.useRef([])
      const importFileRef = React.useRef(null)
      const vaultInputRef = React.useRef(null)
      const focusRefs = React.useRef({})
      const mountedRef = React.useRef(true)

      const fetchStatus = React.useCallback(async () => {
        try {
          const data = await call('status', undefined, t)
          if (!mountedRef.current) return undefined
          setStatus(data)
          setPageError('')
          return data
        } catch (failure) {
          if (!mountedRef.current) return undefined
          setPageError(failureMessage(failure))
          return undefined
        }
      }, [])

      React.useEffect(() => {
        mountedRef.current = true
        void fetchStatus()
        return () => {
          mountedRef.current = false
        }
      }, [fetchStatus])

      const loading = status === null && pageError === ''
      const loadFailed = status === null && pageError !== ''
      const blocked = busy !== '' || status === null || pageError !== ''
      const mode = status === null ? '' : validMode(status.mode) ? status.mode : resolveClientMode(status, null)
      const isFile = mode === 'file'
      const state = status?.state ?? 'empty'
      const effectiveTab = selectedTab !== null ? selectedTab : status !== null && isFile ? 'share' : 'sync'

      // A conflict is only meaningful against the remote snapshot, so fetch the
      // preview automatically whenever the state says the two sides differ. The
      // header refresh bumps refreshEpoch to re-read it; stale responses are dropped.
      React.useEffect(() => {
        const auto =
          status !== null &&
          pageError === '' &&
          mode !== 'file' &&
          status.configured === true &&
          !status.remoteError &&
          AUTO_PREVIEW_STATES.includes(state)
        if (!auto) {
          setPreviewLoading(false)
          return undefined
        }
        let cancelled = false
        setPreviewLoading(true)
        call('pull', {}, t)
          .then((data) => {
            if (cancelled) return
            setPreview(data)
            setPreviewLoading(false)
            setApplyResult((current) => (current !== null && current.area === 'sync' ? null : current))
          })
          .catch(() => {
            // The sync hero already owns the remote error; a failed auto-preview
            // must not overwrite it.
            if (cancelled) return
            setPreviewLoading(false)
          })
        return () => {
          cancelled = true
        }
      }, [state, mode, status?.remote?.revision, status?.configured, status?.remoteError, refreshEpoch, pageError])

      function setFocus(name) {
        return (node) => {
          if (focusRefs.current) focusRefs.current[name] = node
        }
      }

      function focusLater(name) {
        if (typeof name !== 'string' || name === '') return
        setTimeout(() => {
          try {
            const node = focusRefs.current ? focusRefs.current[name] : undefined
            if (node !== undefined && node !== null && typeof node.focus === 'function') node.focus()
          } catch {
            // focus return is best-effort only
          }
        }, 0)
      }

      function markCopied(mark) {
        setCopiedMark(mark)
        setTimeout(() => {
          setCopiedMark((current) => (current === mark ? '' : current))
        }, 1500)
      }

      function feedbackView(area) {
        return feedback !== null && feedback.area === area
          ? h(Feedback, { kind: feedback.kind, text: feedback.text })
          : null
      }

      async function run(label, area, operation, options = {}) {
        if (busy !== '') return undefined
        setBusy(label)
        setFeedback(null)
        setNotice(null)
        try {
          const result = await operation()
          if (options.refresh !== false) await fetchStatus()
          if (result !== undefined && result !== null && typeof result === 'object' && typeof result.text === 'string') {
            setFeedback({ area, kind: result.kind === 'warn' ? 'warn' : 'success', text: result.text })
            return result
          }
          if (typeof result === 'string' && result !== '') setFeedback({ area, kind: 'success', text: result })
          return result
        } catch (failure) {
          const message = failureMessage(failure)
          if (options.refresh !== false) await fetchStatus()
          setFeedback({ area, kind: 'error', text: message })
          return undefined
        } finally {
          setBusy('')
        }
      }

      function onTabKey(event, index) {
        const key = event?.key
        if (key !== 'ArrowRight' && key !== 'ArrowLeft' && key !== 'Home' && key !== 'End') return
        if (event !== null && event !== undefined && typeof event.preventDefault === 'function') event.preventDefault()
        let next = index
        if (key === 'ArrowRight') next = (index + 1) % TABS.length
        else if (key === 'ArrowLeft') next = (index - 1 + TABS.length) % TABS.length
        else if (key === 'Home') next = 0
        else next = TABS.length - 1
        setSelectedTab(TABS[next][0])
        const node = tabRefs.current ? tabRefs.current[next] : undefined
        if (node !== undefined && node !== null && typeof node.focus === 'function') node.focus()
      }

      const headerRefresh = () => {
        if (busy !== '' || loading) return undefined
        return run(
          'refresh',
          'page',
          async () => {
            const data = await fetchStatus()
            if (data === undefined) return ''
            setPreview(null)
            setApplyResult(null)
            setOpenFile(null)
            setRefreshEpoch((current) => current + 1)
            return ''
          },
          { refresh: false },
        )
      }

      function openSetup() {
        if (busy !== '') return
        setSetupModeBefore(mode)
        setShowSetup(true)
      }

      function closeSetup() {
        const before = setupModeBefore
        setShowSetup(false)
        setFeedback(null)
        void (async () => {
          const data = await fetchStatus()
          if (data !== undefined && before !== null && data.mode !== before) setSelectedTab(null)
          setPreview(null)
          setApplyResult(null)
          setRefreshEpoch((current) => current + 1)
        })()
      }

      React.useEffect(() => {
        if (!showSetup) return undefined
        if (typeof document === 'undefined' || typeof document.addEventListener !== 'function') return undefined
        const onKeyDown = (event) => {
          if (event?.key === 'Escape') {
            if (typeof event.preventDefault === 'function') event.preventDefault()
            closeSetup()
          }
        }
        document.addEventListener('keydown', onKeyDown)
        return () => document.removeEventListener('keydown', onKeyDown)
      }, [showSetup, setupModeBefore])

      const switchModeFromOverview = (next) => {
        if (busy !== '' || loading || loadFailed) return undefined
        if (next === mode) {
          openSetup()
          return undefined
        }
        return run('mode', 'overview', async () => {
          await call('settings', { mode: next }, t)
          const data = await fetchStatus()
          if (data !== undefined) setSelectedTab(null)
          if (next !== 'file') {
            setSetupModeBefore(next)
            setShowSetup(true)
          } else {
            setShowSetup(false)
            setSetupModeBefore(null)
          }
          return fmt(t('dashModeSwitched'), {
            mode: t(next === 'file' ? 'modeFile' : next === 'lan' ? 'modeLan' : 'modeManaged'),
          })
        }, { refresh: false })
      }

      const push = (force) => {
        if (busy !== '') return undefined
        return run('push', 'sync', async () => {
          try {
            const data = await call('push', { force: force === true }, t)
            setPreview(null)
            setApplyResult((current) => (current !== null && current.area === 'sync' ? null : current))
            // The push button disappears once the state flips to in-sync; hand
            // keyboard focus to the status heading instead of losing it to body.
            focusLater('heroTitle')
            return fmt(t('pushed'), data)
          } catch (failure) {
            if (failure?.code === 'confirmation-required') {
              setNotice({ kind: 'push', revision: failure.details?.remoteRevision, trigger: 'push' })
              return ''
            }
            if (failure?.code === 'remote-changed') {
              // Covers remote-ahead and diverged alike: never surface the raw error.
              setNotice({ kind: 'push', revision: failure.details?.remoteRevision, trigger: 'push' })
              return ''
            }
            throw failure
          }
        })
      }

      const previewRemote = () => {
        if (busy !== '') return undefined
        return run(
          'preview',
          'sync',
          async () => {
            const data = await call('pull', {}, t)
            setPreview(data)
            setApplyResult((current) => (current !== null && current.area === 'sync' ? null : current))
            const changed = Array.isArray(data.diff?.changed) ? data.diff.changed.length : 0
            const added = Array.isArray(data.diff?.added) ? data.diff.added.length : 0
            if (changed + added === 0) return t('previewClean')
            return fmt(t('previewReady'), { revision: data.remote?.revision, changed, added })
          },
          { refresh: false },
        )
      }

      const apply = (force) => {
        if (busy !== '') return undefined
        return run('apply', 'sync', async () => {
          try {
            const data = await call(
              'pull',
              {
                apply: true,
                force: force === true,
                expectedLocalDigest: preview?.local?.digest,
                expectedRemoteRevision: preview?.remote?.revision,
              },
              t,
            )
            setPreview(null)
            setApplyResult({
              area: 'sync',
              failed: Array.isArray(data.failed) ? data.failed : [],
              manualPrompt: typeof data.manualPrompt === 'string' ? data.manualPrompt : '',
            })
            // Once applied the hero's action buttons may be replaced; park focus
            // on the status heading so keyboard users keep their place.
            focusLater('heroTitle')
            const parts = [
              data.written !== undefined && Array.isArray(data.written) && data.written.length === 0 && data.restartRequired !== true
                ? t('noChanges')
                : fmt(t('applied'), { revision: data.revision, backup: data.backupPath }),
            ]
            if (Array.isArray(data.installed) && data.installed.length > 0) {
              parts.push(fmt(t('installed'), { list: data.installed.map((item) => item.name).join(', ') }))
            }
            if (Array.isArray(data.failed) && data.failed.length > 0) {
              parts.push(fmt(t('failedBundles'), { list: data.failed.map((item) => item.name).join(', ') }))
            }
            if (Array.isArray(data.requiredEnv) && data.requiredEnv.length > 0) {
              parts.push(fmt(t('requiredEnvLine'), { list: data.requiredEnv.join(', ') }))
            }
            const restart = restartMessage(t, data)
            if (restart !== '') parts.push(restart)
            return parts.join('\n')
          } catch (failure) {
            if (failure?.code === 'confirmation-required') {
              setNotice({ kind: 'apply', state: failure.details?.state, trigger: 'apply' })
              return ''
            }
            if (failure?.code === 'stale-preview') setPreview(null)
            throw failure
          }
        })
      }

      const selectTier = (id) => {
        if (blocked) return
        setExportTier(id)
        setFeedback((current) => (current !== null && current.area === 'shareExport' ? null : current))
        setNotice((current) => (current !== null && current.kind === 'export-full' ? null : current))
      }

      const exportFile = (confirmed = false) => {
        if (busy !== '') return undefined
        if (exportTier === 'full' && confirmed !== true) {
          setFeedback((current) => (current !== null && current.area === 'shareExport' ? null : current))
          setNotice({ kind: 'export-full', action: 'file', trigger: 'exportFile' })
          return undefined
        }
        return run(
          'export',
          'shareExport',
          async () => {
            const data = await call('export', { tier: exportTier }, t)
            if (data.warning) return { kind: 'warn', text: String(data.warning) }
            downloadFile(data.filename, data.content)
            const tier = data.tier ?? exportTier
            const files = Array.isArray(data.files) ? data.files.length : 0
            const detail =
              tier === 'public'
                ? fmt(t('exportDetailPublic'), { bundles: data.bundles ?? 0 })
                : fmt(t(tier === 'team' ? 'exportDetailTeam' : 'exportDetailFull'), { files, bundles: data.bundles ?? 0 })
            return fmt(t('exportDone'), { name: data.filename, tier: tierName(t, tier), detail })
          },
          { refresh: false },
        )
      }

      const copyExport = (confirmed = false) => {
        if (busy !== '') return undefined
        if (exportTier === 'full' && confirmed !== true) {
          setFeedback((current) => (current !== null && current.area === 'shareExport' ? null : current))
          setNotice({ kind: 'export-full', action: 'copy', trigger: 'exportCopy' })
          return undefined
        }
        return run(
          'export',
          'shareExport',
          async () => {
            const data = await call('export', { tier: exportTier }, t)
            if (data.warning) throw new Error(String(data.warning))
            if (!(await copyText(data.content))) throw new Error(t('copyFailed'))
            return t('exportCopied')
          },
          { refresh: false },
        )
      }

      const copyReadable = () => {
        if (busy !== '') return undefined
        return run(
          'export',
          'shareExport',
          async () => {
            const data = await call('export', { tier: 'public' }, t)
            if (data.warning) throw new Error(String(data.warning))
            if (typeof data.markdown !== 'string' || data.markdown === '') throw new Error(t('noReadableContent'))
            if (!(await copyText(data.markdown))) throw new Error(t('copyFailed'))
            return t('markdownCopied')
          },
          { refresh: false },
        )
      }

      const downloadReadable = () => {
        if (busy !== '') return undefined
        return run(
          'export',
          'shareExport',
          async () => {
            const data = await call('export', { tier: 'public' }, t)
            if (data.warning) throw new Error(String(data.warning))
            if (typeof data.markdown !== 'string' || data.markdown === '') throw new Error(t('noReadableContent'))
            const name = String(data.filename ?? 'dsh-profile-plugins.json').replace(/\.json$/i, '') + '.md'
            downloadFile(name, data.markdown, 'text/markdown;charset=utf-8')
            return fmt(t('markdownDownloaded'), { name })
          },
          { refresh: false },
        )
      }

      const copyPrompt = async (area, prompt) => {
        if (busy !== '' || typeof prompt !== 'string' || prompt === '') return
        const okCopy = await copyText(prompt)
        if (!okCopy) {
          setFeedback({ area, kind: 'error', text: t('copyFailed') })
          return
        }
        setFeedback((current) => (current !== null && current.area === area ? null : current))
        markCopied('prompt')
      }

      const beginImport = (content, fileName) => {
        if (busy !== '' || blocked) return undefined
        setImportPreview(null)
        setOpenImportFile(null)
        setRiskAck(false)
        setApplyResult((current) => (current !== null && current.area === 'shareImport' ? null : current))
        return run(
          'import',
          'shareImport',
          async () => {
            const data = await call('import', { content, fileName }, t)
            setImportPreview({ ...data, content, fileName })
            setRiskAck(false)
            setImportText('')
            setShowPaste(false)
            setOpenImportFile(null)
            // The paste area (and its preview button) closes on success.
            focusLater('importPick')
            return ''
          },
          { refresh: false },
        )
      }

      const pickImportFile = async (event) => {
        const file = event?.target?.files?.[0]
        try {
          if (event?.target) event.target.value = ''
        } catch {
          // resetting the input value only enables re-picking the same file
        }
        if (file === undefined || file === null) return
        if (busy !== '' || blocked) return
        try {
          const content = await file.text()
          await beginImport(content, file.name)
        } catch (failure) {
          setFeedback({ area: 'shareImport', kind: 'error', text: failureMessage(failure) })
        }
      }

      const confirmImport = () => {
        if (busy !== '' || importPreview === null) return undefined
        return run('import', 'shareImport', async () => {
          let data
          try {
            data = await call(
              'import',
              {
                content: importPreview.content,
                fileName: importPreview.fileName,
                apply: true,
                force: true,
                acknowledgeRisk: importPreview.requiresAck === true ? riskAck === true : true,
                expectedLocalDigest: importPreview.local?.digest,
              },
              t,
            )
          } catch (failure) {
            if (failure?.code === 'stale-preview') {
              setImportPreview(null)
              setRiskAck(false)
              setOpenImportFile(null)
              focusLater('importPick')
            }
            throw failure
          }
          const name =
            typeof data.importedFrom === 'string' && data.importedFrom !== '' ? data.importedFrom : importPreview.fileName
          setImportPreview(null)
          setRiskAck(false)
          setOpenImportFile(null)
          setPreview(null)
          setApplyResult({
            area: 'shareImport',
            failed: Array.isArray(data.failed) ? data.failed : [],
            manualPrompt: typeof data.manualPrompt === 'string' ? data.manualPrompt : '',
          })
          // The preview block and its confirm button are gone after a successful
          // write; return focus to the import entry button that stays mounted.
          focusLater('importPick')
          if (data.kind === 'plugin-list') {
            const installedNames = Array.isArray(data.installed) ? data.installed.map((item) => item.name) : []
            const parts = [fmt(t('importedPlugins'), { name, count: installedNames.length, backup: data.backupPath ?? '—' })]
            if (installedNames.length > 0) parts.push(fmt(t('installed'), { list: installedNames.join(', ') }))
            if (Array.isArray(data.failed) && data.failed.length > 0) {
              parts.push(fmt(t('failedBundles'), { list: data.failed.map((item) => item.name).join(', ') }))
            }
            const restart = restartMessage(t, data)
            if (restart !== '') parts.push(restart)
            return parts.join('\n')
          }
          const parts = [
            data.written !== undefined && Array.isArray(data.written) && data.written.length === 0 && data.restartRequired !== true
              ? t('noChanges')
              : fmt(t('importDone'), { name, backup: data.backupPath ?? '—' }),
          ]
          if (Array.isArray(data.installed) && data.installed.length > 0) {
            parts.push(fmt(t('installed'), { list: data.installed.map((item) => item.name).join(', ') }))
          }
          if (Array.isArray(data.failed) && data.failed.length > 0) {
            parts.push(fmt(t('failedBundles'), { list: data.failed.map((item) => item.name).join(', ') }))
          }
          if (Array.isArray(data.requiredEnv) && data.requiredEnv.length > 0) {
            parts.push(fmt(t('requiredEnvLine'), { list: data.requiredEnv.join(', ') }))
          }
          const restart = restartMessage(t, data)
          if (restart !== '') parts.push(restart)
          return parts.join('\n')
        })
      }

      const cancelImport = () => {
        if (busy !== '') return
        setImportPreview(null)
        setOpenImportFile(null)
        setRiskAck(false)
        focusLater('importPick')
      }

      const restore = (id) => {
        if (busy !== '') return undefined
        return run('restore', 'backups', async () => {
          const data = await call('restore', { id }, t)
          setPreview(null)
          setImportPreview(null)
          setApplyResult(null)
          setOpenFile(null)
          setOpenImportFile(null)
          setRiskAck(false)
          return fmt(t('restored'), { id, backup: data.backupPath })
        })
      }

      const exportVault = () => {
        if (busy !== '' || blocked) return undefined
        if (vaultExportPass.length < 8) {
          setFeedback({ area: 'vaultExport', kind: 'error', text: t('vaultPassWeak') })
          return undefined
        }
        return run(
          'vault-export',
          'vaultExport',
          async () => {
            const data = await call('vault-export', { passphrase: vaultExportPass }, t)
            downloadFile(data.filename, data.content)
            setVaultExportPass('')
            const parts = [
              fmt(t('vaultExported'), { count: Array.isArray(data.refs) ? data.refs.length : 0, name: data.filename }),
            ]
            if (Array.isArray(data.skipped) && data.skipped.length > 0) {
              parts.push(fmt(t('vaultExportedSkipped'), { list: data.skipped.join(t('listSeparator')) }))
            }
            return parts.join('\n')
          },
          { refresh: false },
        )
      }

      const pickVaultFile = async (event) => {
        const file = event?.target?.files?.[0]
        try {
          if (event?.target) event.target.value = ''
        } catch {
          // resetting the input value only enables re-picking the same file
        }
        if (file === undefined || file === null) return
        if (busy !== '' || blocked) return
        try {
          const content = await file.text()
          setVaultFile({ fileName: file.name, content })
          setVaultPreview(null)
          setFeedback((current) => (current !== null && current.area === 'vaultImport' ? null : current))
        } catch (failure) {
          setFeedback({ area: 'vaultImport', kind: 'error', text: failureMessage(failure) })
        }
      }

      const previewVaultImport = () => {
        if (busy !== '' || blocked) return undefined
        if (vaultFile === null) {
          setFeedback({ area: 'vaultImport', kind: 'error', text: t('vaultFileRequired') })
          return undefined
        }
        if (vaultImportPass === '') {
          setFeedback({ area: 'vaultImport', kind: 'error', text: t('vaultPassRequired') })
          return undefined
        }
        return run(
          'vault-import',
          'vaultImport',
          async () => {
            try {
              const data = await call('vault-import', { content: vaultFile.content, passphrase: vaultImportPass }, t)
              setVaultPreview(data)
              return ''
            } catch (failure) {
              setVaultPreview(null)
              throw failure
            }
          },
          { refresh: false },
        )
      }

      const applyVaultImport = () => {
        if (busy !== '' || blocked) return undefined
        if (vaultPreview === null || vaultFile === null) return undefined
        return run('vault-import', 'vaultImport', async () => {
          const data = await call(
            'vault-import',
            {
              content: vaultFile.content,
              passphrase: vaultImportPass,
              apply: true,
              overwrite: Array.isArray(vaultPreview.conflicts) && vaultPreview.conflicts.length > 0,
            },
            t,
          )
          setVaultPreview(null)
          setVaultFile(null)
          setVaultImportPass('')
          // The preview block unmounts after a successful import; the preview
          // button is disabled by then, so park focus on the vault import title.
          focusLater('vaultImportTitle')
          return fmt(t('vaultImported'), {
            imported: Array.isArray(data.imported) ? data.imported.length : 0,
            overwritten: Array.isArray(data.overwritten) ? data.overwritten.length : 0,
          })
        })
      }

      const cancelVaultPreview = () => {
        if (busy !== '') return
        setVaultPreview(null)
        focusLater('vaultPreview')
      }

      const confirmNotice = () => {
        if (notice === null || busy !== '') return
        const current = notice
        setNotice(null)
        if (current.kind === 'export-full') {
          focusLater('exportTitle')
          if (current.action === 'copy') void copyExport(true)
          else void exportFile(true)
        } else if (current.kind === 'push') {
          focusLater('heroTitle')
          void push(true)
        } else if (current.kind === 'apply') {
          focusLater('heroTitle')
          void apply(true)
        } else if (current.kind === 'restore') {
          focusLater('backupsTitle')
          void restore(current.id)
        }
      }

      const cancelNotice = () => {
        if (notice === null || busy !== '') return
        const trigger = notice.trigger
        setNotice(null)
        focusLater(trigger)
      }

      // ── header ──────────────────────────────────────────────────────────
      const modeBadge = loading
        ? t('checking')
        : status === null
          ? null
          : isFile
            ? t('fileModeTag')
            : mode === 'lan'
              ? t('modeBadgeLan')
              : mode === 'managed'
                ? t('modeBadgeManaged')
                : null

      const header = h(
        'header',
        { style: styles.header },
        h(
          'h1',
          { style: styles.pageTitle },
          h(SyncIcon, { size: 20, active: false }),
          h('span', null, t('title')),
        ),
        modeBadge === null ? null : h('span', { style: styles.badge }, modeBadge),
        busy !== '' ? h('span', { role: 'status', 'aria-live': 'polite', style: styles.hintText }, t('busy')) : null,
        h(
          'button',
          {
            type: 'button',
            className: 'ps-btn ps-action',
            style: { ...styles.button, marginLeft: 'auto' },
            disabled: busy !== '',
            onClick: openSetup,
          },
          h(DashIcon, { kind: 'setup', size: 14 }),
          h('span', null, t('dashSetup')),
        ),
        h(
          'button',
          {
            type: 'button',
            className: 'ps-btn',
            style: styles.button,
            title: t('refreshHint'),
            disabled: busy !== '' || loading,
            onClick: () => {
              void headerRefresh()
            },
          },
          t('refresh'),
        ),
      )

      const tablist = h(
        'div',
        { role: 'tablist', 'aria-label': t('title'), style: styles.tablist },
        ...TABS.map(([id, key], index) => {
          const active = effectiveTab === id
          return h(
            'button',
            {
              key: id,
              type: 'button',
              role: 'tab',
              id: `ps-tab-${id}`,
              'aria-selected': active,
              'aria-controls': `ps-panel-${id}`,
              tabIndex: active ? 0 : -1,
              ref: (node) => {
                if (tabRefs.current) tabRefs.current[index] = node
              },
              className: 'ps-btn ps-tab',
              style: active ? styles.tabActive : styles.tab,
              onClick: () => setSelectedTab(id),
              onKeyDown: (event) => onTabKey(event, index),
            },
            h(DashIcon, { kind: id, size: 14 }),
            h('span', null, t(key)),
          )
        }),
      )

      // ── tab panels (only the active one is built) ───────────────────────
      let panelContent = null

      if (effectiveTab === 'sync') {
        const remote = status?.remote ?? null
        const localFiles = status?.local?.files ?? {}
        const localCount = Object.values(localFiles).filter(Boolean).length
        const matrixVisible =
          status !== null && !isFile && pageError === '' && status.configured === true && !status.remoteError

        let badgeKey = 'emptyState'
        let badgeColor = 'var(--dsw-alias-label-secondary)'
        let heroHint = t('hintEmpty')
        let heroExtra = null
        let heroExtraIsError = false
        let actions = []
        let primaryAction = null

        if (status === null) {
          if (loadFailed) {
            // The full error already sits in the page-level alert above the tabs.
            // Keep the hero short: no endless "checking" badge and no duplicate error.
            badgeKey = 'statusUnavailable'
            heroHint = t('statusUnavailableHint')
          } else {
            badgeKey = 'checking'
            heroHint = t('checkingHint')
          }
        } else if (isFile) {
          badgeKey = 'fileModeTag'
          heroHint = t('fileGuide')
          actions = ['goShare']
        } else if (status.configured !== true) {
          badgeKey = 'notConfiguredBadge'
          heroHint = t('notConfigured')
          heroExtra = t('notConfiguredHint')
        } else if (status.remoteError) {
          badgeKey = 'remoteUnreachable'
          badgeColor = 'var(--dsw-alias-state-error-primary)'
          heroHint = t('hintRemoteError')
          heroExtra = `${status.remoteError.code ?? 'error'}: ${status.remoteError.message ?? ''}`
          heroExtraIsError = true
        } else {
          badgeKey = stateLabels[state] ?? 'emptyState'
          badgeColor = stateColors[state] ?? 'var(--dsw-alias-label-secondary)'
          heroHint = t(stateHintKeys[state] ?? 'hintEmpty')
          if (state === 'empty' || state === 'remote-missing') actions = ['push']
          else if (state === 'local-ahead') actions = ['push', 'preview', 'apply']
          else if (state === 'remote-ahead' || state === 'never-synced') actions = ['apply', 'preview', 'push']
          else if (state === 'diverged') actions = ['preview', 'push', 'apply']
          else if (state === 'in-sync') actions = ['preview']
          else actions = ['push']
          if (state === 'empty' || state === 'remote-missing' || state === 'local-ahead') primaryAction = 'push'
          else if (state === 'remote-ahead' || state === 'never-synced') primaryAction = 'apply'
          else if (state === 'diverged') primaryAction = 'preview'
          else primaryAction = null
        }

        const actionButtons = actions.map((id) => {
          if (id === 'goShare') {
            return h(
              'button',
              {
                key: id,
                type: 'button',
                className: 'ps-btn ps-action',
                style: styles.primary,
                disabled: busy !== '',
                onClick: () => {
                  setSelectedTab('share')
                  // This button unmounts with the sync tab; keep focus on the tab we activated.
                  const node = tabRefs.current ? tabRefs.current[1] : undefined
                  if (node !== undefined && node !== null && typeof node.focus === 'function') node.focus()
                },
              },
              t('goShare'),
            )
          }
          const isPrimary = primaryAction === id
          const label = id === 'push' ? t('push') : id === 'preview' ? t('preview') : t('apply')
          const hint = id === 'push' ? t('pushHint') : id === 'preview' ? t('previewHint') : t('applyHint')
          const handler =
            id === 'push'
              ? () => {
                  void push(false)
                }
              : id === 'preview'
                ? () => {
                    void previewRemote()
                  }
                : () => {
                    void apply(false)
                  }
          return h(
            'button',
            {
              key: id,
              type: 'button',
              className: isPrimary ? 'ps-btn ps-action ps-primary' : 'ps-btn ps-action',
              style: isPrimary ? styles.primary : styles.button,
              title: hint,
              ref: setFocus(id),
              disabled: blocked,
              onClick: handler,
            },
            label,
          )
        })

        const hero = h(
          'section',
          { style: styles.card, 'aria-labelledby': 'ps-hero-title' },
          h(
            'h2',
            {
              id: 'ps-hero-title',
              ref: setFocus('heroTitle'),
              tabIndex: -1,
              style: { ...styles.heroBadge, color: badgeColor, borderColor: 'currentColor' },
            },
            h('span', { style: styles.dot, 'aria-hidden': 'true' }),
            t(badgeKey),
          ),
          h('p', { style: styles.body }, heroHint),
          heroExtra === null
            ? null
            : heroExtraIsError
              ? h('div', { role: 'alert', style: styles.errorBox }, heroExtra)
              : h('p', { style: styles.hintText }, heroExtra),
          actionButtons.length === 0 ? null : h('div', { style: styles.row }, ...actionButtons),
          notice !== null && notice.kind === 'push'
            ? h(NoticeBlock, {
                t,
                text: fmt(t('confirmPushBody'), { revision: notice.revision ?? '—' }),
                confirmLabel: t('confirmPushButton'),
                busy: blocked,
                onConfirm: confirmNotice,
                onCancel: cancelNotice,
              })
            : null,
          notice !== null && notice.kind === 'apply'
            ? h(NoticeBlock, {
                t,
                text:
                  (notice.state ?? state) === 'local-ahead'
                    ? t('confirmApplyLocalAhead')
                    : (notice.state ?? state) === 'remote-ahead'
                      ? t('confirmApplyRemoteAhead')
                      : t('confirmApplyBody'),
                confirmLabel: t('confirmApplyButton'),
                busy: blocked,
                onConfirm: confirmNotice,
                onCancel: cancelNotice,
              })
            : null,
          feedbackView('sync'),
        )

        const detailNodes = []
        if (status !== null) {
          detailNodes.push(h('dt', { key: 'profile-k', style: styles.kvKey }, t('profileLine')))
          detailNodes.push(
            h('dd', { key: 'profile-v', style: styles.kvValue }, `${status.profile ?? '—'} · ${status.profileDir ?? '—'}`),
          )
          if (!isFile) {
            detailNodes.push(h('dt', { key: 'account-k', style: styles.kvKey }, t('account')))
            detailNodes.push(
              h(
                'dd',
                { key: 'account-v', style: styles.kvValue },
                status.account?.signedIn === true
                  ? [status.account.name, status.account.userId].filter(Boolean).join(' · ') || '—'
                  : t('accountAnon'),
              ),
            )
            detailNodes.push(h('dt', { key: 'ns-k', style: styles.kvKey }, t('namespaceLabel')))
            detailNodes.push(
              h('dd', { key: 'ns-v', style: { ...styles.kvValue, ...styles.mono } }, status.namespace ?? '—'),
            )
          }
          detailNodes.push(h('dt', { key: 'local-k', style: styles.kvKey }, t('localLabel')))
          detailNodes.push(
            h(
              'dd',
              { key: 'local-v', style: styles.kvValue },
              `${localCount} ${t('files')} · ${String(status.local?.digest ?? '').slice(0, 10)}…`,
            ),
          )
          if (!isFile) {
            detailNodes.push(h('dt', { key: 'remote-k', style: styles.kvKey }, t('remoteLabel')))
            detailNodes.push(
              h(
                'dd',
                { key: 'remote-v', style: styles.kvValue },
                remote === null
                  ? t('remoteEmpty')
                  : `rev ${remote.revision} · ${relativeTime(remote.updatedAt ?? remote.createdAt)} · ${remote.device?.name ?? '—'}`,
              ),
            )
            detailNodes.push(h('dt', { key: 'last-k', style: styles.kvKey }, t('lastSync')))
            detailNodes.push(
              h(
                'dd',
                { key: 'last-v', style: styles.kvValue },
                status.lastSync === null || status.lastSync === undefined
                  ? '—'
                  : `rev ${status.lastSync.revision} · ${relativeTime(status.lastSync.at)} · ${status.lastSync.direction ?? ''}`,
              ),
            )
          }
        }
        const detailsCard =
          status === null
            ? null
            : h(
                'section',
                { style: styles.card },
                h(
                  'details',
                  { style: styles.details },
                  h('summary', { style: styles.summary }, t('statusDetails')),
                  h('dl', { style: styles.kv }, ...detailNodes),
                ),
              )

        const syncRows = (preview?.files ?? []).filter((row) => row.status !== 'same')
        const conflicts = syncRows.filter((row) => row.status === 'both').map((row) => row.name)
        const diffCard = matrixVisible
          ? h(
              'section',
              { style: styles.card },
              h('h2', { style: styles.sectionTitle }, t('diffSection')),
              h('p', { style: styles.hintText }, t('diffHint')),
              conflicts.length === 0
                ? null
                : h(
                    'div',
                    { role: 'alert', style: styles.dangerBox },
                    fmt(t('conflictWarn'), { list: conflicts.join(t('listSeparator')) }),
                  ),
              Array.isArray(preview?.requiredEnv) && preview.requiredEnv.length > 0
                ? h(
                    'div',
                    { role: 'alert', style: styles.warnBox },
                    fmt(t('requiredEnvLine'), { list: preview.requiredEnv.join(', ') }),
                  )
                : null,
              busy === 'preview' || previewLoading
                ? h('p', { style: styles.hintText, role: 'status', 'aria-live': 'polite' }, t('diffLoading'))
                : syncRows.length === 0
                  ? h(
                      'p',
                      { style: styles.hintText },
                      t(preview !== null ? 'previewClean' : remote === null ? 'diffEmptyNoRemote' : 'diffEmpty'),
                    )
                  : h(
                      'div',
                      null,
                      ...syncRows.map((row, index) =>
                        h(FileRow, {
                          key: row.name,
                          t,
                          row,
                          rowId: `ps-diff-${index}`,
                          diff: preview?.diffs?.[row.name],
                          open: openFile === row.name,
                          direction: t('directionHint'),
                          disabled: busy !== '',
                          onToggle: () => {
                            if (busy !== '') return
                            setOpenFile(openFile === row.name ? null : row.name)
                          },
                        }),
                      ),
                    ),
            )
          : null

        const syncApplyResult = applyResult !== null && applyResult.area === 'sync' ? applyResult : null
        const syncMissingEntries = Array.isArray(preview?.missing)
          ? preview.missing
          : syncApplyResult !== null && Array.isArray(syncApplyResult.failed)
            ? syncApplyResult.failed
            : []
        const syncManualPrompt =
          syncApplyResult !== null &&
          typeof syncApplyResult.manualPrompt === 'string' &&
          syncApplyResult.manualPrompt !== ''
            ? syncApplyResult.manualPrompt
            : typeof preview?.manualPrompt === 'string'
              ? preview.manualPrompt
              : ''
        const missingCard =
          matrixVisible && (syncMissingEntries.length > 0 || syncManualPrompt !== '')
            ? h(
                'section',
                { style: styles.card },
                h('h2', { style: styles.sectionTitle }, t('missingSection')),
                h('p', { style: styles.hintText }, t('missingHint')),
                h(MissingEntries, { t, entries: syncMissingEntries }),
                h(PromptBlock, {
                  t,
                  prompt: syncManualPrompt,
                  id: 'ps-prompt-sync',
                  copied: copiedMark === 'prompt',
                  busy: busy !== '',
                  onCopy: () => {
                    void copyPrompt('sync', syncManualPrompt)
                  },
                }),
              )
            : null

        panelContent = h('div', { style: styles.stack }, hero, diffCard, missingCard, detailsCard)
      } else if (effectiveTab === 'share') {
        const exportCard = h(
          'section',
          { style: styles.card, 'aria-labelledby': 'ps-export-title' },
          h(
            'h2',
            {
              id: 'ps-export-title',
              ref: setFocus('exportTitle'),
              tabIndex: -1,
              style: styles.sectionTitle,
            },
            t('exportTitle'),
          ),
          h('p', { style: styles.hintText }, t('shareIntro')),
          h(
            'div',
            { style: styles.row, role: 'group', 'aria-label': t('exportTier') },
            ...TIERS.map(([id, labelKey]) =>
              h(
                'button',
                {
                  key: id,
                  type: 'button',
                  className: 'ps-btn ps-action',
                  'aria-pressed': exportTier === id,
                  style: exportTier === id ? styles.tierActive : styles.tierIdle,
                  disabled: blocked,
                  onClick: () => selectTier(id),
                },
                t(labelKey),
              ),
            ),
          ),
          h(
            'p',
            { style: styles.hintText },
            t(exportTier === 'full' ? 'tierFullHint' : exportTier === 'team' ? 'tierTeamHint' : 'tierPublicHint'),
          ),
          h(
            'div',
            { style: styles.row },
            h(
              'button',
              {
                type: 'button',
                className: 'ps-btn ps-action',
                style: styles.primary,
                ref: setFocus('exportFile'),
                disabled: blocked,
                onClick: () => {
                  void exportFile(false)
                },
              },
              t('exportFile'),
            ),
            h(
              'button',
              {
                type: 'button',
                className: 'ps-btn ps-action',
                style: styles.button,
                ref: setFocus('exportCopy'),
                disabled: blocked,
                onClick: () => {
                  void copyExport(false)
                },
              },
              t('exportCopy'),
            ),
            exportTier === 'public'
              ? h(
                  'button',
                  {
                    type: 'button',
                    className: 'ps-btn ps-action',
                    style: styles.button,
                    disabled: blocked,
                    onClick: () => {
                      void copyReadable()
                    },
                  },
                  t('exportMarkdown'),
                )
              : null,
            exportTier === 'public'
              ? h(
                  'button',
                  {
                    type: 'button',
                    className: 'ps-btn ps-action',
                    style: styles.button,
                    disabled: blocked,
                    onClick: () => {
                      void downloadReadable()
                    },
                  },
                  t('downloadMarkdown'),
                )
              : null,
          ),
          notice !== null && notice.kind === 'export-full'
            ? h(NoticeBlock, {
                t,
                text: t('confirmExportBody'),
                confirmLabel: t('confirmExportButton'),
                busy: blocked,
                onConfirm: confirmNotice,
                onCancel: cancelNotice,
              })
            : null,
          feedbackView('shareExport'),
        )

        const ip = importPreview
        const importRows =
          ip !== null && ip.kind !== 'plugin-list' && Array.isArray(ip.files)
            ? ip.files.filter((row) => row.status !== 'same')
            : []
        const importMissingEntries = Array.isArray(ip?.missing) ? ip.missing : []
        let importPreviewBlock = null
        if (ip !== null) {
          const nodes = []
          if (ip.kind === 'plugin-list') {
            nodes.push(
              h(
                'h3',
                { key: 'title', style: styles.subTitle },
                fmt(t('pluginListPreview'), { count: Array.isArray(ip.file?.plugins) ? ip.file.plugins.length : 0 }),
              ),
            )
            nodes.push(h('p', { key: 'lead', style: styles.hintText }, t('pluginListHint')))
            nodes.push(
              h(
                'p',
                { key: 'summary', style: styles.body },
                fmt(t('importSummaryPlugins'), { plugins: Array.isArray(ip.missing) ? ip.missing.length : 0 }),
              ),
            )
            if (ip.requiresForce === false) {
              nodes.push(h('p', { key: 'nochange', style: styles.hintText }, t('importNoChangePlugins')))
            }
          } else {
            nodes.push(
              h('h3', { key: 'title', style: styles.subTitle }, fmt(t('importPreviewTitle'), { name: ip.fileName })),
            )
            nodes.push(
              h(
                'p',
                { key: 'source', style: styles.hintText },
                `${t('importFrom')}: ${ip.file?.device?.name ?? '—'} · `,
                h('span', { title: ip.file?.updatedAt ?? '' }, relativeTime(ip.file?.updatedAt)),
                ` · ${t('tierLabel')}: ${tierName(t, ip.file?.tier ?? 'full')}`,
              ),
            )
            if (ip.file?.tier === 'team') {
              nodes.push(h('p', { key: 'team', style: styles.hintText }, t('importTeamHint')))
            }
            if (ip.requiresAck === true) {
              nodes.push(h('div', { key: 'full', role: 'alert', style: styles.warnBox }, t('importFullHint')))
            }
            if (ip.requiresForce === false) {
              nodes.push(h('p', { key: 'nochange', style: styles.hintText }, t('importNoChange')))
            }
            nodes.push(
              h(
                'p',
                { key: 'summary', style: styles.body },
                fmt(t('importSummary'), {
                  written: (Array.isArray(ip.files) ? ip.files : []).filter(
                    (row) => row.status !== 'same' && row.status !== 'removed',
                  ).length,
                  kept: (Array.isArray(ip.files) ? ip.files : []).filter(
                    (row) => row.status === 'same' || row.status === 'removed',
                  ).length,
                  keys: Array.isArray(ip.requiredEnv) ? ip.requiredEnv.length : 0,
                  plugins: Array.isArray(ip.missing) ? ip.missing.length : 0,
                }),
              ),
            )
            if (Array.isArray(ip.file?.ignored) && ip.file.ignored.length > 0) {
              nodes.push(
                h(
                  'p',
                  { key: 'ignored', style: styles.hintText },
                  fmt(t('importIgnored'), { list: ip.file.ignored.join(t('listSeparator')) }),
                ),
              )
            }
          }
          if (Array.isArray(ip.requiredEnv) && ip.requiredEnv.length > 0) {
            nodes.push(
              h(
                'div',
                { key: 'env', role: 'alert', style: styles.warnBox },
                fmt(t('requiredEnvLine'), { list: ip.requiredEnv.join(', ') }),
              ),
            )
          }
          if (importRows.length > 0) {
            nodes.push(
              h(
                'div',
                { key: 'rows' },
                ...importRows.map((row, index) =>
                  h(FileRow, {
                    key: row.name,
                    t,
                    row,
                    rowId: `ps-import-diff-${index}`,
                    diff: ip.diffs?.[row.name],
                    open: openImportFile === row.name,
                    direction: t('directionHintImport'),
                    disabled: busy !== '',
                    onToggle: () => {
                      if (busy !== '') return
                      setOpenImportFile(openImportFile === row.name ? null : row.name)
                    },
                  }),
                ),
              ),
            )
          }
          if (importMissingEntries.length > 0) {
            nodes.push(h(MissingEntries, { key: 'missing', t, entries: importMissingEntries }))
          }
          nodes.push(h('p', { key: 'hint', style: styles.hintText }, t('importHint')))
          if (ip.requiresAck === true) {
            nodes.push(
              h(
                'label',
                { key: 'ack', style: { ...styles.row, gap: '6px', cursor: 'pointer', alignItems: 'flex-start' } },
                h('input', {
                  type: 'checkbox',
                  checked: riskAck,
                  disabled: blocked,
                  onChange: (event) => setRiskAck(event.target.checked),
                }),
                h('span', { style: styles.body }, t('riskAck')),
              ),
            )
          }
          nodes.push(
            h(
              'div',
              { key: 'actions', style: styles.row },
              h(
                'button',
                {
                  type: 'button',
                  className: 'ps-btn ps-action',
                  style: styles.danger,
                  disabled: blocked || ip.requiresForce === false || (ip.requiresAck === true && !riskAck),
                  onClick: () => {
                    void confirmImport()
                  },
                },
                ip.kind === 'plugin-list' ? t('importConfirmPlugins') : t('importConfirm'),
              ),
              h(
                'button',
                {
                  type: 'button',
                  className: 'ps-btn ps-action',
                  style: styles.button,
                  disabled: busy !== '',
                  onClick: cancelImport,
                },
                t('importCancel'),
              ),
            ),
          )
          importPreviewBlock = h('div', { id: 'ps-import-preview', style: styles.subCard }, ...nodes)
        }

        const importApply = applyResult !== null && applyResult.area === 'shareImport' ? applyResult : null
        const importFailedEntries =
          importApply !== null && Array.isArray(importApply.failed) ? importApply.failed : []
        const importPrompt =
          importApply !== null && typeof importApply.manualPrompt === 'string' ? importApply.manualPrompt : ''
        const importHelp =
          importApply !== null && (importFailedEntries.length > 0 || importPrompt !== '')
            ? h(
                'div',
                { style: styles.subCard },
                h('h3', { style: styles.subTitle }, t('missingSection')),
                h('p', { style: styles.hintText }, t('missingHint')),
                h(MissingEntries, { t, entries: importFailedEntries }),
                h(PromptBlock, {
                  t,
                  prompt: importPrompt,
                  id: 'ps-prompt-import',
                  copied: copiedMark === 'prompt',
                  busy: busy !== '',
                  onCopy: () => {
                    void copyPrompt('shareImport', importPrompt)
                  },
                }),
              )
            : null

        const importCard = h(
          'section',
          { style: styles.card, 'aria-labelledby': 'ps-import-title' },
          h('h2', { id: 'ps-import-title', style: styles.sectionTitle }, t('importTitle')),
          h('p', { style: styles.hintText }, t('importLead')),
          h(
            'div',
            { style: styles.row },
            h('input', {
              ref: importFileRef,
              type: 'file',
              accept: '.json,application/json',
              style: { display: 'none' },
              tabIndex: -1,
              'aria-hidden': 'true',
              'aria-label': t('importPick'),
              disabled: blocked,
              onChange: (event) => {
                void pickImportFile(event)
              },
            }),
            h(
              'button',
              {
                type: 'button',
                className: 'ps-btn ps-action',
                style: styles.button,
                ref: setFocus('importPick'),
                disabled: blocked,
                onClick: () => {
                  try {
                    importFileRef.current?.click?.()
                  } catch {
                    // the input remains the fallback; never throw from a click
                  }
                },
              },
              t('importPick'),
            ),
            h(
              'button',
              {
                type: 'button',
                className: 'ps-btn ps-action',
                style: styles.button,
                'aria-expanded': showPaste,
                'aria-controls': 'ps-import-paste',
                disabled: blocked,
                onClick: () => {
                  if (blocked) return
                  setShowPaste(!showPaste)
                },
              },
              t('importPaste'),
            ),
          ),
          showPaste
            ? h(
                'div',
                { id: 'ps-import-paste', style: styles.subCard },
                h('label', { htmlFor: 'ps-import-text', style: styles.label }, t('importPasteHint')),
                h('textarea', {
                  id: 'ps-import-text',
                  value: importText,
                  placeholder: t('importPastePlaceholder'),
                  spellCheck: false,
                  style: styles.textarea,
                  disabled: blocked,
                  onChange: (event) => setImportText(event.target.value),
                }),
                h(
                  'div',
                  { style: styles.row },
                  h(
                    'button',
                    {
                      type: 'button',
                      className: 'ps-btn ps-action',
                      style: styles.primary,
                      disabled: blocked || importText.trim() === '',
                      onClick: () => {
                        void beginImport(importText, t('pastedContent'))
                      },
                    },
                    t('importPreviewButton'),
                  ),
                ),
              )
            : null,
          importPreviewBlock,
          feedbackView('shareImport'),
          importHelp,
        )

        panelContent = h(
          'div',
          { style: styles.stack },
          isFile ? h('p', { style: styles.hintText }, t('hintFile')) : null,
          h('div', { style: styles.gridCards }, exportCard, importCard),
        )
      } else if (effectiveTab === 'backups') {
        const backups = status !== null && Array.isArray(status.backups) ? status.backups : []
        let backupBody = null
        if (status === null) {
          backupBody = loadFailed
            ? h('p', { style: styles.hintText }, t('statusUnavailableHint'))
            : h('p', { style: styles.hintText, role: 'status' }, t('checking'))
        } else if (backups.length === 0) {
          backupBody = h('p', { style: styles.hintText }, t('backupEmpty'))
        } else {
          backupBody = h(
            'div',
            { style: styles.stack },
            ...backups.map((backup) =>
              h(
                'div',
                { key: backup.id, style: styles.backupItem },
                h(
                  'div',
                  { style: styles.fileRow },
                  h(
                    'span',
                    { style: { ...styles.mono, overflowWrap: 'anywhere' }, title: backup.id },
                    relativeTime(backup.at),
                  ),
                  h(
                    'span',
                    { style: styles.hintText },
                    fmt(t('backupsLine'), { files: Array.isArray(backup.files) ? backup.files.length : 0 }),
                  ),
                  h(
                    'button',
                    {
                      type: 'button',
                      className: 'ps-btn ps-action',
                      style: { ...styles.button, marginLeft: 'auto' },
                      ref: setFocus(`restore:${backup.id}`),
                      disabled: busy !== '',
                      onClick: () => {
                        if (busy !== '') return
                        setNotice({ kind: 'restore', id: backup.id, trigger: `restore:${backup.id}` })
                      },
                    },
                    t('restore'),
                  ),
                ),
                notice !== null && notice.kind === 'restore' && notice.id === backup.id
                  ? h(
                      'div',
                      { style: styles.backupConfirm },
                      h(NoticeBlock, {
                        t,
                        text: t('confirmRestore'),
                        confirmLabel: t('confirmRestoreButton'),
                        busy: blocked,
                        onConfirm: confirmNotice,
                        onCancel: cancelNotice,
                      }),
                    )
                  : null,
              ),
            ),
          )
        }
        panelContent = h(
          'section',
          {
            style: styles.card,
            'aria-label': t('backupsSection'),
            ref: setFocus('backupsTitle'),
            tabIndex: -1,
          },
          h('p', { style: styles.hintText }, t('backupsHint')),
          feedbackView('backups'),
          backupBody,
        )
      } else if (effectiveTab === 'inventory') {
        const inventory = status?.inventory ?? null
        let inventoryBody = null
        if (status === null) {
          inventoryBody = loadFailed
            ? h('p', { style: styles.hintText }, t('statusUnavailableHint'))
            : h('p', { style: styles.hintText, role: 'status' }, t('checking'))
        } else if (inventory === null) {
          inventoryBody = h('p', { style: styles.hintText }, t('inventoryEmpty'))
        } else {
          const tiers = inventory.tiers ?? {}
          const excluded = inventory.excluded ?? {}
          const portability = inventory.portability ?? {
            dependencies: 0,
            autoInstallable: 0,
            manual: [],
            apiKeyEnv: [],
          }
          const full = tiers.full ?? { files: [], bytes: 0, bundles: 0, plugins: {}, apiKeyRefs: 0, jsExpressions: 0 }
          const team = tiers.team ?? { files: [], bytes: 0 }
          const pub = tiers.public ?? { plugins: 0, registry: 0, nonRegistry: 0 }
          const reasonText = (reason) =>
            t(
              reason === 'local-path'
                ? 'portabilityReasonLocal'
                : reason === 'git-or-url'
                  ? 'portabilityReasonGit'
                  : reason === 'invalid-name'
                    ? 'portabilityReasonInvalid'
                    : 'portabilityReasonOther',
            )
          const excludedRows = []
          if (excluded.credentials !== undefined) {
            excludedRows.push(
              h(
                'li',
                { key: 'credentials', style: styles.listItem },
                fmt(t('inventoryExcludedCredentials'), {
                  refs: excluded.credentials.referencedKeys,
                  bytes: formatBytes(excluded.credentials.bytes),
                  records:
                    excluded.credentials.records === null || excluded.credentials.records === undefined
                      ? '—'
                      : excluded.credentials.records,
                }),
              ),
            )
          }
          if (excluded.sessions !== undefined && excluded.sessions.exists && excluded.sessions.files > 0) {
            excludedRows.push(
              h(
                'li',
                { key: 'sessions', style: styles.listItem },
                fmt(t('inventoryExcludedSessions'), {
                  files: excluded.sessions.files,
                  bytes: formatBytes(excluded.sessions.bytes),
                }),
              ),
            )
          }
          if (excluded.attachments !== undefined && excluded.attachments.exists && excluded.attachments.files > 0) {
            excludedRows.push(
              h(
                'li',
                { key: 'attachments', style: styles.listItem },
                fmt(t('inventoryExcludedAttachments'), {
                  files: excluded.attachments.files,
                  bytes: formatBytes(excluded.attachments.bytes),
                }),
              ),
            )
          }
          if (excluded.workspace !== undefined && (excluded.workspace.projects > 0 || excluded.workspace.bytes > 0)) {
            excludedRows.push(
              h(
                'li',
                { key: 'workspace', style: styles.listItem },
                fmt(t('inventoryExcludedWorkspace'), {
                  projects: excluded.workspace.projects,
                  archived: excluded.workspace.archived,
                  pinned: excluded.workspace.pinned,
                  bytes: formatBytes(excluded.workspace.bytes),
                }),
              ),
            )
          }
          if (excluded.rewind !== undefined && excluded.rewind.exists && excluded.rewind.files > 0) {
            excludedRows.push(
              h(
                'li',
                { key: 'rewind', style: styles.listItem },
                fmt(t('inventoryExcludedRewind'), {
                  files: excluded.rewind.files,
                  bytes: formatBytes(excluded.rewind.bytes),
                }),
              ),
            )
          }
          if (excluded.memory !== undefined && excluded.memory.exists && excluded.memory.files > 0) {
            excludedRows.push(
              h(
                'li',
                { key: 'memory', style: styles.listItem },
                fmt(t('inventoryExcludedMemory'), {
                  docs: excluded.memory.docs,
                  files: excluded.memory.files,
                  bytes: formatBytes(excluded.memory.bytes),
                }),
              ),
            )
          }
          if (excluded.schedules !== undefined && excluded.schedules.tasks > 0) {
            excludedRows.push(
              h(
                'li',
                { key: 'schedules', style: styles.listItem },
                fmt(t('inventoryExcludedSchedules'), {
                  tasks: excluded.schedules.tasks,
                  bytes: formatBytes(excluded.schedules.bytes),
                }),
              ),
            )
          }
          if (excluded.storages !== undefined && excluded.storages.files > 0) {
            excludedRows.push(
              h(
                'li',
                { key: 'storages', style: styles.listItem },
                fmt(t('inventoryExcludedStorages'), {
                  files: excluded.storages.files,
                  bytes: formatBytes(excluded.storages.bytes),
                }),
              ),
            )
          }
          const manualList = Array.isArray(portability.manual) ? portability.manual : []
          const keyEnvList = Array.isArray(portability.apiKeyEnv) ? portability.apiKeyEnv : []
          inventoryBody = h(
            'div',
            { style: styles.stack },
            h('h3', { style: styles.subTitle }, t('inventoryTiersTitle')),
            h(
              'div',
              { style: styles.gridTiers },
              h(
                'div',
                { style: styles.subCard },
                h('h4', { style: styles.miniTitle }, t('tierNameFull')),
                h(
                  'p',
                  { style: styles.body },
                  fmt(t('inventoryFull'), {
                    files: Array.isArray(full.files) ? full.files.length : 0,
                    bytes: formatBytes(full.bytes),
                    bundles: full.bundles,
                    auto: full.plugins?.autoInstallable ?? 0,
                    manual: full.plugins?.manual ?? 0,
                    builtin: full.plugins?.builtin ?? 0,
                    keys: full.apiKeyRefs,
                    js: full.jsExpressions,
                  }),
                ),
              ),
              h(
                'div',
                { style: styles.subCard },
                h('h4', { style: styles.miniTitle }, t('tierNameTeam')),
                h(
                  'p',
                  { style: styles.body },
                  fmt(t('inventoryTeam'), {
                    files: Array.isArray(team.files) ? team.files.length : 0,
                    bytes: formatBytes(team.bytes),
                  }),
                ),
              ),
              h(
                'div',
                { style: styles.subCard },
                h('h4', { style: styles.miniTitle }, t('tierNamePublic')),
                h(
                  'p',
                  { style: styles.body },
                  fmt(t('inventoryPublic'), {
                    plugins: pub.plugins,
                    registry: pub.registry,
                    nonRegistry: pub.nonRegistry,
                  }),
                ),
              ),
            ),
            h(
              'div',
              { style: styles.subCard },
              h(
                'p',
                { style: styles.body },
                fmt(t('inventoryPortable'), {
                  deps: portability.dependencies,
                  auto: portability.autoInstallable,
                  manual: manualList.length,
                }),
              ),
              manualList.length === 0
                ? null
                : h(
                    'ul',
                    { style: styles.plainList },
                    ...manualList.map((entry, index) =>
                      h(
                        'li',
                        { key: `${entry.name}:${index}`, style: styles.listItem },
                        fmt(t('inventoryManual'), { name: entry.name, reason: reasonText(entry.reason) }),
                      ),
                    ),
                  ),
              keyEnvList.length === 0
                ? null
                : h('p', { style: styles.hintText }, fmt(t('inventoryCredRefs'), { list: keyEnvList.join(', ') })),
            ),
            h(
              'div',
              { style: styles.subCard },
              h('h3', { style: styles.subTitle }, t('inventoryExcludedTitle')),
              h('p', { style: styles.hintText }, t('inventoryExcludedHint')),
              excludedRows.length === 0
                ? h('p', { style: styles.hintText }, t('inventoryNoExcluded'))
                : h('ul', { style: styles.plainList }, ...excludedRows),
            ),
          )
        }
        panelContent = h(
          'section',
          { style: styles.card },
          h('h2', { style: styles.sectionTitle }, t('inventorySection')),
          h('p', { style: styles.hintText }, t('inventoryHint')),
          inventoryBody,
        )
      } else if (effectiveTab === 'vault') {
        const vaultExportCard = h(
          'section',
          { style: styles.card, 'aria-labelledby': 'ps-vault-export-title' },
          h('h3', { id: 'ps-vault-export-title', style: styles.subTitle }, t('vaultExportTitle')),
          h(
            'div',
            { style: styles.field },
            h('label', { htmlFor: 'ps-vault-export-pass', style: styles.label }, t('vaultExportPassLabel')),
            h('input', {
              id: 'ps-vault-export-pass',
              type: 'password',
              value: vaultExportPass,
              placeholder: t('vaultPassPlaceholder'),
              autoComplete: 'off',
              spellCheck: false,
              disabled: blocked,
              style: styles.input,
              onChange: (event) => setVaultExportPass(event.target.value),
            }),
          ),
          h(
            'div',
            { style: styles.row },
            h(
              'button',
              {
                type: 'button',
                className: 'ps-btn ps-action',
                style: styles.primary,
                disabled: blocked,
                onClick: () => {
                  void exportVault()
                },
              },
              t('vaultExport'),
            ),
          ),
          feedbackView('vaultExport'),
        )

        const vaultImportCard = h(
          'section',
          { style: styles.card, 'aria-labelledby': 'ps-vault-import-title' },
          h(
            'h3',
            {
              id: 'ps-vault-import-title',
              ref: setFocus('vaultImportTitle'),
              tabIndex: -1,
              style: styles.subTitle,
            },
            t('vaultImportTitle'),
          ),
          h(
            'div',
            { style: styles.row },
            h('input', {
              ref: vaultInputRef,
              type: 'file',
              accept: '.json,application/json',
              style: { display: 'none' },
              tabIndex: -1,
              'aria-hidden': 'true',
              'aria-label': t('vaultImportPick'),
              disabled: blocked,
              onChange: (event) => {
                void pickVaultFile(event)
              },
            }),
            h(
              'button',
              {
                type: 'button',
                className: 'ps-btn ps-action',
                style: styles.button,
                disabled: blocked,
                onClick: () => {
                  try {
                    vaultInputRef.current?.click?.()
                  } catch {
                    // never throw from a click
                  }
                },
              },
              t('vaultImportPick'),
            ),
            vaultFile === null
              ? null
              : h('span', { style: styles.hintText }, fmt(t('vaultFileSelected'), { name: vaultFile.fileName })),
          ),
          h(
            'div',
            { style: styles.field },
            h('label', { htmlFor: 'ps-vault-import-pass', style: styles.label }, t('vaultImportPassLabel')),
            h('input', {
              id: 'ps-vault-import-pass',
              type: 'password',
              value: vaultImportPass,
              placeholder: t('vaultPassPlaceholder'),
              autoComplete: 'off',
              spellCheck: false,
              disabled: blocked,
              style: styles.input,
              onChange: (event) => setVaultImportPass(event.target.value),
            }),
          ),
          h(
            'div',
            { style: styles.row },
            h(
              'button',
              {
                type: 'button',
                className: 'ps-btn ps-action',
                style: styles.primary,
                ref: setFocus('vaultPreview'),
                disabled: blocked || vaultFile === null || vaultImportPass === '',
                onClick: () => {
                  void previewVaultImport()
                },
              },
              t('vaultPreviewButton'),
            ),
          ),
          vaultPreview === null
            ? null
            : h(
                'div',
                { style: styles.confirmBox, role: 'group' },
                h(
                  'div',
                  { style: { whiteSpace: 'pre-wrap' } },
                  fmt(t('vaultPreviewText'), {
                    count: Array.isArray(vaultPreview.refs) ? vaultPreview.refs.length : 0,
                  }),
                ),
                Array.isArray(vaultPreview.conflicts) && vaultPreview.conflicts.length > 0
                  ? h(
                      'div',
                      null,
                      fmt(t('vaultConflicts'), { list: vaultPreview.conflicts.join(t('listSeparator')) }),
                    )
                  : null,
                h(
                  'ul',
                  { style: styles.plainList },
                  ...(Array.isArray(vaultPreview.refs) ? vaultPreview.refs : []).map((entry) =>
                    h(
                      'li',
                      { key: entry.name, style: styles.listItem },
                      `${entry.name} · ${entry.exists ? t('vaultExisting') : t('vaultNew')}`,
                    ),
                  ),
                ),
                h(
                  'div',
                  { style: styles.row },
                  h(
                    'button',
                    {
                      type: 'button',
                      className: 'ps-btn ps-action',
                      style: styles.danger,
                      disabled: blocked,
                      onClick: () => {
                        void applyVaultImport()
                      },
                    },
                    t('vaultApplyButton'),
                  ),
                  h(
                    'button',
                    {
                      type: 'button',
                      className: 'ps-btn ps-action',
                      style: styles.button,
                      disabled: busy !== '',
                      onClick: cancelVaultPreview,
                    },
                    t('cancel'),
                  ),
                ),
              ),
          feedbackView('vaultImport'),
        )

        panelContent = h(
          'div',
          { style: styles.stack },
          h(
            'div',
            { style: { display: 'flex', flexDirection: 'column', gap: '4px', minWidth: 0 } },
            h('h2', { style: styles.sectionTitle }, t('vaultSection')),
            h('p', { style: styles.hintText }, t('vaultHint')),
          ),
          h('div', { style: styles.gridCards }, vaultExportCard, vaultImportCard),
        )
      }

      // ── persistent dashboard + setup entry (visible on every tab) ──────────
      const dashInv = status?.inventory ?? null
      const dashFull = dashInv?.tiers?.full ?? null
      const dashExcluded = dashInv?.excluded ?? null
      const dashLocalBytes =
        (dashExcluded?.sessions?.bytes ?? 0) +
        (dashExcluded?.attachments?.bytes ?? 0) +
        (dashExcluded?.memory?.bytes ?? 0) +
        (dashExcluded?.rewind?.bytes ?? 0)
      const dashBackups = Array.isArray(status?.backups) ? status.backups.length : 0
      const dashModeLabel =
        mode === 'file'
          ? t('modeFile')
          : mode === 'lan'
            ? t('modeLan')
            : mode === 'managed'
              ? t('modeManaged')
              : t('modeFile')
      let dashHost = ''
      if (mode !== 'file' && typeof status?.settings?.serverUrl === 'string') {
        try {
          dashHost = new URL(status.settings.serverUrl).host
        } catch {
          dashHost = ''
        }
      }
      const dashDescription =
        mode === 'file'
          ? t('dashFileDesc')
          : status?.configured === false
            ? t('dashNotConfigured')
            : dashHost === ''
              ? t('dashNoHost')
              : fmt(t('dashServerDesc'), { host: dashHost })
      const dashStats = [
        {
          key: 'plugins',
          value: dashFull === null ? '—' : String(dashFull.bundles ?? 0),
          label: t('dashStatPlugins'),
          sub: fmt(t('dashStatPluginsSub'), {
            auto: dashFull?.plugins?.autoInstallable ?? 0,
            manual: dashFull?.plugins?.manual ?? 0,
          }),
        },
        {
          key: 'keys',
          value: dashFull === null ? '—' : String(dashFull.apiKeyRefs ?? 0),
          label: t('dashStatKeys'),
          sub: t('dashStatKeysSub'),
        },
        {
          key: 'backups',
          value: String(dashBackups),
          label: t('dashStatBackups'),
          sub: t('dashStatBackupsSub'),
        },
        {
          key: 'config',
          value: dashFull === null ? '—' : formatBytes(dashFull.bytes ?? 0),
          label: t('dashStatConfig'),
          sub: t('dashStatConfigSub'),
        },
        {
          key: 'local',
          value: dashInv === null ? '—' : formatBytes(dashLocalBytes),
          label: t('dashStatLocal'),
          sub: t('dashStatLocalSub'),
        },
      ]
      const dashFeatures = [
        ['sync', 'dashFeatureSyncTitle', 'dashFeatureSyncDesc'],
        ['share', 'dashFeatureShareTitle', 'dashFeatureShareDesc'],
        ['backups', 'dashFeatureBackupsTitle', 'dashFeatureBackupsDesc'],
        ['inventory', 'dashFeatureInventoryTitle', 'dashFeatureInventoryDesc'],
        ['vault', 'dashFeatureVaultTitle', 'dashFeatureVaultDesc'],
      ]
      const overviewBlock =
        status === null
          ? null
          : h(
              'section',
              { className: 'ps-dashboard', 'aria-label': t('dashTitle') },
              h(
                'div',
                { className: 'ps-dash-head' },
                h(
                  'div',
                  { style: { minWidth: 0, display: 'flex', flexDirection: 'column' } },
                  h('div', { className: 'ps-eyebrow' }, t('dashEyebrow')),
                  h('h2', { className: 'ps-dash-title' }, t('dashTitle')),
                  h('p', { className: 'ps-dash-desc' }, dashDescription),
                ),
                h('span', { className: 'ps-current-chip', style: { alignSelf: 'flex-start', marginTop: '2px' } }, dashModeLabel),
              ),
              feedbackView('overview'),
              h(
                'div',
                { className: 'ps-mode-grid', role: 'group', 'aria-label': t('modeSection') },
                ...MODES.map(([id, labelKey, tagKey]) =>
                  h(
                    'button',
                    {
                      key: `overview-mode:${id}`,
                      id: `ps-overview-mode-${id}`,
                      type: 'button',
                      className: `ps-mode-option${mode === id ? ' is-current' : ''}`,
                      'aria-current': mode === id ? 'true' : undefined,
                      disabled: busy !== '' || loading || loadFailed,
                      onClick: () => void switchModeFromOverview(id),
                    },
                    h(
                      'span',
                      { className: 'ps-mode-head' },
                      h(DashIcon, { kind: id, size: 16 }),
                      h('span', { className: 'ps-mode-title' }, t(labelKey)),
                      mode === id ? h('span', { className: 'ps-current-chip' }, t('dashCurrent')) : null,
                    ),
                    h(
                      'span',
                      { className: 'ps-mode-desc' },
                      t(id === 'file' ? 'dashModeDescFile' : id === 'lan' ? 'dashModeDescLan' : 'dashModeDescManaged'),
                    ),
                    h('span', { className: 'ps-stat-sub' }, t(tagKey)),
                  ),
                ),
              ),
              h(
                'div',
                { className: 'ps-stat-grid' },
                ...dashStats.map((stat) =>
                  h(
                    'div',
                    { key: `stat:${stat.key}`, className: 'ps-stat' },
                    h('div', { className: 'ps-stat-value' }, stat.value),
                    h('div', { className: 'ps-stat-label' }, stat.label),
                    h('div', { className: 'ps-stat-sub' }, stat.sub),
                  ),
                ),
              ),
              h(
                'div',
                { className: 'ps-feature-grid' },
                ...dashFeatures.map(([id, titleKey, descKey]) =>
                  h(
                    'button',
                    {
                      key: `feature:${id}`,
                      id: `ps-feature-${id}`,
                      type: 'button',
                      className: 'ps-feature',
                      disabled: busy !== '',
                      onClick: () => setSelectedTab(id),
                    },
                    h(
                      'span',
                      { className: 'ps-feature-head' },
                      h(DashIcon, { kind: id, size: 16 }),
                      h('span', { className: 'ps-feature-title' }, t(titleKey)),
                    ),
                    h('span', { className: 'ps-feature-desc' }, t(descKey)),
                  ),
                ),
              ),
            )

      const setupPanel =
        showSetup === false
          ? null
          : h(
              'section',
              { className: 'ps-setup-panel', 'aria-label': t('dashSetupTitle') },
              h(
                'div',
                { className: 'ps-setup-head' },
                h(
                  'div',
                  { style: { minWidth: 0 } },
                  h('h2', null, t('dashSetupTitle')),
                  h('p', null, t('dashSetupHint')),
                ),
                h(
                  'button',
                  {
                    type: 'button',
                    className: 'ps-btn',
                    style: styles.button,
                    onClick: closeSetup,
                  },
                  t('dashClose'),
                ),
              ),
              h(SyncSettings, { t, embedded: true, key: `setup:${setupModeBefore ?? ''}` }),
            )

      return h(
        'div',
        { className: 'ps-ui ps-root', style: styles.page },
        h('style', { dangerouslySetInnerHTML: { __html: PS_CSS } }),
        h(
          'div',
          { className: 'ps-inner', style: styles.pageInner },
          header,
          pageError === ''
            ? null
            : h(
                'div',
                { role: 'alert', style: styles.errorBox },
                fmt(t('statusLoadFailed'), { message: pageError }),
              ),
          setupPanel,
          overviewBlock,
          tablist,
          h(
            'div',
            {
              role: 'tabpanel',
              id: `ps-panel-${effectiveTab}`,
              'aria-labelledby': `ps-tab-${effectiveTab}`,
              tabIndex: 0,
              'aria-busy': busy !== '',
              style: styles.panel,
            },
            panelContent,
          ),
        ),
      )
    }

    // ── plugin settings page: mode + connection + pairing only ──────────────

    function SyncSettings({ t, onOpenPage, embedded = false }) {
      const [status, setStatus] = React.useState(null)
      const [loadError, setLoadError] = React.useState('')
      const [form, setForm] = React.useState({ serverUrl: '', syncKey: '', deviceName: '' })
      const [busy, setBusy] = React.useState('')
      const [newKey, setNewKey] = React.useState('')
      const [pairingOpen, setPairingOpen] = React.useState(false)
      const [pairingInput, setPairingInput] = React.useState('')
      const [confirmRegen, setConfirmRegen] = React.useState(false)
      const [feedback, setFeedback] = React.useState(null)
      const [copiedMark, setCopiedMark] = React.useState('')
      const [localChoice, setLocalChoice] = React.useState(() => {
        try {
          return window.localStorage.getItem(MODE_STORAGE_KEY) ?? ''
        } catch {
          return ''
        }
      })
      const mountedRef = React.useRef(true)
      const focusRefs = React.useRef({})

      const locked = busy !== '' || status === null || loadError !== ''
      const loading = status === null && loadError === ''
      // The server's status.mode is the source of truth for what is active.
      // The local preference only helps when an older host omits status.mode.
      const mode = status === null ? '' : validMode(status.mode) ? status.mode : resolveClientMode(status, localChoice)
      const hasKey = status?.settings?.hasKey === true

      const adopt = React.useCallback((data) => {
        setStatus(data)
        setForm((current) => ({
          ...current,
          serverUrl: current.serverUrl === '' ? (data.settings?.serverUrl ?? '') : current.serverUrl,
          deviceName: current.deviceName === '' ? (data.settings?.deviceName ?? '') : current.deviceName,
        }))
      }, [])

      React.useEffect(() => {
        mountedRef.current = true
        let cancelled = false
        ;(async () => {
          try {
            const data = await call('status', undefined, t)
            if (cancelled || !mountedRef.current) return
            adopt(data)
            setLoadError('')
          } catch (failure) {
            if (cancelled || !mountedRef.current) return
            setLoadError(failureMessage(failure))
          }
        })()
        return () => {
          cancelled = true
          mountedRef.current = false
        }
      }, [])

      // A stale localStorage preference (another window, an older build) must
      // never outvote the server mode; drop it once status tells us better.
      React.useEffect(() => {
        if (status === null || !validMode(status.mode)) return
        if (localChoice === '' || localChoice === status.mode) return
        setLocalChoice('')
        try {
          window.localStorage.removeItem(MODE_STORAGE_KEY)
        } catch {
          // preference only
        }
      }, [status, localChoice])

      function setFocus(name) {
        return (node) => {
          if (focusRefs.current) focusRefs.current[name] = node
        }
      }

      function focusLater(name) {
        if (typeof name !== 'string' || name === '') return
        setTimeout(() => {
          try {
            const node = focusRefs.current ? focusRefs.current[name] : undefined
            if (node !== undefined && node !== null && typeof node.focus === 'function') node.focus()
          } catch {
            // best-effort only
          }
        }, 0)
      }

      function markCopied(mark) {
        setCopiedMark(mark)
        setTimeout(() => {
          setCopiedMark((current) => (current === mark ? '' : current))
        }, 1500)
      }

      const retryLoad = async () => {
        if (busy !== '') return
        setBusy('refresh')
        try {
          const data = await call('status', undefined, t)
          adopt(data)
          setLoadError('')
        } catch (failure) {
          setLoadError(failureMessage(failure))
        } finally {
          setBusy('')
        }
      }

      async function runSettings(label, area, operation, options = {}) {
        if (locked || busy !== '') return undefined
        setBusy(label)
        setFeedback(null)
        setConfirmRegen(false)
        try {
          const result = await operation()
          if (options.reload === true) {
            try {
              const data = await call('status', undefined, t)
              adopt(data)
              setLoadError('')
            } catch (failure) {
              setLoadError(failureMessage(failure))
            }
          }
          if (typeof result === 'string' && result !== '') {
            setFeedback({ area, kind: 'success', text: result })
          }
          return result
        } catch (failure) {
          setFeedback({ area, kind: 'error', text: failureMessage(failure) })
          return undefined
        } finally {
          setBusy('')
        }
      }

      const chooseMode = async (next) => {
        if (locked || next === mode) return
        setBusy('mode')
        setFeedback(null)
        setConfirmRegen(false)
        try {
          await call('settings', { mode: next }, t)
        } catch (failure) {
          // Nothing changed on the server: keep the displayed mode, the
          // connection fields and the local preference exactly as they were.
          setFeedback({ area: 'settingsMode', kind: 'error', text: failureMessage(failure) })
          setBusy('')
          return
        }
        try {
          const data = await call('status', undefined, t)
          adopt(data)
          setLoadError('')
          // Only now, after the server accepted the mode, remember it locally.
          setLocalChoice(next)
          try {
            window.localStorage.setItem(MODE_STORAGE_KEY, next)
          } catch {
            // A blocked localStorage only costs the preference, not the page.
          }
        } catch (failure) {
          // The mode did change on the server, but the page could not re-read it:
          // show the page-level load error (with its retry) instead of pretending.
          setLoadError(failureMessage(failure))
        } finally {
          setBusy('')
        }
      }

      const save = () =>
        runSettings(
          'save',
          'settingsConn',
          async () => {
            await call(
              'settings',
              {
                serverUrl: form.serverUrl,
                deviceName: form.deviceName,
                ...(form.syncKey === '' ? {} : { syncKey: form.syncKey }),
              },
              t,
            )
            setForm((current) => ({ ...current, syncKey: '' }))
            return t('saved')
          },
          { reload: true },
        )

      const doGenerate = () =>
        runSettings(
          'keygen',
          'settingsConn',
          async () => {
            const data = await call('keygen', undefined, t)
            setNewKey(data.key)
            setForm((current) => ({ ...current, syncKey: '' }))
            return ''
          },
          { reload: true },
        )

      const generate = () => {
        if (locked) return
        if (hasKey) {
          setConfirmRegen(true)
          return
        }
        void doGenerate()
      }

      const confirmRegenNow = () => {
        if (locked) return
        setConfirmRegen(false)
        // The confirm block disappears; once the request settles (button enabled
        // again) hand focus back to the Regenerate button that opened it.
        void doGenerate().then(() => focusLater('generate'))
      }

      const cancelRegen = () => {
        setConfirmRegen(false)
        focusLater('generate')
      }

      const test = () =>
        runSettings('test', 'settingsConn', async () => {
          const data = await call('test', { serverUrl: form.serverUrl, syncKey: form.syncKey }, t)
          if (data.hasKey !== true) return t('testNoKey')
          return data.remoteExists === true ? `${t('testOk')} ${t('remoteExists')}` : `${t('testOk')} ${t('remoteNone')}`
        })

      const copyNewKey = async () => {
        if (locked || newKey === '') return
        const okCopy = await copyText(newKey)
        if (!okCopy) {
          setFeedback({ area: 'settingsKey', kind: 'error', text: t('copyFailed') })
          return
        }
        setFeedback((current) => (current !== null && current.area === 'settingsKey' ? null : current))
        markCopied('key')
      }

      const copyPairing = async () => {
        if (locked || busy !== '') return
        setBusy('pairing-copy')
        setFeedback(null)
        try {
          const url = (form.serverUrl || status?.settings?.serverUrl || '').trim()
          if (url === '') throw new Error(t('pairingNeedUrl'))
          if (newKey === '') throw new Error(t('pairingInvalid'))
          const text = ['DSH_PROFILE_SYNC_PAIRING_V1', `url=${url}`, `key=${newKey}`, `mode=${mode}`].join('\n')
          if (!(await copyText(text))) throw new Error(t('copyFailed'))
          setFeedback({ area: 'settingsKey', kind: 'warn', text: t('pairingCopied') })
        } catch (failure) {
          setFeedback({ area: 'settingsKey', kind: 'error', text: failureMessage(failure) })
        } finally {
          setBusy('')
        }
      }

      const closeNewKey = () => {
        if (locked) return
        setNewKey('')
        setFeedback((current) => (current !== null && current.area === 'settingsKey' ? null : current))
        // The whole one-time key block unmounts; the pairing toggle always exists.
        focusLater('pairingPaste')
      }

      const copyCommand = async () => {
        if (locked || mode === '' || mode === 'file') return
        const okCopy = await copyText(t(`${mode}Commands`))
        if (!okCopy) {
          setFeedback({ area: 'settingsMode', kind: 'error', text: t('copyFailed') })
          return
        }
        markCopied('command')
      }

      const applyPairing = () => {
        let appliedMode = null
        return runSettings(
          'pairing-apply',
          'settingsPairing',
          async () => {
            const parsed = parsePairing(pairingInput)
            if (parsed === null) throw new Error(t('pairingInvalid'))
            await call(
              'settings',
              {
                serverUrl: parsed.serverUrl,
                syncKey: parsed.syncKey,
                ...(parsed.mode === undefined ? {} : { mode: parsed.mode }),
              },
              t,
            )
            appliedMode = parsed.mode === undefined ? null : parsed.mode
            setForm((current) => ({ ...current, serverUrl: parsed.serverUrl, syncKey: '' }))
            setPairingInput('')
            setPairingOpen(false)
            setNewKey('')
            return t('pairingPasted')
          },
          { reload: true },
        ).then((result) => {
          if (result === undefined) return result
          // Success closed the paste box; focus its always-present toggle button.
          focusLater('pairingPaste')
          if (appliedMode !== null) {
            setLocalChoice(appliedMode)
            try {
              window.localStorage.setItem(MODE_STORAGE_KEY, appliedMode)
            } catch {
              // preference only
            }
          }
          return result
        })
      }

      const feedbackView = (area) =>
        feedback !== null && feedback.area === area ? h(Feedback, { kind: feedback.kind, text: feedback.text }) : null

      // ── sections ─────────────────────────────────────────────────────────
      const guideBlock = h(
        'div',
        { style: styles.callout },
        h('p', { style: styles.body }, onOpenPage ? t('settingsGuide') : t('settingsGuideNoLayout')),
        onOpenPage
          ? h(
              'div',
              { style: styles.row },
              h(
                'button',
                {
                  type: 'button',
                  className: 'ps-btn ps-action',
                  style: styles.button,
                  onClick: () => {
                    if (typeof onOpenPage === 'function') onOpenPage()
                  },
                },
                t('openSidebarPage'),
              ),
            )
          : null,
      )

      const modeCards = h(
        'div',
        { style: styles.modeRow, role: 'group', 'aria-label': t('modeSection') },
        ...MODES.map(([id, labelKey, tagKey]) =>
          h(
            'button',
            {
              key: id,
              type: 'button',
              className: 'ps-btn ps-action',
              'aria-pressed': mode === id,
              style: mode === id ? styles.modeActive : styles.modeIdle,
              disabled: locked,
              onClick: () => {
                void chooseMode(id)
              },
            },
            h(
              'span',
              { style: styles.modeLabel },
              `${t(labelKey)}${id === 'file' && mode !== 'file' ? ` · ${t('recommended')}` : ''}`,
            ),
            h('span', { style: styles.modeTag }, t(tagKey)),
            mode === id ? h('span', { style: styles.modeTag }, t('currentBadge')) : null,
          ),
        ),
      )

      const modeHelp =
        mode === ''
          ? null
          : h(
              'div',
              { style: { display: 'flex', flexDirection: 'column', gap: '8px', minWidth: 0 } },
              h('p', { style: styles.body }, t(`${mode}Guide`)),
              h('p', { style: styles.hintText }, t(`${mode}Note`)),
              mode === 'file'
                ? null
                : h(
                    'details',
                    { style: styles.details },
                    h('summary', { style: styles.summary }, t('deploymentHelp')),
                    h(
                      'div',
                      { style: { display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '8px', minWidth: 0 } },
                      h('p', { style: styles.label }, t('modeCommands')),
                      h('pre', { tabIndex: 0, style: styles.pre }, t(`${mode}Commands`)),
                      h(
                        'div',
                        { style: styles.row },
                        h(
                          'button',
                          {
                            type: 'button',
                            className: 'ps-btn ps-action',
                            style: styles.button,
                            disabled: locked,
                            onClick: () => {
                              void copyCommand()
                            },
                          },
                          copyLabel(t, copiedMark === 'command', 'commandCopied', 'copyCommand'),
                        ),
                      ),
                    ),
                  ),
            )

      const modeSection = h(
        'section',
        { style: styles.card, 'aria-labelledby': 'ps-settings-mode-title' },
        h('h4', { id: 'ps-settings-mode-title', style: styles.subTitle }, t('modeSection')),
        h('p', { style: styles.hintText }, t('modeHint')),
        modeCards,
        feedbackView('settingsMode'),
        modeHelp,
      )

      const newKeyBlock =
        newKey === ''
          ? null
          : h(
              'section',
              { style: styles.card },
              h('label', { htmlFor: 'ps-new-key', style: { ...styles.subTitle, display: 'block' } }, t('keyOnce')),
              h('p', { style: styles.hintText }, t('keyReady')),
              h('div', { style: styles.row },
                h('input', {
                  id: 'ps-new-key',
                  readOnly: true,
                  value: newKey,
                  spellCheck: false,
                  style: { ...styles.input, ...styles.mono, flex: '1 1 220px', minWidth: 0 },
                  onFocus: (event) => {
                    try {
                      event.target.select()
                    } catch {
                      // selection is a convenience only
                    }
                  },
                }),
              ),
              h(
                'div',
                { style: styles.row },
                h(
                  'button',
                  {
                    type: 'button',
                    className: 'ps-btn ps-action',
                    style: styles.button,
                    disabled: locked,
                    onClick: () => {
                      void copyNewKey()
                    },
                  },
                  copyLabel(t, copiedMark === 'key', 'keyCopied', 'keyCopy'),
                ),
                h(
                  'button',
                  {
                    type: 'button',
                    className: 'ps-btn ps-action',
                    style: styles.button,
                    disabled: locked,
                    onClick: () => {
                      void copyPairing()
                    },
                  },
                  t('pairingCopy'),
                ),
                h(
                  'button',
                  {
                    type: 'button',
                    className: 'ps-btn ps-action',
                    style: styles.button,
                    disabled: locked,
                    onClick: closeNewKey,
                  },
                  t('keyClose'),
                ),
              ),
              feedbackView('settingsKey'),
            )

      const connectionSection =
        mode === 'file'
          ? null
          : h(
              'section',
              { style: styles.card, 'aria-labelledby': 'ps-settings-conn-title' },
              h('h4', { id: 'ps-settings-conn-title', style: styles.subTitle }, t('serverSection')),
              h(
                'div',
                { style: styles.gridFields },
                h(
                  Field,
                  {
                    id: 'ps-server-url',
                    label: t('serverUrl'),
                    hint: t('serverUrlHint'),
                    hintId: 'ps-server-url-hint',
                  },
                  h('input', {
                    id: 'ps-server-url',
                    style: styles.input,
                    value: form.serverUrl,
                    placeholder: 'https://…',
                    spellCheck: false,
                    autoComplete: 'off',
                    'aria-describedby': 'ps-server-url-hint',
                    disabled: locked,
                    onChange: (event) => setForm((current) => ({ ...current, serverUrl: event.target.value })),
                  }),
                ),
                h(
                  Field,
                  { id: 'ps-device-name', label: t('deviceName') },
                  h('input', {
                    id: 'ps-device-name',
                    style: styles.input,
                    value: form.deviceName,
                    autoComplete: 'off',
                    disabled: locked,
                    onChange: (event) => setForm((current) => ({ ...current, deviceName: event.target.value })),
                  }),
                ),
              ),
              h(
                'div',
                { style: styles.field },
                h('label', { htmlFor: 'ps-sync-key', style: styles.label }, t('syncKey')),
                h(
                  'div',
                  { style: styles.row },
                  h('input', {
                    id: 'ps-sync-key',
                    type: 'password',
                    style: { ...styles.input, flex: '1 1 200px', minWidth: 0 },
                    value: form.syncKey,
                    placeholder: hasKey ? '••••••••' : '',
                    autoComplete: 'off',
                    spellCheck: false,
                    'aria-describedby': 'ps-sync-key-hint',
                    disabled: locked,
                    onChange: (event) => setForm((current) => ({ ...current, syncKey: event.target.value })),
                  }),
                  h(
                    'button',
                    {
                      type: 'button',
                      className: 'ps-btn ps-action',
                      style: styles.button,
                      ref: setFocus('generate'),
                      disabled: locked,
                      onClick: generate,
                    },
                    hasKey ? t('regenerate') : t('generate'),
                  ),
                ),
                h('span', { id: 'ps-sync-key-hint', style: styles.hintText }, t('syncKeyHint')),
                hasKey ? h('span', { style: styles.hintText }, t('keySaved')) : null,
              ),
              confirmRegen
                ? h(
                    'div',
                    { style: styles.confirmBox, role: 'group' },
                    h('div', { style: { whiteSpace: 'pre-wrap' } }, t('confirmRegenKey')),
                    h(
                      'div',
                      { style: styles.row },
                      h(
                        'button',
                        {
                          type: 'button',
                          className: 'ps-btn ps-action',
                          style: styles.danger,
                          disabled: locked,
                          onClick: confirmRegenNow,
                        },
                        t('confirmRegenKeyButton'),
                      ),
                      h(
                        'button',
                        {
                          type: 'button',
                          className: 'ps-btn ps-action',
                          style: styles.button,
                          disabled: locked,
                          onClick: cancelRegen,
                        },
                        t('cancel'),
                      ),
                    ),
                  )
                : null,
              feedbackView('settingsConn'),
              h(
                'div',
                { style: styles.row },
                h(
                  'button',
                  {
                    type: 'button',
                    className: 'ps-btn ps-action',
                    style: styles.primary,
                    disabled: locked,
                    onClick: () => {
                      void save()
                    },
                  },
                  t('save'),
                ),
                h(
                  'button',
                  {
                    type: 'button',
                    className: 'ps-btn ps-action',
                    style: styles.button,
                    disabled: locked,
                    onClick: () => {
                      void test()
                    },
                  },
                  t('test'),
                ),
                busy === '' || busy.startsWith('pairing')
                  ? null
                  : h('span', { role: 'status', 'aria-live': 'polite', style: styles.hintText }, t('busy')),
              ),
            )

      const pairingSection = h(
        'section',
        { style: styles.card, 'aria-labelledby': 'ps-settings-pairing-title' },
        h('h4', { id: 'ps-settings-pairing-title', style: styles.subTitle }, t('pairingSection')),
        h('p', { style: styles.hintText }, t('pairingHelp')),
        newKey === '' ? h('p', { style: styles.hintText }, t('pairingNeedNewKey')) : null,
        h(
          'div',
          { style: styles.row },
          h(
            'button',
            {
              type: 'button',
              className: 'ps-btn ps-action',
              style: styles.button,
              'aria-expanded': pairingOpen,
              'aria-controls': 'ps-pairing-box',
              ref: setFocus('pairingPaste'),
              disabled: locked,
              onClick: () => {
                if (locked) return
                setPairingOpen(!pairingOpen)
              },
            },
            t('pairingPaste'),
          ),
        ),
        pairingOpen
          ? h(
              'div',
              { id: 'ps-pairing-box', style: styles.subCard },
              h('label', { htmlFor: 'ps-pairing-input', style: styles.label }, t('pairingPasteHint')),
              h('textarea', {
                id: 'ps-pairing-input',
                style: styles.textarea,
                value: pairingInput,
                placeholder: t('pairingPlaceholder'),
                spellCheck: false,
                disabled: locked,
                onChange: (event) => setPairingInput(event.target.value),
              }),
              h(
                'div',
                { style: styles.row },
                h(
                  'button',
                  {
                    type: 'button',
                    className: 'ps-btn ps-action',
                    style: styles.primary,
                    disabled: locked || pairingInput.trim() === '',
                    onClick: () => {
                      void applyPairing()
                    },
                  },
                  t('pairingApply'),
                ),
                busy.startsWith('pairing')
                  ? h('span', { role: 'status', 'aria-live': 'polite', style: styles.hintText }, t('busy'))
                  : null,
              ),
            )
          : null,
        feedbackView('settingsPairing'),
      )

      return h(
        'div',
        { className: 'ps-ui ps-settings-root', style: styles.settingsRoot },
        h('style', { dangerouslySetInnerHTML: { __html: PS_CSS } }),
        h(
          'div',
          { className: 'ps-settings', style: styles.settingsInner },
          embedded ? null : h('h3', { style: styles.settingsTitle }, t('settingsTitle')),
          loading
            ? h(
                'div',
                { role: 'status', 'aria-live': 'polite', style: styles.callout },
                h('p', { style: styles.body }, `${t('checking')} ${t('checkingHint')}`),
              )
            : null,
          loadError === ''
            ? null
            : h(
                'div',
                { style: { display: 'flex', flexDirection: 'column', gap: '8px', minWidth: 0 } },
                h(
                  'div',
                  { role: 'alert', style: styles.errorBox },
                  fmt(t('statusLoadFailed'), { message: loadError }),
                ),
                h(
                  'div',
                  { style: styles.row },
                  h(
                    'button',
                    {
                      type: 'button',
                      className: 'ps-btn ps-action',
                      style: styles.button,
                      disabled: busy !== '',
                      onClick: () => {
                        void retryLoad()
                      },
                    },
                    t('refresh'),
                  ),
                ),
              ),
          embedded ? null : guideBlock,
          modeSection,
          newKeyBlock,
          connectionSection,
          pairingSection,
        ),
      )
    }

    /** Translate function that follows the active host locale for slot metadata (label thunk). */
    function makeLabelTranslate(ctx) {
      let bound
      try {
        if (ctx.locale !== undefined && ctx.locale !== null && typeof ctx.locale.bind === 'function') {
          bound = ctx.locale.bind(NS)
        }
      } catch {
        bound = undefined
      }
      return function translate(key) {
        let active = ''
        try {
          const snap =
            ctx.locale !== undefined && ctx.locale !== null && typeof ctx.locale.getLocale === 'function'
              ? ctx.locale.getLocale()
              : ctx.locale !== undefined && ctx.locale !== null && typeof ctx.locale.getSnapshot === 'function'
                ? ctx.locale.getSnapshot()
                : null
          if (snap !== null && snap !== undefined && typeof snap.active === 'string') active = snap.active
          else if (ctx.locale !== undefined && ctx.locale !== null && typeof ctx.locale.active === 'string') {
            active = ctx.locale.active
          }
        } catch {
          active = ''
        }
        if (active !== '') {
          const dict = dictionaries[active] ?? dictionaries[active.split('-')[0]]
          if (dict !== undefined && typeof dict[key] === 'string') return dict[key]
        }
        if (typeof bound === 'function') {
          try {
            const value = bound(key)
            if (typeof value === 'string' && value !== '') return value
          } catch {
            // fall through to the bundled dictionaries
          }
        }
        const fallback = dictionaries.zh[key] ?? dictionaries.en[key]
        return typeof fallback === 'string' ? fallback : key
      }
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        const disposers = []
        for (const language of Object.keys(dictionaries)) {
          disposers.push(ctx.locale.register(NS, language, dictionaries[language]))
        }
        const labelT = makeLabelTranslate(ctx)
        const slotT = (props) => (props !== null && props !== undefined && typeof props.t === 'function' ? props.t : labelT)

        // `layout` stays optional: a profile without the service still activates,
        // it just loses the "open the sidebar page" shortcut.
        let layoutService = null
        try {
          if (ctx.layout !== undefined && ctx.layout !== null && typeof ctx.layout.selectPanel === 'function') {
            layoutService = ctx.layout
          }
        } catch {
          layoutService = null
        }
        if (layoutService === null) {
          try {
            const service = typeof ctx.get === 'function' ? ctx.get('layout') : undefined
            if (service !== undefined && service !== null && typeof service.selectPanel === 'function') {
              layoutService = service
            }
          } catch {
            layoutService = null
          }
        }
        const openPage =
          layoutService === null
            ? null
            : () => {
                try {
                  layoutService.selectPanel(PANEL_ID)
                } catch {
                  // navigation is the host's job; never throw from a click
                }
              }

        disposers.push(
          ctx.slots.inject('plugins.bundle.config', () =>
            ctx.slots.register(
              { name: 'plugins.bundle.config', key: PANEL_ID, locale: NS },
              (props) => {
                const t = slotT(props)
                return props !== null && props !== undefined && props.view === 'summary'
                  ? h('span', null, t('summary'))
                  : h(SyncSettings, { t, onOpenPage: openPage })
              },
            ),
          ),
        )
        disposers.push(
          ctx.slots.inject('sidebar.panellist', () =>
            ctx.slots.register(
              {
                name: 'sidebar.panellist',
                id: PANEL_ID,
                order: 5,
                label: () => labelT('navLabel'),
                locale: NS,
              },
              (props) => h(SyncIcon, props !== null && props !== undefined ? props : {}),
            ),
          ),
        )
        disposers.push(
          ctx.slots.inject('main', () =>
            ctx.slots.register(
              { name: 'main', key: PANEL_ID, locale: NS },
              (props) => {
                const t = slotT(props)
                return h(ProfileSyncPage, { t })
              },
            ),
          ),
        )

        return () => {
          for (const dispose of disposers) {
            try {
              if (typeof dispose === 'function') dispose()
            } catch {
              // keep disposing the remaining registrations
            }
          }
        }
      },
    }
  },
})
