# 苦力怕启动器 · Creeper Core

<p align="center">
  <img src="docs/screenshots/icon.png" width="104" alt="Creeper Core" />
</p>

<p align="center">
  从零构建的 Minecraft 启动器：Tauri 2 + Rust 引擎 + React 19，本地优先，便携运行。
</p>

<p align="center">
  <code>v0.1.7</code> · Windows 10/11 · MIT License
</p>

---

Creeper Core 不是一个网页套壳。它分成两层：

- **Creeper Core（Rust）**：版本继承解析、Mojang 规则求值、并行下载、SHA-1 校验、Java 探测、参数拼装、进程守护、崩溃识别、模组元数据、ZIP 备份。
- **Creeper Shell（Tauri + React）**：窗口、权限、typed IPC、极简启动首页、资源中心、皮肤工作室、启动过渡、命令面板与本地游玩历史。

## 0.1.7：界面重做

0.1.0 的 UI 重构没有达到可用标准——字号过小、单层白卡片、默认窗口与页面尺寸错位、1.2 万行样式互相覆盖。0.1.7 从设计系统开始重做：目前本人还是不满意当前的UI整体设计未来可能会继续重构

- **浅色默认（晨光）+ 深色主题 + 6 套强调色**，token 驱动，支持跟随系统与自定义壁纸。
- **极简启动页**：首页只有头像、玩家名字、进入游戏和一行实例切换；没有问候、卡片与状态栏，其他入口都在侧栏/设置里。
- **无缝外壳**：标题栏、侧栏与页面共用背景，没有分隔色带、圆角面板与底部状态栏；导航默认展开，窄窗口自动收起。
- **轻量快速**：页面级代码分割 + 空闲预热，首屏 JS 从 552 KB 降到 291 KB（gzip 166→90 KB），空闲时没有定时器空转（见 [docs/PERFORMANCE.md](docs/PERFORMANCE.md)）。
- **统一 UI 原语**：Button、Card、Dialog、Drawer、Menu、Select、Tabs、Toasts…页面不再临时拼样式。
- **完整交互反馈**：启动五段状态、安装浮层、运行中浮条、命令面板（Ctrl+K）、骨架/空态/错误态、焦点环与键盘导航。
- **紧凑自适应窗口**：默认按屏幕工作区取约 52% × 63%（960–1040 × 600–700），记住上次尺寸，最小 880×560；正文 13px 起，不再有 9px 英文眉题。
- **版本重定**：0.1.7 作为这一版的新基线。

## 一眼看

| 主页 | 启动过渡 |
| --- | --- |
| ![主页](docs/screenshots/0.1.7-home.png) | ![启动过渡](docs/screenshots/0.1.7-launching.png) |

| 实例（紧凑卡片） | 实例设置 |
| --- | --- |
| ![实例（紧凑卡片）](docs/screenshots/0.1.7-instances.png) | ![实例设置](docs/screenshots/0.1.7-instance-drawer.png) |

| 资源中心 | 资源详情 |
| --- | --- |
| ![资源中心](docs/screenshots/0.1.7-downloads.png) | ![资源详情](docs/screenshots/0.1.7-project-drawer.png) |

| 模组管理 | 备份 |
| --- | --- |
| ![模组管理](docs/screenshots/0.1.7-mods.png) | ![备份](docs/screenshots/0.1.7-backups.png) |

| 皮肤工作室 | 设置 |
| --- | --- |
| ![皮肤工作室](docs/screenshots/0.1.7-skin.png) | ![设置](docs/screenshots/0.1.7-settings.png) |

| 命令面板 | 深色主题 |
| --- | --- |
| ![命令面板](docs/screenshots/0.1.7-palette.png) | ![深色主题](docs/screenshots/0.1.7-dark.png) |

首次启动（真实 Tauri 桌面版，尚未安装版本时的空状态）：

![首次启动](docs/screenshots/0.1.7-first-run.png)

> 截图中的 Minecraft 画面、名称与角色形象归 Mojang Studios / Microsoft 所有，仅用于展示本启动器功能，不在 MIT 许可范围内。

## 功能

- **启动核心**：版本继承解析、规则求值、官方清单下载、SHA-1 校验、原子落盘、TNT Cache 复用、Java 探测与兼容选择。
- **正版登录**：内嵌 Microsoft 官方登录窗口（OAuth 授权码 + PKCE）；自动获取正版档案、在线皮肤、披风与 Minecraft access token；支持多账户。
- **启动体验**：检测到游戏窗口后才显示"启动完成"；五段启动状态、实时日志、失败原因与建议、失败后重试/修复；成功后自动收起为运行浮条。
- **实例管理**：原版 / Fabric / Forge / NeoForge；按实例隔离游戏目录；实例抽屉里改 Java、内存、JVM 参数、隔离；修复文件、备份、删除。
- **资源中心**：官方游戏版本（按年份分组）、Modrinth 模组 / 整合包 / 资源包 / 光影 / 数据包；卡片网格 + 详情抽屉 + sticky 安装条 + 已安装状态 + 取消下载。
- **模组**：Fabric / Quilt / Forge / NeoForge 元数据；依赖缺失与冲突检查（含 JiJ）；启用/禁用；导入；永久删除；更新检查。
- **皮肤与披风**：3D 预览（skinview3d）、4 列皮肤库、Microsoft 皮肤上传/恢复、已有披风切换；离线账户本地皮肤资源包。
- **备份**：存档/完整快照、恢复前安全快照、ZIP 路径穿越防护。
- **Creeper Sense**：运行检查（Java / 核心文件 / 内存 / 模组依赖 / 路径），缺失文件一键修复。
- **外观**：深色 / 浅色 / 跟随系统、6 套强调色、自定义壁纸与不透明度、减少动效。
- **桌面细节**：Ctrl+K 命令面板（无可见按钮，键盘入口）、Ctrl+1..7 切页、Ctrl+B 折叠导航、Ctrl+Enter 启动、记住上次窗口尺寸。
- **便携**：配置、皮肤、WebView 数据、`.minecraft` 默认在 exe 旁边。

## 项目结构

```
core/                 Rust 引擎：版本解析、下载校验、Java、启动、备份、模组元数据、运行检查
src-tauri/            Tauri 2 外壳与窗口/进程/IPC 命令
src/
  design/             token、基础样式、动效
  ui/                 设计系统原语（Button/Dialog/Drawer/...）
  components/         品牌图形与皮肤渲染
  features/           home / instances / downloads / mods / backups / skin / settings / shell / launch / accounts
  app/                路由、快捷键、错误边界、页面懒加载
  lib/                bridge、mock、format、theme、history、皮肤等
docs/                 设计、架构、性能、测试、QA、宣传物料
scripts/
  qa/                 UI 审计、截图、交互回归
  promo/              宣传图 / 宣传视频生成脚本
  build.ps1 等        构建与开发辅助
release/              便携 exe（release/CreeperCore.exe）
```

## 宣传物料

<p align="center">
  <a href="docs/media/banner-3x1.png"><img src="docs/media/banner-16x9.png" alt="苦力怕启动器 0.1.7" width="720" /></a>
</p>

- 3:1 横幅：[`docs/media/banner-3x1.png`](docs/media/banner-3x1.png)（3000×1000）
- 16:9 封面：[`docs/media/banner-16x9.png`](docs/media/banner-16x9.png)（1920×1080）
- 宣传文案：[`docs/PROMO.md`](docs/PROMO.md)
- 中英发布说明：[`docs/RELEASE_NOTES_0.1.7.md`](docs/RELEASE_NOTES_0.1.7.md)
- 宣传视频：[`docs/media/promo-0.1.7-final.mp4`](docs/media/promo-0.1.7-final.mp4)（30.2s / 1920×1080 / 30fps / H.264 + AAC，原创 Minecraft 风格 BGM），封面 [`docs/media/promo-poster-final.png`](docs/media/promo-poster-final.png)，分镜说明 [`docs/PROMO_VIDEO.md`](docs/PROMO_VIDEO.md)

## 快速开始（开发）

### 环境

- Windows 10 1809+ / Windows 11，WebView2 Runtime
- Node.js 20+ / pnpm 10+
- Rust 1.90+，MSVC toolchain
- Visual Studio 2022/2026 Build Tools（C++ 工具链）
- JDK 8–26 中至少一个（启动器也会自动探测）

```powershell
pnpm install

# 推荐：自动导入 MSVC 环境
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/dev.ps1
```

或手动：

```powershell
# 在 “x64 Native Tools Command Prompt for VS” 中
$env:RUSTUP_TOOLCHAIN = "stable-x86_64-pc-windows-msvc"
pnpm tauri dev
```

### 只调界面（浏览器 mock）

```powershell
pnpm dev            # http://127.0.0.1:1420，使用 src/lib/mock.ts 的浏览器预览数据
pnpm shot           # 截图到 shots/
pnpm audit          # UI 溢出 / 无名称按钮 / 过小字体审计
```

### 测试与构建

```powershell
# Rust 引擎测试
cargo test -p creeper-core

# TypeScript 检查 + 前端构建
pnpm build

# 便携 exe
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/build.ps1
```

产物：`release/CreeperCore.exe`。

## 数据与隐私

- 默认便携：`CreeperCore/config.json`、`CreeperCore/window.json`（窗口尺寸记录）、`CreeperCore/EBWebView`、`.minecraft/` 都在 exe 旁边。
- 配置里只保存 Minecraft access token、Microsoft refresh token 和过期时间；密码不会经过启动器。
- 启动器没有遥测、账号上传或云同步。
- 崩溃分析读取本地日志；不会自动上传。
- 删除数据：关闭启动器后删除 exe 旁边的 `CreeperCore` 和 `.minecraft` 目录即可。
- 详见 [PRIVACY.md](PRIVACY.md) 与 [SECURITY.md](SECURITY.md)。

## 已知限制

- 只支持 Windows；未做 macOS / Linux 构建。
- exe 未签名，SmartScreen 可能拦截。
- Microsoft 登录依赖对 `login.microsoftonline.com`、`*.xboxlive.com`、`api.minecraftservices.com` 的网络访问；XSTS 在部分网络需要系统代理 / VPN / TUN。
- 模组依赖检查是静态元数据检查；目前只检查 mod ID，不校验版本范围，可能误报或漏报。
- 整合包目前支持 Fabric 基础版本；CurseForge、OptiFine、Quilt 安装器仍在路线图中。
- 不包含 Minecraft 客户端、资源或账户凭据；首次使用需自行安装版本并拥有正版账户（如使用正版登录）。

## 参与

欢迎提交 Issue / PR。请先阅读 [CONTRIBUTING.md](CONTRIBUTING.md)，不要在 Issue 或截图中附带 `config.json`、access token、refresh token、`panic.log` 或包含个人路径的完整日志。

## 声明

本项目不是 Mojang Studios、Microsoft、PCL2 或其作者的官方产品，也与它们没有关联。

- “Minecraft”名称、游戏资源、角色形象及相关商标归 Mojang Studios / Microsoft 所有。
- 本仓库不包含 Minecraft 客户端 JAR、游戏资源对象或账户令牌。
- 启动器仅从 Mojang 官方公开分发端点下载游戏文件；使用本项目即表示你同意 Minecraft EULA。
- 苦力怕图标是根据苦力怕的公开形象重绘的像素图，仅用于界面装饰；商业使用前请自行确认商标与素材边界。
- 本项目代码以 MIT License 发布；第三方依赖、Minecraft 素材与截图不自动适用 MIT。

## 许可证

[MIT](LICENSE)

第三方组件与素材说明见 [THIRD_PARTY.md](docs/THIRD_PARTY.md)。
