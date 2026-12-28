# 苦力怕启动器 · Creeper Core

<p align="center">
  <img src="docs/screenshots/icon.png" width="96" alt="Creeper Core" />
</p>

<p align="center">
  一个轻量的 Windows Minecraft 启动器。Rust 负责核心逻辑，Tauri 2 + React 负责界面，单文件便携运行，没有广告和多余弹窗。
</p>

<p align="center">
  <code>v0.2.0</code> · Windows 10/11 · 单 exe 约 9 MB · MIT License
</p>

---

写这个启动器的初衷很简单：想找一个点开就能直接进游戏、平时挂在桌面上不吵眼、出了崩溃能说人话的工具。

项目分成两层：

- **核心层（`core/`，Rust）**：版本继承解析、Mojang 规则求值、多线程下载与校验、Java 扫描与托管安装、微软正版与外置皮肤站登录、5 种常见加载器安装、`.mrpack` 整合包导入导出、CAS 去重快照备份、21 类崩溃日志归因。
- **界面层（`src-tauri/` + `src/`，Tauri 2 + React 19）**：窗口管理与 IPC、4 套克制的布局主题（含 430×580 桌面小窗）、资源中心、模组管理、3D 皮肤预览与一键崩溃处理。

## 界面一览（v0.2.0）

默认纯色底配草绿主按钮，不堆无意义的卡片、仪表盘或花哨特效；想要壁纸也可以在设置里自行上传本地图片。

| 主题 1 · 左侧悬浮导航 | 主题 2 · 深色宽屏 |
| --- | --- |
| ![主题 1](docs/screenshots/0.2.0-home-theme1.png) | ![主题 2](docs/screenshots/0.2.0-home-theme2.png) |

| 主题 3 · 顶部极简留白 | 主题 4 · 430×580 口袋小窗 |
| --- | --- |
| ![主题 3](docs/screenshots/0.2.0-home-theme3.png) | <img src="docs/screenshots/0.2.0-home-compact.png" width="300" alt="主题 4 小窗" /> |

| 资源中心（Modrinth） | 模组管理与依赖检查 |
| --- | --- |
| ![资源中心](docs/screenshots/0.2.0-downloads.png) | ![模组管理](docs/screenshots/0.2.0-mods.png) |

| 崩溃自动归因与一键处理 | 外观设置 |
| --- | --- |
| ![崩溃归因](docs/screenshots/0.2.0-crash-diagnosis.png) | ![外观设置](docs/screenshots/0.2.0-settings.png) |

> 截图中的 Minecraft 相关名称与角色形象归 Mojang Studios / Microsoft 所有，仅用于展示启动器功能。

## 主要功能

- **多账户登录**
  - **Microsoft 正版**：内嵌官方 OAuth 登录窗口，自动同步档案、皮肤与披风。
  - **外置皮肤站（Yggdrasil / Authlib-Injector）**：内置 LittleSkin 快捷预设，支持标准 ALI 发现、多角色选择、自动下载并 SHA-256 校验 `authlib-injector.jar`。
  - **离线账户**：本地生成 UUID，支持离线自定义皮肤资源包。
  - 所有账户令牌在 Windows 上均通过系统 DPAPI 绑定当前用户加密保存，不落明文。
- **版本、加载器与整合包**
  - 支持 **原版、Fabric、Quilt、Forge、NeoForge**，按实例自动隔离游戏目录。
  - 支持搜索安装 Modrinth 模组、整合包、资源包、光影、数据包，并可**导入本地 `.mrpack` 整合包**或将现有实例**导出为 `.mrpack`**（导出时自动排除个人存档与日志）。
  - 模组页支持拖拽 `.jar` 导入、静态解析缺失前置与版本冲突（含嵌套 JiJ 依赖）、一键检查更新。
- **崩溃自动归因（v0.2.0 新增）**
  - 游戏异常退出时，只读取本次启动生成的实时日志、`latest.log`、`crash-reports/crash-*.txt` 和 `hs_err_pid*.log`，避免拿上一次的旧日志乱报。
  - 内置 21 类高频规则：从 `class file version` 反推具体缺少的 Java 大版本、旧版 Forge 误用高版本 Java、无效 JVM 参数、堆内存溢出与系统预留不足区分、OptiFine 与 Sodium/Iris 冲突、缺失前置模组 ID 提取、重复模组、Mixin 冲突、`.toml` 配置损坏、存档损坏或锁冲突、NVIDIA/AMD/Intel 驱动导致的 `hs_err` 原生崩溃，以及常见 Windows 退出码。
  - 诊断面板直接给出可执行的处理按钮：一键安装并绑定对应托管 Java、调高/调低该实例内存、重置自定义 JVM 参数、禁用匹配到的冲突模组 `.jar`、跳到资源中心并填好缺失前置名称、打开备份恢复或导出脱敏诊断报告。
- **多实例并发与实时日志**
  - 支持同时运行多个游戏实例，按进程 PID 隔离各自日志流；等待游戏窗口真正出现后才标记就绪。
- **Java 托管与存档快照**
  - 自动扫描本机 JDK，缺对应版本时可从 Eclipse Adoptium 一键下载校验便携版 Java 8 / 17 / 21。
  - 备份采用内容寻址去重（CAS），恢复前自动留一份安全快照，解压带路径穿越校验。
- **4 套布局与桌面细节**
  - 默认窗口 `940×600`，切到「主题 4」自动变为 `430×580` 小窗，两种尺寸各自独立记忆。
  - 支持浅色 / 深色 / 跟随系统、7 组强调色（默认草绿 `#5f9e36`）、本地壁纸、`Ctrl+K` 命令面板、`Ctrl+1..7` 切页、`Ctrl+Enter` 启动。
  - 默认便携模式，所有启动器数据都在 `.exe` 同级目录，不往系统盘到处写残留。

## 下载与使用

直接到 [Releases](https://github.com/Naohuah/CreeperCore/releases) 下载最新的 `CreeperCore.exe`（便携单文件），放到空文件夹里双击运行即可。

> Windows 下首次运行可能会看到 SmartScreen 提示，这是因为个人开源构建还没有购买商业代码签名证书。介意的话可以直接用下面的步骤从源码本地编译。

## 本地编译与测试

需要环境：Windows 10/11（自带 WebView2）、Node.js 20+、pnpm 10+、Rust（已通过 `rust-toolchain.toml` 固定为 `stable-x86_64-pc-windows-msvc`）与 VS C++ Build Tools。

```powershell
pnpm install

# 开发模式（启动桌面端）
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/dev.ps1

# 仅浏览器调试 UI（使用 src/lib/mock.ts 模拟数据）
pnpm dev

# 跑全套测试（Rust 单测 + 前端不变量测试 + Playwright E2E）
cargo test --workspace
cargo clippy --workspace --all-targets -- -D warnings
pnpm test
pnpm build
pnpm test:e2e

# 编译便携版 Release exe（输出到 release/CreeperCore.exe）
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/build.ps1
```

## 目录结构

```text
core/                 Rust 启动核心（版本、下载、加载器、Java、登录、模组、备份、整合包、崩溃归因）
src-tauri/            Tauri 2 桌面壳层、窗口记忆、并发进程与 IPC 命令
src/
  design/             设计 token、基础样式、动效
  ui/                 通用界面原语组件
  features/           主页、实例、资源、模组、备份、皮肤、设置、启动与崩溃面板
  store/              Zustand 分片状态管理
  lib/                IPC 桥接、本地 mock、主题与工具函数
tests/                前端不变量与逻辑测试
scripts/              构建辅助与 Playwright QA 脚本
```

## 数据与隐私

启动器不收集任何使用统计，也不会自动上传日志或配置。具体存储位置与联网清单见 [docs/PRIVACY.md](docs/PRIVACY.md)，安全反馈见 [docs/SECURITY.md](docs/SECURITY.md)，参与贡献见 [docs/CONTRIBUTING.md](docs/CONTRIBUTING.md)。

## 当前局限（如实说明）

- 目前只面向 Windows 构建和测试，未提供 macOS / Linux 安装包。
- 可执行文件未做商业代码签名，新版本首次运行可能触发系统拦截提示。
- 整合包目前支持 Modrinth 的 `.mrpack` 导入导出，**暂不支持 CurseForge（`.zip`）搜索与导入**。
- 更新检查目前会核对 GitHub Releases 新版本并引导打开下载页，尚未做后台静默自更新。
- 微软正版登录需要本机网络能正常连通 Microsoft / Xbox Live 服务。

## 声明与许可

- 本项目为独立开源项目，与 Mojang Studios、Microsoft 或其他第三方启动器无关。
- Minecraft 名称、资源与角色形象归 Mojang Studios / Microsoft 所有，本仓库不包含任何游戏本体文件。
- 源码按 [MIT License](LICENSE) 开源，第三方依赖说明见 [docs/THIRD_PARTY.md](docs/THIRD_PARTY.md)。
