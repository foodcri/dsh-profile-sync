/**
 * dsh-profile-sync — browser half.
 *
 * Renders the sync settings/status panel on the bundle's page in the sidebar's
 * Plugins list, and talks to the host through the plugin's own /profile-sync
 * routes. No build step: the module loader accepts plain functions.
 */
window.__ModuleLoader__.load({
  id: 'dsh-profile-sync',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    const dictionaries = {
      zh: {
        summary: '按 DeepSeek 账号同步插件和配置',
        title: '配置同步',
        intro: '把这台电脑的 profile 配置（插件清单、cordis.patch.yml、provider 设置）同步到你的同步服务，另一台电脑登录同一个账号后即可取回。会话记录、插件数据和 API Key 不在同步范围内。',
        fileIntro: '文件方式：不连接服务器，也不需要登录账号。把配置导出成文件发给另一台电脑，在那台电脑导入即可。只包含 package.json、cordis.patch.yml、pnpm-workspace.yaml；会话记录、插件数据和 API Key 不在文件里。',
        modeSection: '使用方式（三选一）',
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
        lanCommands: '# 1) 在一台常开的电脑上（装过 DSH 就有 Node）\nnode "<插件目录>/worker/dev-server.js" --host 0.0.0.0 --port 8787 --data "<数据目录>"\n\n# 2) 查这台机器的内网 IP\nWindows: ipconfig    macOS: ipconfig getifaddr en0    Linux: hostname -I\n\n# 3) 在下面「服务地址」填 http://<那个IP>:8787\n# 提示：HTTP 明文会暴露同步密钥，跨网络请配 HTTPS 或 Tailscale',
        managedCommands: '# Cloudflare Workers\ncd "<插件目录>/worker"\nnpx wrangler login\nnpx wrangler kv namespace create DSH_PROFILE_SYNC\n# 把返回的 id 填进 wrangler.toml\nnpx wrangler deploy\n# 再到 Cloudflare 后台绑一个自定义域名，例如 sync.example.com\n\n# 或者任意 VPS（自己加 HTTPS 反代）\nnode worker/dev-server.js --port 8787 --data /var/lib/dsh-profile-sync',
        copyCommand: '复制命令',
        commandCopied: '命令已复制',
        fileNote: '文件方式不连接服务器：导出/导入都在下方的「分享与导入」里完成。',
        fileModeActions: '导出 / 导入在下面的「分享与导入」里。',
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
        emptyState: '空',
        lastSync: '上次同步',
        profileLine: '当前 profile',
        refresh: '刷新',
        refreshHint: '手动刷新状态（远端不可达时会提示）',
        hintEmpty: '尚未同步 · 下一步：推送本机',
        hintNeverSynced: '这台电脑从未同步 · 下一步：先预览，再确认应用',
        hintLocalAhead: '本地有改动 · 下一步：推送本机（应用远端会先要求确认）',
        hintRemoteAhead: '远端有更新 · 下一步：应用远端（先自动备份）',
        hintDiverged: '两端都改过 · 先看差异，再选用本地还是远端',
        hintInSync: '本地与远端一致 · 无需操作',
        hintFile: '文件方式 · 导出 / 导入在下方「分享与导入」完成',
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
        diffHint: '下面只列出有差异的文件；「两边都改」就是冲突，应用前请点开看清楚。',
        diffEmpty: '暂无差异。点「预览远端」查看与远端的差异。',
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
        missingSection: '需要手动安装的插件',
        missingHint: '这些插件没法自动装到这台机器上，复制下面的提示词发给我（或任意会话里的 AI）即可。',
        promptLabel: '安装提示词',
        copyPrompt: '复制提示词',
        promptCopied: '已复制提示词',
        localInstallTag: '本地目录',
        noMissing: '没有需要手动安装的插件。',
        conflictWarn: '本地和远端都改过这些文件，直接应用会丢掉本地改动：{list}',
        shareSection: '分享与导入',
        shareIntro: '导出分三档：换自己另一台电脑用「完整迁移」，给队友用「团队分享」，公开发到网上用「公开清单」。都不含存放在 DSH 凭据库里的 API Key；直接写进 cordis.patch.yml 的手写密钥会随完整迁移文件外传。',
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
        inventoryFull: '完整配置迁移（full）：{files} 个文件（{bytes}）· 插件 {bundles} 个（可自动装 {auto} / 需手动 {manual} / 内置 {builtin}）· API Key 引用 {keys} 项 · !!js {js} 处',
        inventoryTeam: '团队分享（team）：{files} 个文件（{bytes}）· 不含 cordis.patch.yml、provider 与插件设置 · 已剥离设备名/ID',
        inventoryPublic: '公开清单（public）：{plugins} 个插件（registry 版本 {registry} · 仅名称 {nonRegistry}）· 不含内置 bundle',
        inventoryPortable: '换机可移植性：依赖 {deps} 个，registry 版本可自动安装 {auto} 个；不会自动安装 {manual} 个',
        inventoryManual: '{name}（{reason}）',
        inventoryCredRefs: '配置中 apiKeyEnv 引用的凭据名：{list}',
        inventoryExcludedTitle: '不会随配置快照走的数据（本机现状）',
        inventoryExcludedHint: '配置快照（包括 full）不包含以下数据；需要时按各自方式单独携带。',
        inventoryExcludedCredentials: 'API Key / 登录凭据：配置引用 {refs} 项；凭据文件 {bytes}；授权记录 {records} 条 → 不在配置快照里；API Key 可用下方保险箱加密带到新电脑',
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
      },
      en: {
        summary: 'Sync plugins and config through your DeepSeek account',
        title: 'Profile sync',
        intro: 'Uploads this profile\'s declarative config (bundle list, cordis.patch.yml, provider settings) to your sync service, so another machine signed into the same account can pull it. Sessions, plugin data and API keys are not synced.',
        fileIntro: 'File mode: no server and no account login. Export the config to a file, send it to the other machine, and import it there. Only package.json, cordis.patch.yml and pnpm-workspace.yaml travel; sessions, plugin data and API keys stay out.',
        modeSection: 'How to sync (pick one)',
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
        lanCommands: '# 1) on an always-on machine (DSH ships Node)\nnode "<plugin-dir>/worker/dev-server.js" --host 0.0.0.0 --port 8787 --data "<data-dir>"\n\n# 2) find this machine\'s private IP\nWindows: ipconfig    macOS: ipconfig getifaddr en0    Linux: hostname -I\n\n# 3) set "Service URL" below to http://<that IP>:8787\n# Plain HTTP exposes the sync key; use HTTPS or Tailscale across untrusted networks',
        managedCommands: '# Cloudflare Workers\ncd "<plugin-dir>/worker"\nnpx wrangler login\nnpx wrangler kv namespace create DSH_PROFILE_SYNC\n# put the returned id into wrangler.toml\nnpx wrangler deploy\n# then bind a custom domain in the Cloudflare dashboard, e.g. sync.example.com\n\n# or any VPS (add your own HTTPS reverse proxy)\nnode worker/dev-server.js --port 8787 --data /var/lib/dsh-profile-sync',
        copyCommand: 'Copy commands',
        commandCopied: 'Commands copied',
        fileNote: 'File mode does not connect to a server: export and import live in "Share and import" below.',
        fileModeActions: 'Export and import live in "Share and import" below.',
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
        emptyState: 'Empty',
        lastSync: 'Last sync',
        profileLine: 'Current profile',
        refresh: 'Refresh',
        refreshHint: 'Refresh status manually (reports when the remote is unreachable)',
        hintEmpty: 'Not synced yet · next: Push this machine',
        hintNeverSynced: 'This machine never synced · next: Preview, then apply',
        hintLocalAhead: 'Local changes · next: Push this machine (Apply asks first)',
        hintRemoteAhead: 'Remote is newer · next: Apply remote (backup first)',
        hintDiverged: 'Both sides changed · review the diff, then choose local or remote',
        hintInSync: 'Local and remote match · no action needed',
        hintFile: 'File mode · export / import in "Share and import" below',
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
        missingSection: 'Plugins that need a manual install',
        missingHint: 'These cannot be installed here automatically. Copy the prompt below and send it to me (or any AI session).',
        promptLabel: 'Install prompt',
        copyPrompt: 'Copy prompt',
        promptCopied: 'Prompt copied',
        localInstallTag: 'local directory',
        noMissing: 'Nothing needs a manual install.',
        conflictWarn: 'Both sides changed these files; applying would drop the local edits: {list}',
        shareSection: 'Share and import',
        shareIntro: 'Three tiers: Full migration for your own other computer, Team share for teammates, Public list for posting online. None includes API keys stored in the DSH credential store; keys typed directly into cordis.patch.yml travel with a Full migration.',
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
        inventoryFull: 'Full config migration (full): {files} files ({bytes}) · {bundles} plugins (auto {auto} / manual {manual} / builtin {builtin}) · {keys} API-key refs · {js} !!js expression(s)',
        inventoryTeam: 'Team share (team): {files} files ({bytes}) · no cordis.patch.yml, provider or plugin settings · device name/ID stripped',
        inventoryPublic: 'Public list (public): {plugins} plugins (registry versions {registry} · name-only {nonRegistry}) · built-in bundles excluded',
        inventoryPortable: 'Portability: {deps} dependencies; {auto} registry versions auto-install; {manual} cannot install automatically',
        inventoryManual: '{name} ({reason})',
        inventoryCredRefs: 'apiKeyEnv credential names referenced by config: {list}',
        inventoryExcludedTitle: 'Data that stays out of the config snapshot',
        inventoryExcludedHint: 'The config snapshot (even full) does not carry these. Use a dedicated path for each.',
        inventoryExcludedCredentials: 'API keys / credentials: {refs} referenced; credential file {bytes}; {records} records → not in config snapshots; carry API keys with the encrypted vault below',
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
      },
    }

    const styles = {
      root: { display: 'flex', flexDirection: 'column', gap: '16px', color: 'var(--dsw-alias-label-primary)' },
      header: { display: 'flex', alignItems: 'center', gap: '10px' },
      title: { fontSize: '15px', fontWeight: 600, margin: 0 },
      badge: {
        fontSize: '11px',
        padding: '2px 8px',
        borderRadius: '999px',
        border: '1px solid var(--dsw-alias-border-l1)',
        color: 'var(--dsw-alias-label-secondary)',
      },
      intro: { fontSize: '12px', lineHeight: 1.6, color: 'var(--dsw-alias-label-secondary)', margin: 0 },
      section: {
        border: '1px solid var(--dsw-alias-border-l1)',
        borderRadius: '10px',
        background: 'var(--dsw-alias-bg-layer-1)',
        padding: '12px',
        display: 'flex',
        flexDirection: 'column',
        gap: '10px',
      },
      sectionTitle: { fontSize: '12px', fontWeight: 600, color: 'var(--dsw-alias-label-secondary)' },
      modeIdle: {
        flex: '1 1 0',
        minWidth: '150px',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'flex-start',
        gap: '2px',
        padding: '8px 10px',
        textAlign: 'left',
        color: 'var(--dsw-alias-label-primary)',
        background: 'var(--dsw-alias-bg-layer-2)',
        border: '1px solid var(--dsw-alias-border-l1)',
        borderRadius: '8px',
        cursor: 'pointer',
      },
      modeActive: {
        flex: '1 1 0',
        minWidth: '150px',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'flex-start',
        gap: '2px',
        padding: '8px 10px',
        textAlign: 'left',
        color: 'var(--dsw-alias-label-primary)',
        background: 'var(--dsw-alias-bg-layer-1)',
        border: '1px solid var(--dsw-alias-brand-primary)',
        boxShadow: 'inset 0 0 0 1px var(--dsw-alias-brand-primary)',
        borderRadius: '8px',
        cursor: 'pointer',
      },
      modeLabel: { fontSize: '12px', fontWeight: 600 },
      modeTag: { fontSize: '10px', color: 'var(--dsw-alias-label-tertiary)' },
      modeGuide: { fontSize: '12px', lineHeight: 1.6, color: 'var(--dsw-alias-label-secondary)' },
      grid: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' },
      field: { display: 'flex', flexDirection: 'column', gap: '4px', minWidth: 0 },
      label: { fontSize: '11px', color: 'var(--dsw-alias-label-secondary)' },
      input: {
        height: '28px',
        padding: '0 8px',
        fontSize: '12px',
        color: 'var(--dsw-alias-label-primary)',
        background: 'var(--dsw-alias-bg-base)',
        border: '1px solid var(--dsw-alias-border-l1)',
        borderRadius: '6px',
        outline: 'none',
        minWidth: 0,
      },
      hint: { fontSize: '11px', color: 'var(--dsw-alias-label-tertiary)' },
      row: { display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' },
      button: {
        height: '28px',
        padding: '0 12px',
        fontSize: '12px',
        color: 'var(--dsw-alias-label-primary)',
        background: 'var(--dsw-alias-bg-layer-2)',
        border: '1px solid var(--dsw-alias-border-l1)',
        borderRadius: '6px',
        cursor: 'pointer',
      },
      primary: {
        height: '28px',
        padding: '0 12px',
        fontSize: '12px',
        // Text is always the theme's ink color: `bg-base` is a surface token and
        // can collapse onto a brand-colored fill in a themed profile.
        color: 'var(--dsw-alias-label-primary)',
        background: 'var(--dsw-alias-bg-layer-2)',
        border: '1px solid var(--dsw-alias-brand-primary)',
        borderRadius: '6px',
        cursor: 'pointer',
        fontWeight: 600,
      },
      danger: {
        height: '28px',
        padding: '0 12px',
        fontSize: '12px',
        color: 'var(--dsw-alias-state-error-primary)',
        background: 'var(--dsw-alias-bg-layer-2)',
        border: '1px solid var(--dsw-alias-state-error-primary)',
        borderRadius: '6px',
        cursor: 'pointer',
        fontWeight: 600,
      },
      kv: { display: 'grid', gridTemplateColumns: '86px 1fr', gap: '6px 10px', fontSize: '12px' },
      key: { color: 'var(--dsw-alias-label-secondary)' },
      value: { color: 'var(--dsw-alias-label-primary)', wordBreak: 'break-all' },
      mono: { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontSize: '11px' },
      error: { fontSize: '12px', color: 'var(--dsw-alias-state-error-primary)', whiteSpace: 'pre-wrap' },
      ok: { fontSize: '12px', color: 'var(--dsw-alias-state-success-primary)', whiteSpace: 'pre-wrap' },
      warn: {
        fontSize: '12px',
        color: 'var(--dsw-alias-state-warn-primary)',
        border: '1px solid var(--dsw-alias-state-warn-primary)',
        borderRadius: '8px',
        padding: '8px 10px',
        lineHeight: 1.5,
      },
      dangerBox: {
        fontSize: '12px',
        color: 'var(--dsw-alias-state-error-primary)',
        border: '1px solid var(--dsw-alias-state-error-primary)',
        borderRadius: '8px',
        padding: '8px 10px',
        lineHeight: 1.5,
        display: 'flex',
        flexDirection: 'column',
        gap: '6px',
      },
      list: { margin: 0, paddingLeft: '18px', fontSize: '12px', lineHeight: 1.6 },
      fileRow: {
        display: 'flex',
        alignItems: 'center',
        gap: '8px',
        padding: '6px 0',
        borderTop: '1px solid var(--dsw-alias-border-l1)',
        fontSize: '12px',
      },
      fileName: { flex: '1 1 auto', fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontSize: '11px' },
      tag: { fontSize: '10px', padding: '1px 6px', borderRadius: '999px', border: '1px solid currentColor' },
      pre: {
        margin: 0,
        padding: '8px',
        maxHeight: '260px',
        overflow: 'auto',
        border: '1px solid var(--dsw-alias-border-l1)',
        borderRadius: '8px',
        background: 'var(--dsw-alias-bg-base)',
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
        fontSize: '11px',
        lineHeight: 1.5,
        whiteSpace: 'pre',
        color: 'var(--dsw-alias-label-primary)',
      },
      prompt: {
        width: '100%',
        minHeight: '120px',
        padding: '8px',
        border: '1px solid var(--dsw-alias-border-l1)',
        borderRadius: '8px',
        background: 'var(--dsw-alias-bg-base)',
        color: 'var(--dsw-alias-label-primary)',
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
        fontSize: '11px',
        lineHeight: 1.5,
        resize: 'vertical',
        boxSizing: 'border-box',
      },
    }

    /** Resolve one host route against the page base (reverse-proxy and shell safe). */
    function routeUrl(action) {
      return new URL(`profile-sync/api/${action}`, document.baseURI)
    }

    async function call(action, body) {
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
        throw new Error(`无法连接本机 Host：${error instanceof Error ? error.message : String(error)}`)
      }
      const payload = await response.json().catch(() => ({}))
      if (payload?.ok !== true) {
        const error = new Error(payload?.error?.message ?? `请求失败（HTTP ${response.status}）`)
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
      anchor.style.display = 'none'
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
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

    const MODE_STORAGE_KEY = 'dsh-profile-sync:mode'

    /** The mode to show, from the host, the last local choice, or the address. */
    function resolveClientMode(status, localChoice) {
      if (localChoice === 'file' || localChoice === 'lan' || localChoice === 'managed') return localChoice
      if (status?.mode === 'file' || status?.mode === 'lan' || status?.mode === 'managed') return status.mode
      const url = status?.settings?.serverUrl ?? ''
      if (url === '') return 'file'
      return isLocalAddress(url) ? 'lan' : 'managed'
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

    function Field({ label, hint, children }) {
      return h(
        'div',
        { style: styles.field },
        h('label', { style: styles.label }, label),
        children,
        hint === undefined ? null : h('span', { style: styles.hint }, hint),
      )
    }

    function FileRow({ t, row, diff, open, onToggle, direction }) {
      const label = t(fileLabels[row.status] ?? 'fileUnknown')
      const color = fileColors[row.status] ?? 'var(--dsw-alias-label-secondary)'
      const counts =
        diff === undefined || (diff.added === 0 && diff.removed === 0)
          ? ''
          : ` +${diff.added} −${diff.removed}`
      return h(
        'div',
        null,
        h(
          'div',
          { style: styles.fileRow },
          h('span', { style: styles.fileName }, row.name),
          h('span', { style: { ...styles.tag, color } }, label),
          h('span', { style: styles.hint }, counts),
          h(
            'button',
            {
              type: 'button',
              style: styles.button,
              disabled: diff === undefined || diff.text === '',
              onClick: onToggle,
            },
            open ? t('hideDiff') : t('showDiff'),
          ),
        ),
        open
          ? h(
              'div',
              { style: { paddingBottom: '8px' } },
              h('div', { style: styles.hint }, direction ?? t('directionHint')),
              h('pre', { style: styles.pre }, diff?.text ?? ''),
            )
          : null,
      )
    }

    function Panel({ t }) {
      const [status, setStatus] = React.useState(null)
      const [form, setForm] = React.useState({ serverUrl: '', syncKey: '', deviceName: '' })
      const [busy, setBusy] = React.useState('')
      const [error, setError] = React.useState('')
      const [message, setMessage] = React.useState('')
      const [notice, setNotice] = React.useState(null)
      const [newKey, setNewKey] = React.useState('')
      const [copied, setCopied] = React.useState(false)
      const [preview, setPreview] = React.useState(null)
      const [applyResult, setApplyResult] = React.useState(null)
      const [openFile, setOpenFile] = React.useState(null)
      const [promptCopied, setPromptCopied] = React.useState(false)
      const [importPreview, setImportPreview] = React.useState(null)
      const [importText, setImportText] = React.useState('')
      const [showPaste, setShowPaste] = React.useState(false)
      const [openImportFile, setOpenImportFile] = React.useState(null)
      const [riskAck, setRiskAck] = React.useState(false)
      const [exportTier, setExportTier] = React.useState('team')
      const [cmdCopied, setCmdCopied] = React.useState(false)
      const [pairingOpen, setPairingOpen] = React.useState(false)
      const [pairingInput, setPairingInput] = React.useState('')
      const [lastChecked, setLastChecked] = React.useState(null)
      const [resultAnchor, setResultAnchor] = React.useState('top')
      const [vaultPass, setVaultPass] = React.useState('')
      const [vaultFile, setVaultFile] = React.useState(null)
      const [vaultPreview, setVaultPreview] = React.useState(null)
      const [modeChoice, setModeChoice] = React.useState(() => {
        try {
          return window.localStorage.getItem(MODE_STORAGE_KEY) ?? ''
        } catch {
          return ''
        }
      })
      const fileInputRef = React.useRef(null)
      const vaultInputRef = React.useRef(null)

      const refresh = React.useCallback(async () => {
        try {
          const data = await call('status')
          setStatus(data)
          setLastChecked(new Date().toISOString())
          setForm((current) => ({
            ...current,
            serverUrl: current.serverUrl === '' ? (data.settings?.serverUrl ?? '') : current.serverUrl,
            deviceName: current.deviceName === '' ? (data.settings?.deviceName ?? '') : current.deviceName,
          }))
          setError('')
          return data
        } catch (failure) {
          setError(failure instanceof Error ? failure.message : String(failure))
          return undefined
        }
      }, [])

      React.useEffect(() => {
        void refresh()
      }, [refresh])

      // A conflict is only meaningful against the remote snapshot, so fetch the
      // preview automatically whenever the state says the two sides differ.
      const state = status?.state ?? 'empty'
      const mode = resolveClientMode(status, modeChoice)
      const chooseMode = async (next) => {
        if (next === mode || busy !== '') return
        setModeChoice(next)
        try {
          window.localStorage.setItem(MODE_STORAGE_KEY, next)
        } catch {
          // A blocked localStorage only costs the preference, not the panel.
        }
        setBusy('mode')
        setError('')
        setMessage('')
        setNotice(null)
        try {
          await call('settings', { mode: next })
          setPreview(null)
          setImportPreview(null)
          await refresh()
        } catch (failure) {
          setError(failure instanceof Error ? failure.message : String(failure))
        } finally {
          setBusy('')
        }
      }
      React.useEffect(() => {
        if (mode === 'file') return undefined
        if (state !== 'diverged' && state !== 'remote-ahead' && state !== 'never-synced' && state !== 'local-ahead') return undefined
        let cancelled = false
        call('pull', {})
          .then((data) => {
            if (!cancelled) setPreview(data)
          })
          .catch(() => {
            // The status section already shows the remote error; a failed
            // auto-preview must not replace it.
          })
        return () => {
          cancelled = true
        }
      }, [state, status?.remote?.revision, mode])

      async function run(label, operation, options = {}) {
        setBusy(label)
        setError('')
        setMessage('')
        setNotice(null)
        const anchor =
          label === 'refresh'
            ? 'top'
            : label === 'restore'
              ? 'backups'
              : label === 'export' || label === 'import'
                ? 'share'
                : label.startsWith('vault')
                  ? 'vault'
                  : label === 'save' || label === 'test' || label === 'keygen' || label.startsWith('pairing')
                    ? 'server'
                    : 'actions'
        setResultAnchor(anchor)
        try {
          const result = await operation()
          if (typeof result === 'string' && result !== '') setMessage(result)
          // Export/copy are local and read-only; skip the status round-trip.
          if (options.refresh !== false) await refresh()
          return result
        } catch (failure) {
          if (options.refresh !== false) await refresh()
          setError(failure instanceof Error ? failure.message : String(failure))
          return undefined
        } finally {
          setBusy('')
        }
      }

      const save = () =>
        run('save', async () => {
          await call('settings', {
            serverUrl: form.serverUrl,
            deviceName: form.deviceName,
            ...(form.syncKey === '' ? {} : { syncKey: form.syncKey }),
          })
          setForm((current) => ({ ...current, syncKey: '' }))
          return t('saved')
        })

      const doGenerate = () =>
        run('keygen', async () => {
          const data = await call('keygen')
          setNewKey(data.key)
          setForm((current) => ({ ...current, syncKey: '' }))
          return t('keyReady')
        })

      const generate = () => {
        if (busy !== '') return
        if (status?.settings?.hasKey === true) {
          setNotice({ kind: 'regen-key' })
          return
        }
        void doGenerate()
      }

      const test = () =>
        run('test', async () => {
          const data = await call('test', { serverUrl: form.serverUrl, syncKey: form.syncKey })
          if (data.hasKey !== true) return t('testNoKey')
          return data.remoteExists === true ? `${t('testOk')} ${t('remoteExists')}` : `${t('testOk')} ${t('remoteNone')}`
        })

      const push = (force) =>
        run('push', async () => {
          try {
            const data = await call('push', { force: force === true })
            setPreview(null)
            setApplyResult(null)
            return fmt(t('pushed'), data)
          } catch (failure) {
            if (failure.code === 'confirmation-required') {
              setNotice({ kind: 'push', revision: failure.details?.remoteRevision })
              return ''
            }
            if (failure.code === 'remote-changed' && failure.details?.state === 'diverged') {
              setNotice({ kind: 'push', revision: failure.details?.remoteRevision, diverged: true })
              return ''
            }
            throw failure
          }
        })

      const previewRemote = (quiet) =>
        run('preview', async () => {
          const data = await call('pull', {})
          setPreview(data)
          setApplyResult(null)
          if (quiet === true) return ''
          const changed = Array.isArray(data.diff?.changed) ? data.diff.changed.length : 0
          const added = Array.isArray(data.diff?.added) ? data.diff.added.length : 0
          if (changed + added === 0) return t('previewClean')
          return fmt(t('previewReady'), { revision: data.remote?.revision, changed, added })
        })

      const apply = (force) =>
        run('apply', async () => {
          try {
            const data = await call('pull', {
              apply: true,
              force: force === true,
              expectedLocalDigest: preview?.local?.digest,
              expectedRemoteRevision: preview?.remote?.revision,
            })
            setApplyResult(data)
            setPreview(null)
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
            if (failure.code === 'confirmation-required') {
              setNotice({ kind: 'apply', state: failure.details?.state })
              return ''
            }
            if (failure.code === 'stale-preview') setPreview(null)
            throw failure
          }
        })

      const exportFile = (confirmed = false) => {
        if (exportTier === 'full' && confirmed !== true) {
          setMessage('')
          setNotice({ kind: 'export-full', action: 'file' })
          return undefined
        }
        return run('export', async () => {
          const data = await call('export', { tier: exportTier })
          if (data.warning) return data.warning
          downloadFile(data.filename, data.content)
          const tier = data.tier ?? exportTier
          const files = Array.isArray(data.files) ? data.files.length : 0
          const detail =
            tier === 'public'
              ? fmt(t('exportDetailPublic'), { bundles: data.bundles ?? 0 })
              : fmt(t(tier === 'team' ? 'exportDetailTeam' : 'exportDetailFull'), { files, bundles: data.bundles ?? 0 })
          return fmt(t('exportDone'), { name: data.filename, tier: tierName(t, tier), detail })
        }, { refresh: false })
      }

      const copyExport = (confirmed = false) => {
        if (exportTier === 'full' && confirmed !== true) {
          setMessage('')
          setNotice({ kind: 'export-full', action: 'copy' })
          return undefined
        }
        return run('export', async () => {
          const data = await call('export', { tier: exportTier })
          if (data.warning) throw new Error(data.warning)
          if (!(await copyText(data.content))) throw new Error(t('copyFailed'))
          return t('exportCopied')
        }, { refresh: false })
      }

      const copyReadable = () =>
        run('export', async () => {
          const data = await call('export', { tier: 'public' })
          if (data.warning) throw new Error(data.warning)
          if (typeof data.markdown !== 'string' || data.markdown === '') return '没有可读清单内容。'
          if (!(await copyText(data.markdown))) throw new Error(t('copyFailed'))
          return t('markdownCopied')
        }, { refresh: false })

      const downloadReadable = () =>
        run('export', async () => {
          const data = await call('export', { tier: 'public' })
          if (data.warning) throw new Error(data.warning)
          if (typeof data.markdown !== 'string' || data.markdown === '') return '没有可读清单内容。'
          const name = String(data.filename ?? 'dsh-profile-plugins.json').replace(/\.json$/i, '') + '.md'
          downloadFile(name, data.markdown, 'text/markdown;charset=utf-8')
          return fmt(t('markdownDownloaded'), { name })
        }, { refresh: false })

      const copyPairing = () =>
        run('pairing-copy', async () => {
          const url = (form.serverUrl || status?.settings?.serverUrl || '').trim()
          if (url === '') throw new Error(t('pairingNeedUrl'))
          if (newKey === '') throw new Error(t('pairingInvalid'))
          const text = [
            'DSH_PROFILE_SYNC_PAIRING_V1',
            `url=${url}`,
            `key=${newKey}`,
            `mode=${mode}`,
          ].join('\n')
          if (!(await copyText(text))) throw new Error(t('copyFailed'))
          return t('pairingCopied')
        }, { refresh: false })

      const applyPairing = () =>
        run('pairing-apply', async () => {
          const parsed = parsePairing(pairingInput)
          if (parsed === null) throw new Error(t('pairingInvalid'))
          await call('settings', {
            serverUrl: parsed.serverUrl,
            syncKey: parsed.syncKey,
            ...(parsed.mode === undefined ? {} : { mode: parsed.mode }),
          })
          if (parsed.mode !== undefined) {
            setModeChoice(parsed.mode)
            try {
              window.localStorage.setItem(MODE_STORAGE_KEY, parsed.mode)
            } catch {
              // preference only
            }
          }
          setForm((current) => ({ ...current, serverUrl: parsed.serverUrl, syncKey: '' }))
          setPairingInput('')
          setPairingOpen(false)
          setNewKey('')
          return t('pairingPasted')
        })

      const beginImport = (content, fileName) =>
        run('import', async () => {
          const data = await call('import', { content, fileName })
          setImportPreview({ ...data, content, fileName })
          setRiskAck(false)
          setImportText('')
          setShowPaste(false)
          return ''
        })

      const pickImportFile = async (event) => {
        const file = event.target.files?.[0]
        event.target.value = ''
        if (file === undefined) return
        await beginImport(await file.text(), file.name)
      }

      const confirmImport = () =>
        run('import', async () => {
          if (importPreview === null) return ''
          let data
          try {
            data = await call('import', {
              content: importPreview.content,
              fileName: importPreview.fileName,
              apply: true,
              force: true,
              acknowledgeRisk: importPreview.requiresAck === true ? riskAck === true : true,
              expectedLocalDigest: importPreview.local?.digest,
            })
          } catch (failure) {
            if (failure.code === 'stale-preview') setImportPreview(null)
            throw failure
          }
          const name = data.importedFrom === '' ? importPreview.fileName : data.importedFrom
          setImportPreview(null)
          setRiskAck(false)
          setApplyResult({ failed: data.failed ?? [], manualPrompt: data.manualPrompt ?? '' })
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
              : fmt(t('importDone'), { name, backup: data.backupPath }),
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

      const restore = (id) =>
        run('restore', async () => {
          const data = await call('restore', { id })
          setPreview(null)
          setImportPreview(null)
          return fmt(t('restored'), { id, backup: data.backupPath })
        })

      const exportVault = () =>
        run('vault-export', async () => {
          if (vaultPass.length < 8) throw new Error(t('vaultPassWeak'))
          const data = await call('vault-export', { passphrase: vaultPass })
          downloadFile(data.filename, data.content)
          setVaultPass('')
          const parts = [fmt(t('vaultExported'), { count: data.refs.length, name: data.filename })]
          if (Array.isArray(data.skipped) && data.skipped.length > 0) {
            parts.push(fmt(t('vaultExportedSkipped'), { list: data.skipped.join(', ') }))
          }
          return parts.join('\n')
        }, { refresh: false })

      const pickVaultFile = async (event) => {
        const file = event.target.files?.[0]
        event.target.value = ''
        if (file === undefined) return
        try {
          const content = await file.text()
          setVaultFile({ fileName: file.name, content })
          setVaultPreview(null)
          setError('')
          setMessage('')
          setNotice(null)
          setResultAnchor('vault')
        } catch (failure) {
          setError(failure instanceof Error ? failure.message : String(failure))
        }
      }

      const previewVaultImport = () =>
        run('vault-import', async () => {
          if (vaultFile === null) throw new Error(t('vaultFileRequired'))
          if (vaultPass === '') throw new Error(t('vaultPassRequired'))
          const data = await call('vault-import', { content: vaultFile.content, passphrase: vaultPass })
          setVaultPreview(data)
          return ''
        }, { refresh: false })

      const applyVaultImport = () =>
        run('vault-import', async () => {
          if (vaultPreview === null || vaultFile === null) return ''
          const data = await call('vault-import', {
            content: vaultFile.content,
            passphrase: vaultPass,
            apply: true,
            overwrite: (vaultPreview.conflicts ?? []).length > 0,
          })
          setVaultPreview(null)
          setVaultFile(null)
          setVaultPass('')
          return fmt(t('vaultImported'), {
            imported: (data.imported ?? []).length,
            overwritten: (data.overwritten ?? []).length,
          })
        }, { refresh: false })

      const cancelVaultPreview = () => {
        setVaultPreview(null)
        setError('')
        setMessage('')
      }

      const stateLabel = t(stateLabels[state] ?? 'emptyState')
      const localFiles = status?.local?.files ?? {}
      const localCount = Object.values(localFiles).filter(Boolean).length
      const remote = status?.remote
      const rows = (preview?.files ?? []).filter((row) => row.status !== 'same')
      const conflicts = rows.filter((row) => row.status === 'both').map((row) => row.name)
      const manualEntries = applyResult?.failed ?? []
      const manualPrompt =
        applyResult?.manualPrompt !== undefined && applyResult.manualPrompt !== ''
          ? applyResult.manualPrompt
          : preview?.manualPrompt ?? ''
      const missingCount = Array.isArray(preview?.missing) ? preview.missing.length : manualEntries.length
      const inSync = state === 'in-sync'
      const loading = status === null
      const primaryAction =
        state === 'empty' || state === 'local-ahead' || state === 'remote-missing'
          ? 'push'
          : state === 'remote-ahead' || state === 'never-synced'
            ? 'apply'
            : state === 'diverged'
              ? 'preview'
              : null
      const stateHint = loading
        ? t('checkingHint')
        : mode === 'file'
          ? t('hintFile')
          : status?.remoteError
            ? t('hintRemoteError')
            : t(stateHintKeys[state] ?? 'hintEmpty')
      const badgeLabel = loading
        ? t('checking')
        : status?.remoteError
          ? t('remoteUnreachable')
          : mode === 'file'
            ? t('fileModeTag')
            : stateLabel

      let noticeText = ''
      let noticeButton = ''
      let noticeAction = null
      if (notice?.kind === 'push') {
        noticeText = fmt(t('confirmPushBody'), { revision: notice.revision ?? '—' })
        noticeButton = t('confirmPushButton')
        noticeAction = () => void push(true)
      } else if (notice?.kind === 'apply') {
        noticeText =
          (notice.state ?? state) === 'local-ahead'
            ? t('confirmApplyLocalAhead')
            : (notice.state ?? state) === 'remote-ahead'
              ? t('confirmApplyRemoteAhead')
              : t('confirmApplyBody')
        noticeButton = t('confirmApplyButton')
        noticeAction = () => void apply(true)
      } else if (notice?.kind === 'export-full') {
        noticeText = t('confirmExportBody')
        noticeButton = t('confirmExportButton')
        noticeAction = () => (notice.action === 'copy' ? copyExport(true) : exportFile(true))
      } else if (notice?.kind === 'regen-key') {
        noticeText = t('confirmRegenKey')
        noticeButton = t('confirmRegenKeyButton')
        noticeAction = () => void doGenerate()
      } else if (notice?.kind === 'restore') {
        noticeText = t('confirmRestore')
        noticeButton = t('confirmRestoreButton')
        noticeAction = () => void restore(notice.id)
      }
      const resultBlock =
        error === '' && message === ''
          ? null
          : h(
              'div',
              { style: { display: 'flex', flexDirection: 'column', gap: '6px' } },
              error === '' ? null : h('div', { style: styles.error }, error),
              message === '' ? null : h('div', { style: styles.ok }, message),
            )
      const noticeBlock =
        notice === null
          ? null
          : h(
              'div',
              { style: styles.warn },
              h('div', null, noticeText),
              h(
                'div',
                { style: { ...styles.row, marginTop: '8px' } },
                h(
                  'button',
                  {
                    type: 'button',
                    style: styles.danger,
                    onClick: () => {
                      const action = noticeAction
                      setNotice(null)
                      if (action !== null) action()
                    },
                    disabled: busy !== '',
                  },
                  noticeButton,
                ),
                h(
                  'button',
                  { type: 'button', style: styles.button, onClick: () => setNotice(null), disabled: busy !== '' },
                  t('cancel'),
                ),
              ),
            )

      const inventory = status?.inventory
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
      let inventoryBlock = null
      if (inventory !== undefined && inventory !== null) {
        const tiers = inventory.tiers
        const excluded = inventory.excluded
        const excludedRows = [
          h(
            'li',
            { key: 'credentials' },
            fmt(t('inventoryExcludedCredentials'), {
              refs: excluded.credentials.referencedKeys,
              bytes: formatBytes(excluded.credentials.bytes),
              records: excluded.credentials.records === null ? '—' : excluded.credentials.records,
            }),
          ),
        ]
        if (excluded.sessions.exists && excluded.sessions.files > 0) {
          excludedRows.push(
            h('li', { key: 'sessions' }, fmt(t('inventoryExcludedSessions'), {
              files: excluded.sessions.files,
              bytes: formatBytes(excluded.sessions.bytes),
            })),
          )
        }
        if (excluded.attachments.exists && excluded.attachments.files > 0) {
          excludedRows.push(
            h('li', { key: 'attachments' }, fmt(t('inventoryExcludedAttachments'), {
              files: excluded.attachments.files,
              bytes: formatBytes(excluded.attachments.bytes),
            })),
          )
        }
        if (excluded.workspace.projects > 0 || excluded.workspace.bytes > 0) {
          excludedRows.push(
            h('li', { key: 'workspace' }, fmt(t('inventoryExcludedWorkspace'), {
              projects: excluded.workspace.projects,
              archived: excluded.workspace.archived,
              pinned: excluded.workspace.pinned,
              bytes: formatBytes(excluded.workspace.bytes),
            })),
          )
        }
        if (excluded.rewind.exists && excluded.rewind.files > 0) {
          excludedRows.push(
            h('li', { key: 'rewind' }, fmt(t('inventoryExcludedRewind'), {
              files: excluded.rewind.files,
              bytes: formatBytes(excluded.rewind.bytes),
            })),
          )
        }
        if (excluded.memory.exists && excluded.memory.files > 0) {
          excludedRows.push(
            h('li', { key: 'memory' }, fmt(t('inventoryExcludedMemory'), {
              docs: excluded.memory.docs,
              files: excluded.memory.files,
              bytes: formatBytes(excluded.memory.bytes),
            })),
          )
        }
        if (excluded.schedules.tasks > 0) {
          excludedRows.push(
            h('li', { key: 'schedules' }, fmt(t('inventoryExcludedSchedules'), {
              tasks: excluded.schedules.tasks,
              bytes: formatBytes(excluded.schedules.bytes),
            })),
          )
        }
        if (excluded.storages.files > 0) {
          excludedRows.push(
            h('li', { key: 'storages' }, fmt(t('inventoryExcludedStorages'), {
              files: excluded.storages.files,
              bytes: formatBytes(excluded.storages.bytes),
            })),
          )
        }
        inventoryBlock = h(
          'div',
          { style: styles.section },
          h('div', { style: styles.sectionTitle }, t('inventorySection')),
          h('div', { style: styles.hint }, t('inventoryHint')),
          h(
            'ul',
            { style: styles.list },
            h('li', null, fmt(t('inventoryFull'), {
              files: tiers.full.files.length,
              bytes: formatBytes(tiers.full.bytes),
              bundles: tiers.full.bundles,
              auto: tiers.full.plugins.autoInstallable,
              manual: tiers.full.plugins.manual,
              builtin: tiers.full.plugins.builtin,
              keys: tiers.full.apiKeyRefs,
              js: tiers.full.jsExpressions,
            })),
            h('li', null, fmt(t('inventoryTeam'), {
              files: tiers.team.files.length,
              bytes: formatBytes(tiers.team.bytes),
            })),
            h('li', null, fmt(t('inventoryPublic'), {
              plugins: tiers.public.plugins,
              registry: tiers.public.registry,
              nonRegistry: tiers.public.nonRegistry,
            })),
            h('li', null, fmt(t('inventoryPortable'), {
              deps: inventory.portability.dependencies,
              auto: inventory.portability.autoInstallable,
              manual: inventory.portability.manual.length,
            })),
          ),
          inventory.portability.manual.length === 0
            ? null
            : h(
                'ul',
                { style: styles.list },
                inventory.portability.manual.map((entry) =>
                  h('li', { key: entry.name }, fmt(t('inventoryManual'), { name: entry.name, reason: reasonText(entry.reason) })),
                ),
              ),
          inventory.portability.apiKeyEnv.length === 0
            ? null
            : h('div', { style: styles.hint }, fmt(t('inventoryCredRefs'), { list: inventory.portability.apiKeyEnv.join(', ') })),
          h('div', { style: styles.label }, t('inventoryExcludedTitle')),
          h('div', { style: styles.hint }, t('inventoryExcludedHint')),
          excludedRows.length === 0
            ? h('div', { style: styles.hint }, t('inventoryNoExcluded'))
            : h('ul', { style: styles.list }, excludedRows),
        )
      }

      const vaultBlock = h(
        'div',
        { style: styles.section },
        h('div', { style: styles.sectionTitle }, t('vaultSection')),
        h('div', { style: styles.hint }, t('vaultHint')),
        h(
          'div',
          { style: styles.row },
          h('input', {
            style: { ...styles.input, flex: '1 1 auto' },
            type: 'password',
            value: vaultPass,
            placeholder: t('vaultPassPlaceholder'),
            autoComplete: 'off',
            onChange: (event) => setVaultPass(event.target.value),
          }),
          h(
            'button',
            { type: 'button', style: styles.button, onClick: exportVault, disabled: busy !== '' || loading },
            t('vaultExport'),
          ),
        ),
        h(
          'div',
          { style: styles.row },
          h('input', {
            ref: vaultInputRef,
            type: 'file',
            accept: '.json,application/json',
            style: { display: 'none' },
            onChange: (event) => void pickVaultFile(event),
          }),
          h(
            'button',
            {
              type: 'button',
              style: styles.button,
              onClick: () => vaultInputRef.current?.click(),
              disabled: busy !== '' || loading,
            },
            t('vaultImportPick'),
          ),
          vaultFile === null
            ? null
            : h('span', { style: styles.hint }, fmt(t('vaultFileSelected'), { name: vaultFile.fileName })),
          h(
            'button',
            {
              type: 'button',
              style: styles.button,
              onClick: previewVaultImport,
              disabled: busy !== '' || loading || vaultFile === null,
            },
            t('vaultPreviewButton'),
          ),
        ),
        vaultPreview === null
          ? null
          : h(
              'div',
              { style: styles.warn },
              h('div', null, fmt(t('vaultPreviewText'), { count: vaultPreview.refs.length })),
              (vaultPreview.conflicts ?? []).length === 0
                ? null
                : h('div', null, fmt(t('vaultConflicts'), { list: vaultPreview.conflicts.join(', ') })),
              h(
                'ul',
                { style: styles.list },
                vaultPreview.refs.map((entry) =>
                  h('li', { key: entry.name }, `${entry.name} · ${entry.exists ? t('vaultExisting') : t('vaultNew')}`),
                ),
              ),
              h(
                'div',
                { style: { ...styles.row, marginTop: '8px' } },
                h(
                  'button',
                  { type: 'button', style: styles.danger, onClick: applyVaultImport, disabled: busy !== '' },
                  t('vaultApplyButton'),
                ),
                h(
                  'button',
                  { type: 'button', style: styles.button, onClick: cancelVaultPreview, disabled: busy !== '' },
                  t('cancel'),
                ),
              ),
            ),
        resultAnchor === 'vault' ? resultBlock : null,
      )

      return h(
        'div',
        { style: styles.root },
        h(
          'div',
          { style: styles.header },
          h('h3', { style: styles.title }, t('title')),
          h(
            'span',
            { style: { ...styles.badge, color: loading ? 'var(--dsw-alias-label-secondary)' : mode === 'file' ? 'var(--dsw-alias-label-secondary)' : stateColors[state] ?? 'var(--dsw-alias-label-secondary)' } },
            badgeLabel,
          ),
          h(
            'button',
            {
              type: 'button',
              style: { ...styles.button, marginLeft: 'auto' },
              title: t('refreshHint'),
              onClick: () => void run('refresh', async () => {
                await refresh()
                return ''
              }, { refresh: false }),
              disabled: busy !== '',
            },
            t('refresh'),
          ),
        ),
        h('p', { style: styles.intro }, t(mode === 'file' ? 'fileIntro' : 'intro')),
        h('div', { style: styles.hint }, stateHint),
        resultAnchor === 'top' ? resultBlock : null,

        h(
          'div',
          { style: styles.section },
          h('div', { style: styles.sectionTitle }, t('modeSection')),
          h('div', { style: styles.hint }, t('modeHint')),
          h(
            'div',
            { style: styles.row },
            ...[
              ['file', 'modeFile', 'modeFileTag'],
              ['lan', 'modeLan', 'modeLanTag'],
              ['managed', 'modeManaged', 'modeManagedTag'],
            ].map(([id, labelKey, tagKey]) =>
              h(
                'button',
                {
                  key: id,
                  type: 'button',
                  style: mode === id ? styles.modeActive : styles.modeIdle,
                  onClick: () => void chooseMode(id),
                  disabled: busy !== '',
                },
                h('span', { style: styles.modeLabel }, `${t(labelKey)}${id === 'file' && mode !== 'file' ? ` · ${t('recommended')}` : ''}`),
                h('span', { style: styles.modeTag }, t(tagKey)),
                mode === id ? h('span', { style: styles.modeTag }, t('currentBadge')) : null,
              ),
            ),
          ),
          h('div', { style: styles.modeGuide }, t(`${mode}Guide`)),
          mode === 'file' ? null : h('div', { style: styles.hint }, t(`${mode}Note`)),
          mode === 'file'
            ? null
            : h(
                'div',
                null,
                h('div', { style: styles.label }, t('modeCommands')),
                h('pre', { style: styles.pre }, t(`${mode}Commands`)),
                h(
                  'div',
                  { style: { ...styles.row, marginTop: '8px' } },
                  h(
                    'button',
                    {
                      type: 'button',
                      style: styles.button,
                      onClick: () => {
                        void copyText(t(`${mode}Commands`)).then((okCopy) => {
                          if (!okCopy) {
                            setError(t('copyFailed'))
                            return
                          }
                          setCmdCopied(true)
                          setTimeout(() => setCmdCopied(false), 1500)
                        })
                      },
                    },
                    cmdCopied ? t('commandCopied') : t('copyCommand'),
                  ),
                ),
              ),
          h(
            'div',
            { style: styles.row },
            h(
              'button',
              { type: 'button', style: styles.button, onClick: () => setPairingOpen(!pairingOpen), disabled: busy !== '' },
              t('pairingPaste'),
            ),
          ),
          pairingOpen
            ? h(
                'div',
                null,
                h('div', { style: styles.label }, t('pairingPasteHint')),
                h('textarea', {
                  style: styles.prompt,
                  value: pairingInput,
                  placeholder: 'url=https://sync.example.com\nkey=...\nmode=managed',
                  spellCheck: false,
                  onChange: (event) => setPairingInput(event.target.value),
                }),
                h(
                  'div',
                  { style: { ...styles.row, marginTop: '8px' } },
                  h('button', { type: 'button', style: styles.primary, onClick: applyPairing, disabled: busy !== '' || pairingInput.trim() === '' }, t('pairingApply')),
                ),
              )
            : null,
          resultAnchor === 'server' ? resultBlock : null,
        ),

        mode === 'file'
          ? null
          : h(
          'div',
          { style: styles.section },
          h('div', { style: styles.sectionTitle }, t('serverSection')),
          h(
            'div',
            { style: styles.grid },
            h(
              Field,
              { label: t('serverUrl'), hint: t('serverUrlHint') },
              h('input', {
                style: styles.input,
                value: form.serverUrl,
                placeholder: 'https://…',
                spellCheck: false,
                onChange: (event) => setForm({ ...form, serverUrl: event.target.value }),
              }),
            ),
            h(
              Field,
              { label: t('syncKey'), hint: t('syncKeyHint') },
              h(
                'div',
                { style: styles.row },
                h('input', {
                  style: { ...styles.input, flex: '1 1 auto' },
                  type: 'password',
                  value: form.syncKey,
                  placeholder: status?.settings?.hasKey === true ? '••••••••' : '',
                  onChange: (event) => setForm({ ...form, syncKey: event.target.value }),
                }),
                h(
                  'button',
                  { type: 'button', style: styles.button, onClick: generate, disabled: busy !== '' || status === null },
                  status?.settings?.hasKey === true ? t('regenerate') : t('generate'),
                ),
              ),
            ),
            h(
              Field,
              { label: t('deviceName') },
              h('input', {
                style: styles.input,
                value: form.deviceName,
                onChange: (event) => setForm({ ...form, deviceName: event.target.value }),
              }),
            ),
          ),
          status?.settings?.hasKey === true
            ? h('div', { style: styles.hint }, t('keySaved'))
            : null,
          newKey === ''
            ? null
            : h(
                'div',
                null,
                h('div', { style: styles.label }, t('keyOnce')),
                h('div', { style: styles.hint }, t('keyReady')),
                h(
                  'div',
                  { style: styles.row },
                  h('input', {
                    style: { ...styles.input, ...styles.mono, flex: '1 1 auto' },
                    readOnly: true,
                    value: newKey,
                    onFocus: (event) => event.target.select(),
                  }),
                  h(
                    'button',
                    {
                      type: 'button',
                      style: styles.button,
                      onClick: () => {
                        void copyText(newKey).then((okCopy) => {
                          if (!okCopy) {
                            setError(t('copyFailed'))
                            return
                          }
                          setCopied(true)
                          setTimeout(() => setCopied(false), 1500)
                        })
                      },
                    },
                    copied ? t('keyCopied') : t('keyCopy'),
                  ),
                  h('button', { type: 'button', style: styles.button, onClick: copyPairing, disabled: busy !== '' }, t('pairingCopy')),
                  h('button', { type: 'button', style: styles.button, onClick: () => setNewKey('') }, t('keyClose')),
                ),
              ),
          notice?.kind === 'regen-key' ? noticeBlock : null,
          h(
            'div',
            { style: styles.row },
            h('button', { type: 'button', style: styles.primary, onClick: save, disabled: busy !== '' || status === null }, t('save')),
            h('button', { type: 'button', style: styles.button, onClick: test, disabled: busy !== '' || status === null }, t('test')),
            busy === '' ? null : h('span', { style: styles.hint }, t('busy')),
          ),
        ),

        h(
          'div',
          { style: styles.section },
          h('div', { style: styles.sectionTitle }, t('accountSection')),
          h(
            'div',
            { style: styles.kv },
            h('span', { style: styles.key }, t('profileLine')),
            h('span', { style: { ...styles.value, wordBreak: 'break-all' } }, `${status?.profile ?? '—'} · ${status?.profileDir ?? '—'}`),
            mode === 'file'
              ? null
              : h('span', { style: styles.key }, t('account')),
            mode === 'file'
              ? null
              : h(
                  'span',
                  { style: styles.value },
                  status?.account?.signedIn === true
                    ? [status.account.name, status.account.userId].filter(Boolean).join(' · ') || '—'
                    : t('accountAnon'),
                ),
            mode === 'file' ? null : h('span', { style: styles.key }, t('namespaceLabel')),
            mode === 'file' ? null : h('span', { style: { ...styles.value, ...styles.mono } }, status?.namespace ?? '—'),
            h('span', { style: styles.key }, t('localLabel')),
            h(
              'span',
              { style: styles.value },
              `${localCount} ${t('files')} · ${String(status?.local?.digest ?? '').slice(0, 10)}…`,
            ),
            mode === 'file' ? null : h('span', { style: styles.key }, t('remoteLabel')),
            mode === 'file'
              ? null
              : h(
                  'span',
                  { style: styles.value },
                  remote === null || remote === undefined
                    ? t('remoteEmpty')
                    : `rev ${remote.revision} · ${relativeTime(remote.updatedAt ?? remote.createdAt)} · ${
                        remote.device?.name ?? '—'
                      }`,
                ),
            mode === 'file' ? null : h('span', { style: styles.key }, t('lastSync')),
            mode === 'file'
              ? null
              : h(
                  'span',
                  { style: styles.value },
                  status?.lastSync === null || status?.lastSync === undefined
                    ? '—'
                    : `rev ${status.lastSync.revision} · ${relativeTime(status.lastSync.at)} · ${status.lastSync.direction ?? ''}`,
                ),
          ),
          status?.remoteError === null || status?.remoteError === undefined
            ? null
            : h('div', { style: styles.warn }, `${status.remoteError.code}: ${status.remoteError.message}`),
        ),

        h(
          'div',
          { style: styles.section },
          h('div', { style: styles.sectionTitle }, t('backupsSection')),
          h('div', { style: styles.hint }, t('backupsHint')),
          !Array.isArray(status?.backups) || status.backups.length === 0
            ? h('div', { style: styles.hint }, t('backupEmpty'))
            : h(
                'div',
                null,
                status.backups.map((backup) =>
                  h(
                    'div',
                    { key: backup.id, style: styles.fileRow },
                    h('span', { style: styles.fileName, title: backup.id }, relativeTime(backup.at)),
                    h('span', { style: styles.hint }, fmt(t('backupsLine'), { files: backup.files.length })),
                    h(
                      'button',
                      {
                        type: 'button',
                        style: styles.button,
                        disabled: busy !== '',
                        onClick: () => setNotice({ kind: 'restore', id: backup.id }),
                      },
                      t('restore'),
                    ),
                  ),
                ),
              ),
          notice?.kind === 'restore' ? noticeBlock : null,
          resultAnchor === 'backups' ? resultBlock : null,
        ),

        inventoryBlock,
        vaultBlock,

        mode === 'file'
          ? null
          : h(
          'div',
          { style: styles.section },
          h('div', { style: styles.sectionTitle }, t('actionsSection')),
          h(
            'div',
            { style: styles.row },
            h(
              'button',
              {
                type: 'button',
                style: primaryAction === 'preview' ? styles.primary : styles.button,
                onClick: () => void previewRemote(false),
                disabled: busy !== '' || loading || remote === null,
              },
              t('preview'),
            ),
            h(
              'button',
              {
                type: 'button',
                style: primaryAction === 'push' ? styles.primary : styles.button,
                onClick: () => void push(false),
                disabled: busy !== '' || loading || inSync,
              },
              t('push'),
            ),
            h(
              'button',
              {
                type: 'button',
                style: primaryAction === 'apply' ? styles.primary : styles.button,
                onClick: () => void apply(false),
                disabled: busy !== '' || loading || inSync || remote === null,
              },
              t('apply'),
            ),
          ),
          h(
            'ul',
            { style: styles.list },
            h('li', null, t('pushHint')),
            h('li', null, t('previewHint')),
            h('li', null, t('applyHint')),
          ),
          notice?.kind === 'push' || notice?.kind === 'apply' ? noticeBlock : null,
          resultAnchor === 'actions' ? resultBlock : null,
        ),

        mode === 'file'
          ? null
          : h(
          'div',
          { style: styles.section },
          h('div', { style: styles.sectionTitle }, t('diffSection')),
          h('div', { style: styles.hint }, t('diffHint')),
          conflicts.length === 0
            ? null
            : h('div', { style: styles.dangerBox }, fmt(t('conflictWarn'), { list: conflicts.join('、') })),
          Array.isArray(preview?.requiredEnv) && preview.requiredEnv.length > 0
            ? h('div', { style: styles.warn }, fmt(t('requiredEnvLine'), { list: preview.requiredEnv.join(', ') }))
            : null,
          busy === 'preview'
            ? h('div', { style: styles.hint }, t('diffLoading'))
            : rows.length === 0
              ? h('div', { style: styles.hint }, t(mode === 'file' ? 'diffEmptyFile' : 'diffEmpty'))
              : rows.map((row) =>
                  h(FileRow, {
                    key: row.name,
                    t,
                    row,
                    diff: preview?.diffs?.[row.name],
                    open: openFile === row.name,
                    onToggle: () => setOpenFile(openFile === row.name ? null : row.name),
                  }),
                ),
        ),

        missingCount === 0
          ? null
          : h(
              'div',
              { style: styles.section },
              h('div', { style: styles.sectionTitle }, t('missingSection')),
              h('div', { style: styles.hint }, t('missingHint')),
              h(
                'ul',
                { style: styles.list },
                (preview?.missing ?? manualEntries).map((entry) =>
                  h(
                    'li',
                    { key: entry.name },
                    entry.localInstall === true
                      ? `${entry.name}（${t('localInstallTag')}: ${entry.spec}）`
                      : `${entry.name}${entry.spec === undefined || entry.spec === '' ? '' : `@${entry.spec}`}`,
                  ),
                ),
              ),
              manualPrompt === ''
                ? null
                : h(
                    'div',
                    null,
                    h('div', { style: styles.label }, t('promptLabel')),
                    h('textarea', { style: styles.prompt, readOnly: true, value: manualPrompt }),
                    h(
                      'div',
                      { style: { ...styles.row, marginTop: '8px' } },
                      h(
                        'button',
                        {
                          type: 'button',
                          style: styles.primary,
                          onClick: () => {
                            void copyText(manualPrompt).then((okCopy) => {
                              if (!okCopy) {
                                setError(t('copyFailed'))
                                return
                              }
                              setPromptCopied(true)
                              setTimeout(() => setPromptCopied(false), 1500)
                            })
                          },
                        },
                        promptCopied ? t('promptCopied') : t('copyPrompt'),
                      ),
                    ),
                  ),
            ),

        h(
          'div',
          { style: styles.section },
          h('div', { style: styles.sectionTitle }, t('shareSection')),
          h('div', { style: styles.hint }, t('shareIntro')),
          h('div', { style: styles.label }, t('exportTier')),
          h(
            'div',
            { style: styles.row },
            ...[
              ['full', 'tierFull'],
              ['team', 'tierTeam'],
              ['public', 'tierPublic'],
            ].map(([id, labelKey]) =>
              h(
                'button',
                {
                  key: id,
                  type: 'button',
                  style: exportTier === id ? styles.modeActive : styles.modeIdle,
                  onClick: () => setExportTier(id),
                  disabled: busy !== '',
                },
                h('span', { style: styles.modeLabel }, t(labelKey)),
              ),
            ),
          ),
          h('div', { style: styles.hint }, t(`tier${exportTier === 'full' ? 'Full' : exportTier === 'team' ? 'Team' : 'Public'}Hint`)),
          h(
            'div',
            { style: styles.row },
            h('button', { type: 'button', style: styles.primary, onClick: () => void exportFile(false), disabled: busy !== '' }, t('exportFile')),
            h('button', { type: 'button', style: styles.button, onClick: () => void copyExport(false), disabled: busy !== '' }, t('exportCopy')),
            exportTier === 'public'
              ? h('button', { type: 'button', style: styles.button, onClick: copyReadable, disabled: busy !== '' }, t('exportMarkdown'))
              : null,
            exportTier === 'public'
              ? h('button', { type: 'button', style: styles.button, onClick: downloadReadable, disabled: busy !== '' }, t('downloadMarkdown'))
              : null,
            h('input', {
              ref: fileInputRef,
              type: 'file',
              accept: '.json,application/json',
              style: { display: 'none' },
              onChange: (event) => void pickImportFile(event),
            }),
            h(
              'button',
              {
                type: 'button',
                style: styles.button,
                onClick: () => {
                  fileInputRef.current?.click()
                },
                disabled: busy !== '',
              },
              t('importPick'),
            ),
            h(
              'button',
              { type: 'button', style: styles.button, onClick: () => setShowPaste(!showPaste), disabled: busy !== '' },
              t('importPaste'),
            ),
          ),
          showPaste
            ? h(
                'div',
                null,
                h('div', { style: styles.label }, t('importPasteHint')),
                h('textarea', {
                  style: styles.prompt,
                  value: importText,
                  placeholder: t('importPastePlaceholder'),
                  spellCheck: false,
                  onChange: (event) => setImportText(event.target.value),
                }),
                h(
                  'div',
                  { style: { ...styles.row, marginTop: '8px' } },
                  h(
                    'button',
                    {
                      type: 'button',
                      style: styles.primary,
                      disabled: busy !== '' || importText.trim() === '',
                      onClick: () => void beginImport(importText, t('pastedContent')),
                    },
                    t('importPreviewButton'),
                  ),
                ),
              )
            : null,
          importPreview === null
            ? null
            : h(
                'div',
                { style: { ...styles.section, marginTop: '4px' } },
                h(
                  'div',
                  { style: styles.sectionTitle },
                  importPreview.kind === 'plugin-list'
                    ? fmt(t('pluginListPreview'), { count: importPreview.file?.plugins?.length ?? 0 })
                    : fmt(t('importPreviewTitle'), { name: importPreview.fileName }),
                ),
                importPreview.kind === 'plugin-list'
                  ? h('div', { style: styles.hint }, t('pluginListHint'))
                  : h(
                      'div',
                      { style: styles.hint },
                      `${t('importFrom')}：${importPreview.file?.device?.name ?? '—'} · ${importPreview.file?.updatedAt ?? '—'} · ${t('tierLabel')}：${
                        tierName(t, importPreview.file?.tier ?? 'full')
                      }`,
                    ),
                importPreview.kind === 'snapshot' && importPreview.file?.tier === 'team'
                  ? h('div', { style: styles.hint }, t('importTeamHint'))
                  : null,
                importPreview.kind === 'snapshot' && importPreview.file?.tier === 'full'
                  ? h('div', { style: styles.warn }, t('importFullHint'))
                  : null,
                Array.isArray(importPreview.requiredEnv) && importPreview.requiredEnv.length > 0
                  ? h('div', { style: styles.warn }, fmt(t('requiredEnvLine'), { list: importPreview.requiredEnv.join(', ') }))
                  : null,
                h(
                  'div',
                  { style: styles.hint },
                  importPreview.kind === 'plugin-list'
                    ? fmt(t('importSummaryPlugins'), {
                        plugins: Array.isArray(importPreview.missing) ? importPreview.missing.length : 0,
                      })
                    : fmt(t('importSummary'), {
                        written: (importPreview.files ?? []).filter((row) => row.status !== 'same' && row.status !== 'removed').length,
                        kept: (importPreview.files ?? []).filter((row) => row.status === 'same' || row.status === 'removed').length,
                        keys: Array.isArray(importPreview.requiredEnv) ? importPreview.requiredEnv.length : 0,
                        plugins: Array.isArray(importPreview.missing) ? importPreview.missing.length : 0,
                      }),
                ),
                Array.isArray(importPreview.file?.ignored) && importPreview.file.ignored.length > 0
                  ? h('div', { style: styles.hint }, fmt(t('importIgnored'), { list: importPreview.file.ignored.join('、') }))
                  : null,
                importPreview.requiresForce === false
                  ? h(
                      'div',
                      { style: styles.hint },
                      importPreview.kind === 'plugin-list' ? t('importNoChangePlugins') : t('importNoChange'),
                    )
                  : null,
                importPreview.kind === 'plugin-list'
                  ? null
                  : null,
                ...(importPreview.files ?? [])
                  .filter((row) => row.status !== 'same')
                  .map((row) =>
                    h(FileRow, {
                      key: `import:${row.name}`,
                      t,
                      row,
                      diff: importPreview.diffs?.[row.name],
                      direction: t('directionHintImport'),
                      open: openImportFile === row.name,
                      onToggle: () => setOpenImportFile(openImportFile === row.name ? null : row.name),
                    }),
                  ),
                Array.isArray(importPreview.missing) && importPreview.missing.length > 0
                  ? h(
                      'ul',
                      { style: styles.list },
                      importPreview.missing.map((entry) =>
                        h(
                          'li',
                          { key: `import-missing:${entry.name}` },
                          entry.localInstall === true
                            ? `${entry.name}（${t('localInstallTag')}: ${entry.spec}）`
                            : `${entry.name}${entry.spec === '' || entry.spec === undefined ? '' : `@${entry.spec}`}`,
                        ),
                      ),
                    )
                  : null,
                h('div', { style: styles.hint }, t('importHint')),
                importPreview.requiresAck === true
                  ? h(
                      'label',
                      { style: { ...styles.row, gap: '6px', cursor: 'pointer' } },
                      h('input', {
                        type: 'checkbox',
                        checked: riskAck,
                        onChange: (event) => setRiskAck(event.target.checked),
                      }),
                      h('span', { style: styles.label }, t('riskAck')),
                    )
                  : null,
                h(
                  'div',
                  { style: styles.row },
                  h(
                    'button',
                    {
                      type: 'button',
                      style: styles.danger,
                      disabled:
                        busy !== '' ||
                        importPreview.requiresForce === false ||
                        (importPreview.requiresAck === true && !riskAck),
                      onClick: () => void confirmImport(),
                    },
                    importPreview.kind === 'plugin-list' ? t('importConfirmPlugins') : t('importConfirm'),
                  ),
                  h(
                    'button',
                    {
                      type: 'button',
                      style: styles.button,
                      onClick: () => {
                        setImportPreview(null)
                        setOpenImportFile(null)
                      },
                      disabled: busy !== '',
                    },
                    t('importCancel'),
                  ),
                ),
              ),
          notice?.kind === 'export-full' ? noticeBlock : null,
          resultAnchor === 'share' ? resultBlock : null,
        ),

        mode !== 'file' && status?.configured === false && error === '' && message === ''
          ? h('div', { style: styles.hint }, t('notConfigured'))
          : null,
      )
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        const disposers = []
        for (const language of Object.keys(dictionaries)) {
          disposers.push(ctx.locale.register('profileSync', language, dictionaries[language]))
        }
        disposers.push(
          ctx.slots.inject('plugins.bundle.config', () =>
            ctx.slots.register(
              {
                name: 'plugins.bundle.config',
                key: 'dsh-profile-sync',
                locale: 'profileSync',
              },
              ({ t, view }) => (view === 'summary' ? h('span', null, t('summary')) : h(Panel, { t })),
            ),
          ),
        )
        return () => {
          for (const dispose of disposers) dispose()
        }
      },
    }
  },
})
