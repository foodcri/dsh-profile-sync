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
        modeSection: '使用方式（三选一）',
        modeHint: '三种方式同步的是同一组文件，只是传输方式不同，随时可以切换。',
        modeFile: '① 文件方式',
        modeLan: '② 自建服务',
        modeManaged: '③ 托管服务',
        modeFileTag: '0 元 · 不用服务器',
        modeLanTag: '0 元 · 要一台常开电脑',
        modeManagedTag: '约 ¥40/年 · 随时可用',
        fileGuide: '导出配置文件发给另一台电脑（或朋友），在那台电脑上导入。完全不需要服务器和域名，适合偶尔搬配置、分享给朋友。',
        lanGuide: '找一台常开的电脑（NAS、软路由、旧笔记本都行）跑一个小服务，两台电脑填同一个地址即可双向同步。',
        lanNote: '那台机器关机时同步不可用；同一局域网直接用内网 IP，跨网络需要 Tailscale / ZeroTier 这类虚拟局域网。',
        managedGuide: '把服务部署到 Cloudflare Workers 或一台云服务器，再绑域名。好处是不用管哪台机器开着。',
        managedNote: '国内网络下 *.workers.dev 常被 DNS 污染，建议绑自己的域名；或者用国内轻量云 + HTTPS 反代。',
        modeCommands: '在那台机器上执行：',
        lanCommands: '# 1) 在一台常开的电脑上（装过 DSH 就有 Node）\nnode "<插件目录>\\worker\\dev-server.js" --port 8787 --data "<数据目录>"\n\n# 2) 查这台机器的内网 IP（Windows）\nipconfig\n\n# 3) 在下面「服务地址」填 http://<那个IP>:8787',
        managedCommands: '# Cloudflare Workers\ncd "<插件目录>\\worker"\nnpx wrangler login\nnpx wrangler kv namespace create DSH_PROFILE_SYNC\n# 把返回的 id 填进 wrangler.toml\nnpx wrangler deploy\n# 再到 Cloudflare 后台绑一个自定义域名，例如 sync.example.com\n\n# 或者任意 VPS（自己加 HTTPS 反代）\nnode worker/dev-server.js --port 8787 --data /var/lib/dsh-profile-sync',
        copyCommand: '复制命令',
        commandCopied: '命令已复制',
        fileModeActions: '导出 / 导入在下面的「分享与导入」里。',
        serverSection: '同步服务',
        serverUrl: '服务地址',
        serverUrlHint: '例如 https://dsh-profile-sync.example.workers.dev',
        syncKey: '同步密钥',
        syncKeyHint: '两台电脑必须填同一个密钥；保存后不再显示',
        generate: '生成',
        deviceName: '这台机器的名字',
        namespace: '命名空间',
        namespaceHint: '留空表示按账号自动生成',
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
        emptyState: '空',
        lastSync: '上次同步',
        confirmSection: '确认',
        confirmOverwrite: '这会用远端快照覆盖本地配置（先自动备份到 ~/.dsh/dsh-profile-sync/backups）。',
        confirmApply: '确认覆盖并应用',
        cancel: '取消',
        actionsSection: '操作',
        push: '推送本机',
        preview: '预览远端',
        apply: '应用远端',
        pushHint: '把本机当前配置上传，覆盖远端快照',
        previewHint: '只读取远端并列出差异，不写本地',
        applyHint: '按远端快照写回本机，并安装缺少的插件',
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
        installed: '已安装插件：{list}',
        failedBundles: '安装失败：{list}',
        keyOnce: '新密钥（只显示这一次，请复制到另一台电脑）：',
        copy: '复制',
        copied: '已复制',
        testOk: '连接正常。',
        remoteExists: '远端已有快照',
        remoteNone: '远端没有快照',
        diffSection: '差异与冲突',
        diffHint: '下面只列出有差异的文件；「两边都改」就是冲突，应用前请点开看清楚。',
        diffEmpty: '没有差异，或还没拉到远端。',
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
        shareIntro: '导出分三档：换电脑迁移用「完整迁移」，给队友用「团队分享」，公开发到网上用「公开清单」。都不含 API Key。',
        exportTier: '导出内容',
        tierFull: '① 完整迁移',
        tierTeam: '② 团队分享',
        tierPublic: '③ 公开清单',
        tierFullHint: '三个配置文件都带上（含 provider / 模型设置、本机配置），换自己另一台电脑时用。',
        tierTeamHint: '插件清单 + 依赖 + pnpm 工作区，不带 cordis.patch.yml；队友保留自己的模型配置、API Key，以及界面/插件偏好设置。',
        tierPublicHint: '只有插件名和版本号，不含任何配置、设备名或 profile 信息；可以导出 JSON 或复制可读的 Markdown 清单发到网上/群里。',
        exportFile: '导出配置文件',
        exportCopy: '复制配置内容',
        exportMarkdown: '复制可读清单',
        markdownCopied: '可读清单已复制到剪贴板。',
        requiredEnvLine: '导入后请在「设置 → 模型」里补上这些凭据（API Key 不随文件走）：{list}',
        exportDone: '已导出 {name}（{tier}：{detail}）。',
        exportDetailFull: '{files} 个文件 · {bundles} 个插件',
        exportDetailTeam: '{files} 个文件（不含 provider 设置）· {bundles} 个插件',
        exportDetailPublic: '{bundles} 个插件，仅名称与版本',
        tierLabel: '内容等级',
        tierNameFull: '完整迁移',
        tierNameTeam: '团队分享',
        tierNamePublic: '公开清单',
        pluginListPreview: '公开插件清单（{count} 个插件）',
        pluginListHint: '导入公开清单不会用快照覆盖你的配置，只为清单里缺少的插件执行安装（插件安装会更新插件清单与依赖）。',
        importConfirmPlugins: '安装缺少的插件',
        importedPlugins: '已处理公开清单 {name}：安装 {count} 个插件（已先备份到 {backup}）。',
        importNoChangePlugins: '清单里的插件本机都已安装，无需导入。',
        importTeamHint: '这份文件是「团队分享」档：不含 cordis.patch.yml，你本地的该文件会保持不动。',
        exportCopied: '配置内容已复制到剪贴板。',
        importPick: '选择文件导入',
        importPaste: '粘贴内容导入',
        importPasteHint: '把朋友发来的配置内容粘贴到这里',
        importPastePlaceholder: '{"format":"dsh-profile-sync", ...}',
        importPreviewTitle: '待导入：{name}',
        importFrom: '来源',
        importConfirm: '确认导入',
        importCancel: '取消',
        importDone: '已导入 {name}；备份在 {backup}。',
        importIgnored: '已忽略不认识的字段：{list}',
        importNoChange: '本地已经是这份配置，无需导入。',
        importHint: '导入前会先自动备份到 ~/.dsh/dsh-profile-sync/backups。',
      },
      en: {
        summary: 'Sync plugins and config through your DeepSeek account',
        title: 'Config sync',
        intro: 'Uploads this profile\'s declarative config (bundle list, cordis.patch.yml, provider settings) to your sync service, so another machine signed into the same account can pull it. Sessions, plugin data and API keys are not synced.',
        modeSection: 'How to sync (pick one)',
        modeHint: 'All three move the same files; they differ only in how the bytes travel. Switch anytime.',
        modeFile: '① File',
        modeLan: '② Self-hosted',
        modeManaged: '③ Managed',
        modeFileTag: 'Free · no server',
        modeLanTag: 'Free · needs an always-on PC',
        modeManagedTag: '~$6/yr domain · always reachable',
        fileGuide: 'Export a config file, send it to the other machine (or a friend), import it there. No server and no domain; best for occasional moves and sharing.',
        lanGuide: 'Run a small service on an always-on machine (NAS, router box, old laptop) and point both machines at it — two-way sync, no cost.',
        lanNote: 'Sync is unavailable while that machine is off. Same LAN: use the private IP. Across networks: Tailscale / ZeroTier.',
        managedGuide: 'Deploy to Cloudflare Workers or a small VPS and bind a domain, so neither machine has to stay on.',
        managedNote: 'In mainland networks *.workers.dev is often DNS-poisoned; bind your own domain, or use a domestic VPS with HTTPS.',
        modeCommands: 'Run on that machine:',
        lanCommands: '# 1) on an always-on machine (DSH ships Node)\nnode "<plugin-dir>/worker/dev-server.js" --port 8787 --data "<data-dir>"\n\n# 2) find this machine\'s private IP (Windows)\nipconfig\n\n# 3) set "Service URL" below to http://<that IP>:8787',
        managedCommands: '# Cloudflare Workers\ncd "<plugin-dir>/worker"\nnpx wrangler login\nnpx wrangler kv namespace create DSH_PROFILE_SYNC\n# put the returned id into wrangler.toml\nnpx wrangler deploy\n# then bind a custom domain in the Cloudflare dashboard, e.g. sync.example.com\n\n# or any VPS (add your own HTTPS reverse proxy)\nnode worker/dev-server.js --port 8787 --data /var/lib/dsh-profile-sync',
        copyCommand: 'Copy commands',
        commandCopied: 'Commands copied',
        fileModeActions: 'Export and import live in "Share and import" below.',
        serverSection: 'Sync service',
        serverUrl: 'Service URL',
        serverUrlHint: 'e.g. https://dsh-profile-sync.example.workers.dev',
        syncKey: 'Sync key',
        syncKeyHint: 'Both machines need the same key; it is never shown again after saving',
        generate: 'Generate',
        deviceName: 'This machine\'s name',
        namespace: 'Namespace',
        namespaceHint: 'Leave empty to derive it from the account',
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
        emptyState: 'Empty',
        lastSync: 'Last sync',
        confirmSection: 'Confirm',
        confirmOverwrite: 'This overwrites the local config with the remote snapshot (a backup is written to ~/.dsh/dsh-profile-sync/backups first).',
        confirmApply: 'Overwrite and apply',
        cancel: 'Cancel',
        actionsSection: 'Actions',
        push: 'Push this machine',
        preview: 'Preview remote',
        apply: 'Apply remote',
        pushHint: 'Uploads the current local config over the remote snapshot',
        previewHint: 'Reads the remote snapshot and lists the differences; writes nothing',
        applyHint: 'Writes the remote snapshot here and installs missing plugins',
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
        installed: 'Installed: {list}',
        failedBundles: 'Failed: {list}',
        keyOnce: 'New key (shown once — copy it to the other machine):',
        copy: 'Copy',
        copied: 'Copied',
        testOk: 'Connection OK.',
        remoteExists: 'Remote snapshot exists',
        remoteNone: 'No remote snapshot',
        diffSection: 'Differences and conflicts',
        diffHint: 'Only files that differ are listed; "Both changed" is a conflict — open it before applying.',
        diffEmpty: 'No differences, or the remote has not been read yet.',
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
        shareIntro: 'Export comes in three tiers: full migration for moving to your own machine, team share for teammates, and a public list for posting online. None includes API keys.',
        exportTier: 'What to export',
        tierFull: '① Full migration',
        tierTeam: '② Team share',
        tierPublic: '③ Public list',
        tierFullHint: 'All three config files, including provider/model settings and machine config. For your own other computer.',
        tierTeamHint: 'Plugin list + dependencies + pnpm workspace without cordis.patch.yml; teammates keep their own model setup, API keys and UI/plugin preferences.',
        tierPublicHint: 'Plugin names and versions only — no config, device name or profile info. Export JSON or copy a readable Markdown list for online posts.',
        exportFile: 'Export config file',
        exportCopy: 'Copy config text',
        exportMarkdown: 'Copy readable list',
        markdownCopied: 'Readable list copied to clipboard.',
        requiredEnvLine: 'After importing, add these credentials under Settings → Models (API keys never travel with the file): {list}',
        exportDone: 'Exported {name} ({tier}: {detail}).',
        exportDetailFull: '{files} files · {bundles} plugins',
        exportDetailTeam: '{files} files (no provider settings) · {bundles} plugins',
        exportDetailPublic: '{bundles} plugins, names and versions only',
        tierLabel: 'Tier',
        tierNameFull: 'Full migration',
        tierNameTeam: 'Team share',
        tierNamePublic: 'Public list',
        pluginListPreview: 'Public plugin list ({count} plugins)',
        pluginListHint: 'Importing a public list never overwrites your config with a snapshot; it only installs the plugins missing there (plugin installation may update the plugin list and dependencies).',
        importConfirmPlugins: 'Install missing plugins',
        importedPlugins: 'Processed public list {name}: {count} plugin(s) installed (backup at {backup}).',
        importNoChangePlugins: 'Every plugin in the list is already installed; nothing to do.',
        importTeamHint: 'This file is a Team share export: it has no cordis.patch.yml, so your local copy of that file stays untouched.',
        exportCopied: 'Config text copied to clipboard.',
        importPick: 'Import from file',
        importPaste: 'Import by pasting',
        importPasteHint: 'Paste the config text a friend sent you',
        importPastePlaceholder: '{"format":"dsh-profile-sync", ...}',
        importPreviewTitle: 'To import: {name}',
        importFrom: 'Source',
        importConfirm: 'Import and overwrite',
        importCancel: 'Cancel',
        importDone: 'Imported {name}; backup at {backup}.',
        importIgnored: 'Ignored unknown fields: {list}',
        importNoChange: 'The local profile already matches this file.',
        importHint: 'A backup is written to ~/.dsh/dsh-profile-sync/backups before importing.',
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
      if (payload?.ok !== true) throw new Error(payload?.error?.message ?? `请求失败（HTTP ${response.status}）`)
      return payload.data
    }

    function fmt(template, values) {
      return String(template).replace(/\{(\w+)\}/g, (match, key) => (key in values ? String(values[key]) : match))
    }

    /** Localized label for one export tier. */
    function tierName(t, tier) {
      return t(tier === 'team' ? 'tierNameTeam' : tier === 'public' ? 'tierNamePublic' : 'tierNameFull')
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

    async function copyText(text) {
      try {
        await navigator.clipboard.writeText(text)
        return true
      } catch {
        return false
      }
    }

    /** Hand a generated file to the browser; the shell's download handler saves it. */
    function downloadFile(name, text) {
      const blob = new Blob([text], { type: 'application/json;charset=utf-8' })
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
        return (
          host === 'localhost' ||
          host === '127.0.0.1' ||
          host === '::1' ||
          /^10\./.test(host) ||
          /^192\.168\./.test(host) ||
          /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
          host.endsWith('.local')
        )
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
      empty: 'emptyState',
    }

    const stateColors = {
      'in-sync': 'var(--dsw-alias-state-success-primary)',
      'local-ahead': 'var(--dsw-alias-state-warn-primary)',
      'remote-ahead': 'var(--dsw-alias-state-warn-primary)',
      diverged: 'var(--dsw-alias-state-error-primary)',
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

    function FileRow({ t, row, diff, open, onToggle }) {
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
              h('div', { style: styles.hint }, t('directionHint')),
              h('pre', { style: styles.pre }, diff?.text ?? ''),
            )
          : null,
      )
    }

    function Panel({ t }) {
      const [status, setStatus] = React.useState(null)
      const [form, setForm] = React.useState({ serverUrl: '', syncKey: '', deviceName: '', namespaceOverride: '' })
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
      const [exportTier, setExportTier] = React.useState('full')
      const [cmdCopied, setCmdCopied] = React.useState(false)
      const [modeChoice, setModeChoice] = React.useState(() => {
        try {
          return window.localStorage.getItem(MODE_STORAGE_KEY) ?? ''
        } catch {
          return ''
        }
      })
      const fileInputRef = React.useRef(null)

      const refresh = React.useCallback(async () => {
        try {
          const data = await call('status')
          setStatus(data)
          setForm((current) => ({
            ...current,
            serverUrl: current.serverUrl === '' ? (data.settings?.serverUrl ?? '') : current.serverUrl,
            deviceName: current.deviceName === '' ? (data.settings?.deviceName ?? '') : current.deviceName,
            namespaceOverride:
              current.namespaceOverride === '' ? (data.settings?.namespaceOverride ?? '') : current.namespaceOverride,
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
        try {
          await call('settings', { mode: next })
          await refresh()
        } catch (failure) {
          setError(failure instanceof Error ? failure.message : String(failure))
        } finally {
          setBusy('')
        }
      }
      React.useEffect(() => {
        if (mode === 'file') return undefined
        if (state !== 'diverged' && state !== 'remote-ahead' && state !== 'never-synced') return undefined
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
      }, [state, status?.remote?.revision])

      async function run(label, operation, options = {}) {
        setBusy(label)
        setError('')
        setMessage('')
        try {
          const result = await operation()
          if (typeof result === 'string' && result !== '') setMessage(result)
          // Export/copy are local and read-only; skip the status round-trip.
          if (options.refresh !== false) await refresh()
          return result
        } catch (failure) {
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
            namespaceOverride: form.namespaceOverride,
            ...(form.syncKey === '' ? {} : { syncKey: form.syncKey }),
          })
          setForm((current) => ({ ...current, syncKey: '' }))
          setNewKey('')
          return t('saved')
        })

      const generate = () =>
        run('keygen', async () => {
          const data = await call('keygen')
          setNewKey(data.key)
          setForm((current) => ({ ...current, syncKey: '' }))
          return ''
        })

      const test = () =>
        run('test', async () => {
          const data = await call('test')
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
            const text = failure instanceof Error ? failure.message : String(failure)
            if (text.includes('从未同步') || text.includes('覆盖')) {
              setNotice({ kind: 'push' })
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
            const data = await call('pull', { apply: true, force: force === true })
            setApplyResult(data)
            setPreview(null)
            const parts = [fmt(t('applied'), { revision: data.revision, backup: data.backupPath })]
            if (Array.isArray(data.installed) && data.installed.length > 0) {
              parts.push(fmt(t('installed'), { list: data.installed.map((item) => item.name).join(', ') }))
            }
            if (Array.isArray(data.failed) && data.failed.length > 0) {
              parts.push(fmt(t('failedBundles'), { list: data.failed.map((item) => item.name).join(', ') }))
            }
            if (Array.isArray(data.requiredEnv) && data.requiredEnv.length > 0) {
              parts.push(fmt(t('requiredEnvLine'), { list: data.requiredEnv.join(', ') }))
            }
            if (data.restartRequired === true) parts.push(t('restart'))
            return parts.join('\n')
          } catch (failure) {
            const text = failure instanceof Error ? failure.message : String(failure)
            if (text.includes('都改过') || text.includes('从未同步') || text.includes('覆盖')) {
              setNotice({ kind: 'apply' })
              return ''
            }
            throw failure
          }
        })

      const exportFile = () =>
        run('export', async () => {
          const data = await call('export', { tier: exportTier })
          downloadFile(data.filename, data.content)
          const tier = data.tier ?? exportTier
          const files = Array.isArray(data.files) ? data.files.length : 0
          const detail =
            tier === 'public'
              ? fmt(t('exportDetailPublic'), { bundles: data.bundles ?? 0 })
              : fmt(t(tier === 'team' ? 'exportDetailTeam' : 'exportDetailFull'), { files, bundles: data.bundles ?? 0 })
          return fmt(t('exportDone'), { name: data.filename, tier: tierName(t, tier), detail })
        }, { refresh: false })

      const copyExport = () =>
        run('export', async () => {
          const data = await call('export', { tier: exportTier })
          const okCopy = await copyText(data.content)
          return okCopy ? t('exportCopied') : '复制失败，请改用「导出配置文件」'
        }, { refresh: false })

      const copyReadable = () =>
        run('export', async () => {
          const data = await call('export', { tier: 'public' })
          if (typeof data.markdown !== 'string' || data.markdown === '') return '没有可读清单内容。'
          const okCopy = await copyText(data.markdown)
          return okCopy ? t('markdownCopied') : '复制失败，请改用「导出配置文件」'
        }, { refresh: false })

      const beginImport = (content, fileName) =>
        run('import', async () => {
          const data = await call('import', { content, fileName })
          setImportPreview({ ...data, content, fileName })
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
          const data = await call('import', {
            content: importPreview.content,
            fileName: importPreview.fileName,
            apply: true,
            force: true,
          })
          const name = data.importedFrom === '' ? importPreview.fileName : data.importedFrom
          setImportPreview(null)
          setApplyResult({ failed: data.failed ?? [], manualPrompt: data.manualPrompt ?? '' })
          if (data.kind === 'plugin-list') {
            const installedNames = Array.isArray(data.installed) ? data.installed.map((item) => item.name) : []
            const parts = [fmt(t('importedPlugins'), { name, count: installedNames.length, backup: data.backupPath ?? '—' })]
            if (installedNames.length > 0) parts.push(fmt(t('installed'), { list: installedNames.join(', ') }))
            if (Array.isArray(data.failed) && data.failed.length > 0) {
              parts.push(fmt(t('failedBundles'), { list: data.failed.map((item) => item.name).join(', ') }))
            }
            if (data.restartRequired === true) parts.push(t('restart'))
            return parts.join('\n')
          }
          const parts = [fmt(t('importDone'), { name, backup: data.backupPath })]
          if (Array.isArray(data.installed) && data.installed.length > 0) {
            parts.push(fmt(t('installed'), { list: data.installed.map((item) => item.name).join(', ') }))
          }
          if (Array.isArray(data.failed) && data.failed.length > 0) {
            parts.push(fmt(t('failedBundles'), { list: data.failed.map((item) => item.name).join(', ') }))
          }
          if (Array.isArray(data.requiredEnv) && data.requiredEnv.length > 0) {
            parts.push(fmt(t('requiredEnvLine'), { list: data.requiredEnv.join(', ') }))
          }
          if (data.restartRequired === true) parts.push(t('restart'))
          return parts.join('\n')
        })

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

      return h(
        'div',
        { style: styles.root },
        h(
          'div',
          { style: styles.header },
          h('h3', { style: styles.title }, t('title')),
          h(
            'span',
            { style: { ...styles.badge, color: stateColors[state] ?? 'var(--dsw-alias-label-secondary)' } },
            stateLabel,
          ),
        ),
        h('p', { style: styles.intro }, t('intro')),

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
                h('span', { style: styles.modeLabel }, t(labelKey)),
                h('span', { style: styles.modeTag }, t(tagKey)),
              ),
            ),
          ),
          h('div', { style: styles.modeGuide }, t(`${mode}Guide`)),
          h('div', { style: styles.hint }, t(`${mode}Note`)),
          mode === 'file'
            ? h('div', { style: styles.hint }, t('fileModeActions'))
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
                          if (!okCopy) return
                          setCmdCopied(true)
                          setTimeout(() => setCmdCopied(false), 1500)
                        })
                      },
                    },
                    cmdCopied ? t('commandCopied') : t('copyCommand'),
                  ),
                ),
              ),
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
                  { type: 'button', style: styles.button, onClick: generate, disabled: busy !== '' },
                  t('generate'),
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
            h(
              Field,
              { label: t('namespace'), hint: t('namespaceHint') },
              h('input', {
                style: styles.input,
                value: form.namespaceOverride,
                spellCheck: false,
                onChange: (event) => setForm({ ...form, namespaceOverride: event.target.value }),
              }),
            ),
          ),
          newKey === ''
            ? null
            : h(
                'div',
                null,
                h('div', { style: styles.hint }, t('keyOnce')),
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
                          if (!okCopy) return
                          setCopied(true)
                          setTimeout(() => setCopied(false), 1500)
                        })
                      },
                    },
                    copied ? t('copied') : t('copy'),
                  ),
                ),
              ),
          h(
            'div',
            { style: styles.row },
            h('button', { type: 'button', style: styles.primary, onClick: save, disabled: busy !== '' }, t('save')),
            h('button', { type: 'button', style: styles.button, onClick: test, disabled: busy !== '' }, t('test')),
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
            h('span', { style: styles.key }, t('account')),
            h(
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
            h('span', { style: styles.key }, t('lastSync')),
            h(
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
              { type: 'button', style: styles.button, onClick: () => void previewRemote(false), disabled: busy !== '' },
              t('preview'),
            ),
            h('button', { type: 'button', style: styles.button, onClick: () => void push(false), disabled: busy !== '' }, t('push')),
            h('button', { type: 'button', style: styles.primary, onClick: () => void apply(false), disabled: busy !== '' }, t('apply')),
          ),
          h(
            'ul',
            { style: styles.list },
            h('li', null, t('pushHint')),
            h('li', null, t('previewHint')),
            h('li', null, t('applyHint')),
          ),
          notice === null
            ? null
            : h(
                'div',
                { style: styles.warn },
                h('div', null, t('confirmOverwrite')),
                h(
                  'div',
                  { style: styles.row },
                  h(
                    'button',
                    {
                      type: 'button',
                      style: styles.danger,
                      onClick: () => {
                        const kind = notice.kind
                        setNotice(null)
                        if (kind === 'push') void push(true)
                        else void apply(true)
                      },
                      disabled: busy !== '',
                    },
                    t('confirmApply'),
                  ),
                  h(
                    'button',
                    { type: 'button', style: styles.button, onClick: () => setNotice(null), disabled: busy !== '' },
                    t('cancel'),
                  ),
                ),
              ),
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
              ? h('div', { style: styles.hint }, t('diffEmpty'))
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
                              if (!okCopy) return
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
            h('button', { type: 'button', style: styles.primary, onClick: exportFile, disabled: busy !== '' }, t('exportFile')),
            h('button', { type: 'button', style: styles.button, onClick: copyExport, disabled: busy !== '' }, t('exportCopy')),
            exportTier === 'public'
              ? h('button', { type: 'button', style: styles.button, onClick: copyReadable, disabled: busy !== '' }, t('exportMarkdown'))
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
                      onClick: () => void beginImport(importText, '粘贴内容'),
                    },
                    t('importConfirm'),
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
                Array.isArray(importPreview.requiredEnv) && importPreview.requiredEnv.length > 0
                  ? h('div', { style: styles.warn }, fmt(t('requiredEnvLine'), { list: importPreview.requiredEnv.join(', ') }))
                  : null,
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
                  ? h(
                      'ul',
                      { style: styles.list },
                      (importPreview.file?.plugins ?? []).map((plugin) =>
                        h(
                          'li',
                          { key: `import-plugin:${plugin.name}` },
                          `${plugin.name}${plugin.version === '' ? '' : `@${plugin.version}`}`,
                        ),
                      ),
                    )
                  : null,
                ...(importPreview.files ?? [])
                  .filter((row) => row.status !== 'same')
                  .map((row) =>
                    h(FileRow, {
                      key: `import:${row.name}`,
                      t,
                      row,
                      diff: importPreview.diffs?.[row.name],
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
                h(
                  'div',
                  { style: styles.row },
                  h(
                    'button',
                    {
                      type: 'button',
                      style: styles.danger,
                      disabled: busy !== '' || importPreview.requiresForce === false,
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
        ),

        error === '' ? null : h('div', { style: styles.error }, error),
        message === ''
          ? null
          : h('div', { style: styles.section }, h('div', { style: styles.sectionTitle }, t('resultSection')), h('div', { style: styles.ok }, message)),
        status?.configured === false && error === '' && message === ''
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
