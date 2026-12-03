# 测试与验证记录 · Creeper Core 0.1.7

> 环境：Windows 11 · 24 线程 / 31.8 GB · Rust 1.96（MSVC）· Node 24 / pnpm 11 · Chromium 1254（Playwright）· WebView2
> 记录时间：2026-11-30

## 1. 自动化

### Rust 引擎（creeper-core）

```powershell
. .\scripts\_msvc.ps1; Enter-MsvcEnvironment
cargo test -p creeper-core
cargo check -p creeper-core -p creeper-core-launcher
```

0.1.7 验证结果：

- `cargo check` 通过（MSVC 工具链，2m15s 冷启动）。
- 既有 42 个引擎测试覆盖：版本继承合并、`jar_id`、Fabric summary 解析、`rules_allow`、Maven coords、native artifact 架构过滤、legacy native classifier、Java 版本解析与最低兼容选择、离线 UUID、JVM 参数解析、ZIP 路径安全、模组元数据与依赖、启用/禁用、快照创建/列表/恢复、配置 BOM/损坏自愈、崩溃签名。
- 0.1.7 未改动 Rust 业务逻辑，仅提升 workspace/tauri 版本号与窗口默认尺寸。

### 前端静态检查

```powershell
pnpm exec tsc --noEmit
pnpm build          # tsc --noEmit + vite build
```

0.1.7 验证结果：`tsc` 0 error（含全部 `src/features`、`src/ui`、`src/design`）。

### 浏览器 mock 与 UI 工具

```powershell
pnpm dev            # http://127.0.0.1:1420，使用 src/lib/mock.ts
pnpm shot           # scripts/qa/shot.mjs：多路由 / 多分辨率 / 明暗主题截图
pnpm audit          # scripts/qa/audit.mjs：横向溢出 / 无名称按钮 / 过小字体 / 文本截断
node scripts/qa/flow.mjs      # 启动确认 → 启动浮层 → 成功 → GamePill → 命令面板 → 明暗切换 → 停止
node scripts/qa/actions-install.mjs   # 安装游戏（进度 + 取消）、模组开关、创建备份
node scripts/qa/actions-account.mjs  # 离线账户创建、设置滚动、保存条、保存
node scripts/qa/dialogs.mjs   # 实例抽屉、资源详情抽屉、模组详情、创建备份、账户弹窗
```

截图目录：`shots/`（gitignore）；正式截图在 `docs/screenshots/0.1.7-*.png`。

## 2. 0.1.7 验证矩阵

### 外壳

- 1280×800 / 1000×640 / 960×600 / 880×560 四档下：7 个页面 `document.scrollWidth === viewport`、`main.scrollWidth === clientWidth`，无横向溢出。
- 无名称按钮 0 个；可见文本字号 ≥11px；无被截断的标题文本。
- 深色 / 浅色主题下：标题栏、导航、页面标题、卡片、表单文字对比度正常；强调色只驱动主操作与选中态。
- 页面切换纯淡入；sticky 工具栏（实例/下载/模组/备份/设置）无错位。
- 命令面板：Ctrl+K 打开、过滤、↑↓ 选择、Enter 执行、Esc 关闭；页面/实例/操作三组结果正确。
- 快捷键：Ctrl+1..7 切页、Ctrl+B 折叠导航、Ctrl+Enter 启动。

### 主页

- 首屏只有：中央头像（点击切换账户）、唯一主按钮（进入游戏 / 回到游戏 / 创建账户 / 安装游戏版本）、一行实例名（点击打开实例选择）。
- 没有问候语、Hero 封面卡、最近实例、固定实例、右栏、统计、最近存档或空状态大卡片。
- 顺序为头像 → 玩家名字 → 主按钮 → 一行实例切换；无账户时名字显示"未登录"、按钮为创建账户；无版本时按钮为安装游戏版本。
- 无底部状态栏；诊断入口在设置 → 游戏与启动的"运行检查"，以及 Ctrl+K 命令面板；运行状态只在首页与跨页面运行浮条中展示。
- 截图：`0.1.7-home.png`（默认晨光）、`0.1.7-dark.png`（深林主题）。

### 启动流程

- 有模组依赖问题时先弹出确认（去处理 / 仍然启动）。
- 启动浮层：准备启动 → 构建启动链 → 启动 Java → 等待窗口四段状态、日志展开、转入后台；mock 在 2.6s 后触发 game-ready。
- 成功后对勾动画 + 1.8s 自动收起；极简主页的主按钮显示"回到游戏"与运行计时；其他页面出现运行浮条（回到游戏 / 停止 / 重启 / 打开目录）。
- 停止游戏后 toasts 与状态复位；安装/取消不再留下错误任务卡。
- 截图：`shots/flow/*`。

### 实例

- 网格/列表两种视图、搜索、加载器筛选、排序、固定、设为当前、打开目录、修复、删除（二次确认）。
- 实例抽屉：启动设置（Java / 内存 / JVM / 隔离）、保存并 toast、游戏目录、上次游玩、打开目录、危险区。
- 删除实例会清理 config 与磁盘目录（引擎侧）。
- 截图：`0.1.7-instances.png`、`0.1.7-instance-drawer.png`。

### 资源中心

- 游戏：加载器 + 渠道 + 搜索 + 年份分组版本列表；安装进度行内 76% + 右下 InstallDock；取消后 toast「已取消安装」、无残留错误卡。
- Mod / 资源包 / 光影 / 数据包：目标实例 + 搜索 + 排序 + 卡片网格；详情抽屉画廊/简介/必需依赖/版本列表/sticky 安装条；来源标记 Mojang / Modrinth / MCIM。
- 整合包：仅 Fabric 实例可选，安装后创建独立实例。
- 截图：`0.1.7-downloads.png`、`0.1.7-project-drawer.png`。

### 模组 / 备份

- 模组：实例上下文、问题横幅、筛选、卡片、开关（禁用后计数 10→9）、检查更新、导入、拖拽区、详情弹窗（依赖/冲突/文件信息/删除）。
- 备份：实例选择、统计（数量/占用/最近）、创建（名称/备注/存档或完整）、列表、恢复说明（自动安全快照）、删除确认。
- 截图：`0.1.7-mods.png`、`0.1.7-backups.png`。

### 皮肤 / 设置 / 账户

- 皮肤：3D 预览（WebGL/skinview3d，懒加载）、皮肤库、披风、账号；本地导入校验与离线说明。
- 设置：分区导航 sticky、草稿 + 保存条 + Ctrl+S、字段内联校验；主题/强调色/壁纸即时生效；保存后 `store.applyConfig`，再次打开/首页读取新配置。
- 账户：首页头像显示名字与皮肤、离线创建并切换、多账户切换、删除二次确认；MSA 登录等待/失败态（mock 下只能覆盖失败态）。
- 截图：`0.1.7-skin.png`、`0.1.7-settings.png`、`0.1.7-palette.png`。

## 3. 需要桌面版（Tauri）复验的项

浏览器 mock 无法覆盖以下真实链路，发布前应在 `pnpm tauri dev` 中复验：

- 窗口拖拽（`data-tauri-drag-region`）、最小化/最大化/关闭。
- 首次启动窗口是否按屏幕工作区自适应（约 52%×63%，限制 960–1040 × 600–700）、调整尺寸后关闭再启动是否恢复（`window.json`），以及恢复尺寸是否被限制在当前显示器工作区内。
- 真实 Mojang 清单下载与安装进度事件；安装/取消的磁盘状态。
- Java 探测、启动参数拼装、game-start/game-ready/game-exit 真实事件与日志。
- Microsoft 登录窗口、token 刷新、皮肤上传/披风切换。
- 实例截图封面（`instance_covers`）、打开目录、系统对话框。
- 真实 3D 皮肤（导入本地 PNG 后 WebGL 渲染与拖拽旋转）。
- 便携数据目录与配置迁移。

## 4. 已知缺口

- 模组依赖检查仍是静态 mod ID 检查，不校验版本范围。
- 整合包只支持 Fabric。
- mock 数据不覆盖全部错误分支（如安装失败的磁盘错误、MSA 成功登录）。
- 无自动化单元测试覆盖 React 组件；当前依赖 tsc + Playwright 截图/审计 + 手工交互脚本。