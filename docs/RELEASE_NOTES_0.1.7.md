# 苦力怕启动器 0.1.7 · 发布说明（审核稿）

> 对比 GitHub 当前版本：v0.1.4  
> 本稿仅用于审核，尚未上传 GitHub。

## 更新说明

- **全新极简首页**：首页只保留头像、玩家名字、「进入游戏」和一行当前实例；移除问候、仪表盘、Hero 卡、最近/固定实例、统计右栏与空状态大卡片。
- **无缝外壳**：标题栏、侧栏与页面共用同一背景，移除分隔色带、内容区圆角面板与底部状态栏；导航默认展开，窄窗口自动收起。
- **晨光 / 深林双主题**：默认改为浅色「晨光」，深色「深林」可随时切换，保留 6 套强调色、跟随系统与自定义壁纸。
- **实例页重做**：去掉占空间的大封面，改为紧凑信息卡（加载器色顶线、实例图标、加载器/版本标签、状态胶囊、单行元信息、进入游戏 + 设置）；搜索、筛选、排序、网格/列表视图全部保留。
- **首页头像与账户**：头像满铺显示（无皮肤时显示完整苦力怕占位），壁纸模式下使用实色底；侧栏账户卡只在非主页显示，主页不再重复出现账户头像。
- **启动与运行反馈**：保留启动浮层、运行中浮条、安装进度浮层、命令面板（Ctrl+K）、快捷键与诊断能力。
- **设置与关于**：设置页保留草稿保存、主题、Java、游戏与启动、下载、数据存储；关于页只保留版本、许可、仓库与免责声明，移除系统信息列表和醒目外链按钮。
- **启动器能力保留**：原版 / Fabric / Forge / NeoForge、资源中心（Mod / 整合包 / 资源包 / 光影 / 数据包）、模组依赖提示、备份、皮肤 3D 预览与披风、多账户、Java 扫描、运行检查均可用。

## 优化说明

- **首屏更轻**：页面级代码分割 + 空闲预热，首屏 JS 从 551.7 KB 降到 291.1 KB（gzip 166.2 → 90.5 KB）；皮肤 3D 引擎（约 517 KB）只在进入皮肤页时加载。
- **切换更快**：导航 hover / focus 预取目标页，首屏空闲后预热全部页面，页面切换基本无需等待。
- **静止不空转**：首页、实例页、抽屉、启动浮层与运行浮条只在需要计时时更新，空闲时不再每秒重渲染。
- **启动更安静**：Tauri 窗口预置晨光背景，打开时不再先闪深色；窗口仍按工作区自适应并记住上次尺寸。
- **体验一致性**：统一「进入游戏」「离线账户」等文案；实例页、资源页、启动浮条术语对齐；输入框内不再被 Ctrl+1..7 抢焦点；每个路由独立错误边界，单页异常不影响外壳。
- **代码与工程清理**：删除旧版 `src/components` / `src/pages` / `src/styles` 中已废弃的实现与无引用工具函数；QA 脚本归档到 `scripts/qa/`，宣传脚本归档到 `scripts/promo/`，新增文档索引与性能说明。
- **壁纸可读性**：壁纸模式下实例卡保持实色表面，头像与名称区域增加柔和衬底，避免深色/花壁纸导致内容发灰。

## 修复

- 修复矮窗口（内容高度 ≤660px）下头像框被缩到 108px、内部头像仍按 136px 渲染导致被裁切的问题。
- 修复实例卡片在壁纸模式下过于透明、文字和按钮发灰的问题。
- 修复默认主题切换后设置页文案仍描述“深林为默认”的错位，并同步调整主题卡片顺序。
- 修复主题切换、停止游戏、嵌套对话框 Esc、命令面板焦点等交互细节。

## 兼容与升级

- 便携数据结构不变：`CreeperCore/` 配置、窗口尺寸记录、`.minecraft` 目录均沿用；无需迁移数据。
- 升级后会沿用本机已保存的主题偏好；新安装默认使用「晨光」。
- 默认窗口约 1000×640，最小 880×560；支持 Windows 10/11，便携 exe，MIT 许可。

## 发布标题与标签建议

- 标题：`苦力怕启动器 v0.1.7 · 干净、安静的极简启动器`
- 标签：`v0.1.7`

---

# Creeper Core 0.1.7 · Release Notes (Review Draft)

> Comparison baseline: GitHub v0.1.4  
> Review draft only — not uploaded yet.

## What's New

- **Minimal launch home**: avatar, player name, a single “Enter Game” button, and one line for the current instance. Removed greetings, dashboard widgets, hero cards, recent/pinned instances, stats sidebar, and large empty-state cards.
- **Seamless shell**: titlebar, sidebar, and page share one background; removed separator bands, the rounded content panel, and the bottom status bar. Navigation is expanded by default and collapses on narrow windows.
- **Dawn / Deep Forest themes**: light “Dawn” is now the default; dark “Deep Forest” remains optional, with 6 accent palettes, system-follow, and custom wallpapers.
- **Rebuilt instances page**: removed oversized abstract cover art in favor of compact information cards (loader accent line, instance icon, loader/version chips, status chip, one meta line, Enter Game + Settings). Search, filters, sorting, grid/list views are all retained.
- **Home avatar & account**: the avatar now fills its frame (with a full creeper placeholder when no skin is set) and uses a solid surface over wallpapers. The sidebar account card is hidden on Home only, so it no longer duplicates the large avatar.
- **Launch feedback**: launch overlay, in-game pill, install progress dock, command palette (Ctrl+K), shortcuts, and diagnostics are preserved.
- **Settings & About**: settings keep draft-saving, theme, Java, launch, downloads, and data sections; About now contains only version, license, repository, and disclaimer — no system-info grid or oversized external-link button.
- **Launcher capabilities retained**: vanilla / Fabric / Forge / NeoForge, resource center (mods / modpacks / resource packs / shaders / datapacks), mod dependency checks, backups, 3D skin preview and capes, multi-account, Java scan, and runtime diagnostics.

## Improvements

- **Lighter first paint**: route-level code splitting plus idle prefetch reduced the initial JS bundle from 551.7 KB to 291.1 KB (gzip 166.2 → 90.5 KB). The 3D skin engine (~517 KB) now loads only on the Skin page.
- **Faster navigation**: hover/focus prefetch for the target page and idle prefetch for all pages; route changes are effectively instant.
- **No idle ticking**: Home, Instances, the instance drawer, launch overlay, and in-game pill only update timers while they actually need to; idle screens no longer re-render every second.
- **Quieter startup**: the Tauri window now starts with the Dawn background, avoiding a dark flash; adaptive sizing and remembered window bounds are preserved.
- **UX consistency**: unified labels (“Enter Game”, “Offline Account”), terminology across Instances/Resources/in-game pill, guarded navigation shortcuts inside inputs, and per-route error boundaries so one page cannot take down the shell.
- **Code & project cleanup**: removed obsolete `src/components`, `src/pages`, and `src/styles` implementations plus unused helpers; QA scripts now live in `scripts/qa/`, promo tooling in `scripts/promo/`, with a new docs index and performance notes.
- **Wallpaper readability**: instance cards keep a solid surface in wallpaper mode, and the avatar/name area gets a soft backdrop for contrast on busy wallpapers.

## Fixes

- Fixed avatar clipping on short windows (content height ≤660px) where the frame shrank to 108px while the avatar remained 136px.
- Fixed washed-out instance cards over wallpapers.
- Fixed the theme description still claiming “Deep Forest is the default” after the default changed to Dawn, and corrected theme tile order.
- Fixed interaction details around theme switching, stop-game confirmation, nested dialog Escape handling, and command-palette focus.

## Compatibility & Upgrade Notes

- Portable data layout is unchanged: `CreeperCore/` config, remembered window bounds, and `.minecraft` are reused; no data migration required.
- Existing theme preferences are respected; fresh installs default to Dawn.
- Default window around 1000×640, minimum 880×560; Windows 10/11, portable exe, MIT licensed.

## Suggested Release Title & Tag

- Title: `Creeper Core v0.1.7 · A quieter, cleaner launcher`
- Tag: `v0.1.7`