# 更新日志

## 0.2.0 — 2026-12-28

### 核心能力

- **崩溃智能归因与一键修复**（`core/src/crash.rs` + `src/features/launch/crashActions.ts`）
  - 进程异常退出时按本次启动时间戳采集新鲜 `stdout/stderr`、`latest.log`、`crash-reports/crash-*.txt` 与 `hs_err_pid*.log`，避免旧日志误报。
  - 覆盖 21 类常见故障：精确反推缺少的 Java 大版本、旧版 Forge 需要 Java 8、不兼容自定义 JVM 参数、堆内存溢出与系统预留不足区分、OptiFine 与 Sodium/Iris 冲突、缺失前置模组提取、重复模组、Mixin 冲突、TOML/JSON 配置损坏、世界存档损坏/锁占用、NVIDIA/AMD/Intel 显卡驱动 `hs_err`、OpenGL 上下文失败、外置登录与会话过期、路径含 `!`、核心文件缺失、文件权限占用及常见 Windows 退出码；精准识别 Minecraft 26.x 关闭收尾的 `Client shutdown from post-main`（退出码 `-8`）为正常关闭。
  - 崩溃面板提供对应一键操作：安装并切换托管 Java、调整实例内存、重置 JVM 参数、禁用匹配到的冲突模组 `.jar`、跳转资源中心并预填缺失前置搜索词、打开配置/崩溃目录或备份恢复、导出脱敏诊断包。
- **外置皮肤站登录（Yggdrasil / Authlib-Injector）**（`core/src/yggdrasil.rs`）
  - 支持标准 ALI 自动发现、LittleSkin 快捷预设、多角色选择、令牌刷新、自动下载并 SHA-256 校验 `authlib-injector.jar` 并注入 `-javaagent` 与预取元数据。
- **整合包导入导出与全加载器支持**（`core/src/modpack.rs`）
  - 支持导入本地 `.mrpack`（自动补齐 Vanilla / Fabric / Quilt / Forge / NeoForge 基础加载器、并发校验下载、Zip-Slip 路径防护）以及将实例导出为 `.mrpack`（自动排除个人存档与日志）。
- **多实例并发与日志隔离**（`src-tauri/src/state.rs`、`src/store/gameSlice.ts`）
  - 每个运行中的游戏进程独立维护 PID 日志缓冲与退出事件；多实例同时运行时可在面板顶部切换会话。
- **检查更新与脱敏诊断导出**（`core/src/updater.rs`、`src-tauri/src/commands/bootstrap.rs`）
  - 设置页支持按 SemVer 检查 GitHub Releases 新版本；运行检查弹窗支持一键导出脱敏诊断文本。

### 界面与小窗

- **4 套主题布局与 430×580 小窗模式**：保留左侧悬浮导航（主题 1）、深色宽屏（主题 2）、顶部极简留白（主题 3），新增底部轻导航小窗（主题 4）；默认窗口缩至 `940×600`，小窗独立记忆 `430×580` 尺寸。
- **克制配色与细节打磨**：默认主按钮与强调色采用草绿 `#5f9e36`（配套深浅色态，保留极简墨黑等 7 组强调色）；启动胶囊改为与待机等高的原位单行进度条（零纵向跳动）；去掉顶栏冗余文字标题、鼠标发光追踪与杂乱默认背景，保留纯色默认与自定义本地壁纸；修复 WebView2 粗滚动条与小窗全站 17 屏排版溢出。

### 安全与工程质量

- Windows 令牌加密（`core/src/secret.rs`）在 DPAPI 失败时直接报错，不再静默回落明文。
- 新增 `rust-toolchain.toml` 锁定 `stable-x86_64-pc-windows-msvc`，拆分原 `download.rs`、`modrinth.rs`、`HomePage.tsx`、`ModsPage.tsx`、`launch.rs` 大文件，生产代码零 `.unwrap()`、`cargo clippy -D warnings` 零告警。
- 补齐 79 项 Rust 单元测试、9 项前端不变量测试、Playwright E2E 冒烟测试与 GitHub Actions CI 工作流。

---

## 0.1.7 — 2026-11-30

- 以新设计 token 与 CSS Modules 重建界面，引入资源中心、皮肤工作室、命令面板与页面级懒加载。

## 0.1.6 — 2026-11-29

- 移除启动加载页与旧主题，新增独立皮肤页、设置分区导航与冷启动缓存复用。

## 0.1.5 — 2026-11-25

- 移除皮肤桌宠，修复壁纸铺满与亮色壁纸文字对比度，增加重启游戏按钮。
