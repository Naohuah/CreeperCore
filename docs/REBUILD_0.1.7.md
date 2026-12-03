# Creeper Core 0.1.7 重构总纲（重建版）

> 状态：执行中。本文件是 0.1.7 全量重构的唯一设计契约。
> 所有参与重构的 agent 都必须先读本文件，再读 `docs/DESIGN.md`（旧版设计说明，仅作历史参考，不再遵循）。

## 0. 为什么要重做

0.2.0 的问题不是"不够好看"，而是：

1. 字体过小（页面正文 10.5–11.5px，关键信息 9px），在 785×550 的默认窗口里像被压扁的后台表单。
2. 页面是"白卡片 + 浅绿底"的单层平面，没有表面层级、没有光影、没有封面/图像，玩家身份感消失。
3. 信息架构是"页面 = 表格"，没有实例这一核心对象；启动页是巨大的空白 + 一个按钮。
4. 组件层只有 7 个原语，页面各自堆样式；样式总量 12k 行、大量覆盖与失效选择器。
5. 缺少产品级的"细节"：加载骨架、空状态、错误恢复、悬停/焦点/按压、键盘导航、破坏性操作确认、启动过渡、安装浮层。
6. 默认窗口 785×550 与页面设计宽度不匹配，真实使用中大量元素被挤压。
7. 标题栏、侧栏、账户、启动状态互相独立，没有"启动器"的整体感。

0.1.7 的目标：**以实例为中心的现代桌面启动器**。玩家打开后 3 秒内知道"点哪里开始游戏"，日常使用中所有操作都有明确反馈，界面有苦力怕的身份但不过度装饰。

## 1. 参考项目已确认的做法

详细调研见 `docs/research/axolotl.md` 与 `docs/research/blockhelm.md`（由调研 agent 产出）。以下为已经确定的结论：

### 从 Axolotl / Modrinth 借鉴（已验证）

- 左侧窄导航：图标 + 文字，主内容最大宽度受控，信息密度高但不挤。
- 首页 = 问候语 + 启动卡（当前实例、最近实例、固定实例、右侧小组件），不是仪表盘 KPI。
- 实例是核心对象：每个实例有封面、名称、加载器标签、最近游玩、开始按钮、更多菜单。
- 卡片表面有轻微的品牌色 wash（径向渐变），边框是 hairline，圆角统一。
- 资源浏览 = 筛选工具栏 + 卡片网格 + 详情层（抽屉或页面），安装动作始终在看得见的位置。
- 主题/透明度/背景图片是 token 驱动的，而不是每个页面单独判断。
- 空状态、骨架屏、错误状态是标准组件，不是临时 div。

### 从 BlockHelm 借鉴（待调研 agent 补充细节，结论方向）

- 界面按控件类型拆分样式（Buttons / Inputs / Lists / Navigation / Dialogs），页面使用统一的页面框架。
- 下载页是"二级导航 + 列表页"，不是一页里叠两层工具栏。
- 皮肤库以全身皮肤卡片为核心。
- Light / Dark / Accent 是独立资源，运行时可切换。
- 设置按类别分组，长页面有稳定的分区导航。
- 启动失败给原因分析和可操作诊断，而不是只丢日志。

### 明确不学的

- 不堆无数据支撑的统计卡、评分环、假新闻、假在线人数。
- 不做多套互不兼容的主题；只做一套设计语言 + 明暗主题 + 强调色。
- 不把像素字体用于正文；像素只出现在图标/加载/装饰尺度。
- 不用整个窗口的背景图当"设计"，背景是可选氛围层，不是可读性依赖。

## 2. 设计方向

**关键词：深色电影感、森林矿洞、克制的苦力怕绿、像游戏客户端而不是后台系统。**

- 默认主题：**晨光（Light）**，暖白纸张感、分层表面、细边框；深林（Dark）作为可选主题。理由：启动器是白天常开的工具型应用，浅色更轻、更干净；深色供夜间使用。
- 次要主题：**晨光（Light）**，暖白 + 绿灰纸张感，完整 token 对等，不是"把深色调亮"。
- 强调色：默认苦力怕绿 `#54cc5f`，另提供 5 套强调色（青、蓝、紫、琥珀、玫红）。强调色只驱动主操作、选中态、焦点、进度与关键高亮，不改变中性表面。
- 身份：苦力怕像素脸（CreeperMark）只出现在启动器图标、标题栏、账户头像、加载态与空状态插画中；大面积背景使用"环境光"（多层径向渐变 + 细噪点 + 极淡的方块网格），不使用贴图。
- 封面：实例卡片优先使用后端 `instance_covers` 返回的最近游戏截图；没有截图时使用由实例 id 稳定生成的程序化封面（深色渐变 + 像素方块 + 加载器色），不允许出现空灰色块。
- 手感：所有交互有 hover / active / focus-visible / disabled 四态；页面切换、抽屉、对话框、Toast、启动过程都有 150–240ms 的动效；尊重 `prefers-reduced-motion`。

## 3. Token 契约

实现位置：`src/design/tokens.css`。**页面样式只能使用这里定义的变量**，不允许再出现硬编码的十六进制颜色（例外：程序化封面、品牌色 swatch、loader 品牌色）。

### 3.1 颜色（语义 token）

| Token | Dark（默认） | Light | 用途 |
| --- | --- | --- | --- |
| `--bg` | `#0a0f0c` | `#eef2ec` | 应用最底层 |
| `--bg-elev` | `#0e1511` | `#f5f8f2` | 标题栏 / 侧栏 / 浮层 |
| `--surface-1` | `#111a14` | `#ffffff` | 页面卡片 |
| `--surface-2` | `#16221b` | `#f4f7f1` | 卡片内嵌层 / 行悬停 |
| `--surface-3` | `#1b2a21` | `#e8efe4` | 输入框 / 菜单 / 弹出层 |
| `--surface-4` | `#22352a` | `#dde7d8` | 选中 / 拖拽 / 强强调层 |
| `--border` | `rgba(255,255,255,.075)` | `rgba(23,40,28,.10)` | 常规分隔 |
| `--border-strong` | `rgba(255,255,255,.14)` | `rgba(23,40,28,.20)` | 输入框 / 卡片描边 |
| `--text` | `#e8f1e9` | `#16211a` | 正文 / 标题 |
| `--text-2` | `#a4b5a7` | `#4b5a4f` | 次要信息 |
| `--text-3` | `#6f8273` | `#75857a` | 元信息 / 占位（不低于 4.5:1 的字号场景需用 `--text-2`） |
| `--accent` | `#54cc5f` | `#2e9438` | 主操作 / 选中 |
| `--accent-hover` | `#69dd74` | `#268231` | 主操作悬停 |
| `--accent-press` | `#43b34e` | `#1f6f29` | 主操作按压 |
| `--accent-soft` | `rgba(84,204,95,.13)` | `rgba(46,148,56,.10)` | 选中底 / 软标签 |
| `--accent-border` | `rgba(84,204,95,.34)` | `rgba(46,148,56,.28)` | 强调描边 |
| `--on-accent` | `#06110a` | `#ffffff` | 主按钮文字 |
| `--danger` | `#ff6b5e` | `#c93c31` | 危险 / 错误 |
| `--warning` | `#f2b64c` | `#9a6a12` | 警告 |
| `--info` | `#69b0ff` | `#2a6fb8` | 信息 / 链接 |
| `--success` | `#54cc5f` | `#2e9438` | 成功 |
| `--loader-vanilla` | `#9fb8a3` | `#4c6b52` | 原版 |
| `--loader-fabric` | `#d8c9a3` | `#8a7440` | Fabric |
| `--loader-forge` | `#9aa3e6` | `#4f5b9c` | Forge |
| `--loader-neoforge` | `#f0a273` | `#a85a25` | NeoForge |
| `--loader-quilt` | `#c9a0ef` | `#7a4fa0` | Quilt |

强调色通过 `<html data-accent="green|blue|purple|amber|pink|cyan">` 覆盖上面 6 个 accent 变量；除 accent 外不得改 surface。

### 3.2 形状 / 层级 / 字体

```css
--radius-xs: 6px; --radius-sm: 8px; --radius-md: 12px; --radius-lg: 16px; --radius-xl: 22px; --radius-full: 999px;
--shadow-1: 0 1px 2px rgb(0 0 0 / .28);
--shadow-2: 0 6px 20px rgb(0 0 0 / .32);
--shadow-3: 0 20px 56px rgb(0 0 0 / .46);
--font-ui: "Segoe UI Variable Text", "Segoe UI", "Microsoft YaHei UI", "Microsoft YaHei", "PingFang SC", "Noto Sans SC", sans-serif;
--font-display: "Segoe UI Variable Display", "Segoe UI", "Microsoft YaHei UI", sans-serif;
--font-mono: "Cascadia Code", "Cascadia Mono", "Consolas", monospace;
--text-xs: 11px; --text-sm: 12px; --text-md: 13px; --text-lg: 14px; --text-xl: 16px; --text-2xl: 20px; --text-3xl: 26px; --text-4xl: 32px;
--space-1: 4px; --space-2: 8px; --space-3: 12px; --space-4: 16px; --space-5: 20px; --space-6: 24px; --space-8: 32px; --space-10: 40px; --space-12: 48px;
--ease-out: cubic-bezier(.16, 1, .3, 1); --dur-fast: 120ms; --dur: 180ms; --dur-slow: 260ms;
```

排版规则：

- 正文 13px / 1.55；控件 13px / 1.2；页面标题 26px / 600 / -0.02em；区块标题 16px / 600；Hero 32–40px / 650。
- 元信息最小 11px；不允许 9–10px 的正文标签（旧版最大问题）。
- 数字统一 `font-variant-numeric: tabular-nums`；版本号、路径、日志用 `--font-mono`。
- **不出现英文全大写眉题**（旧版 INSTALLED VERSIONS / RESOURCE CENTER 这类设计全部删除）。
- 中文界面；专有名词保留英文（Fabric / Forge / Modrinth / Microsoft / Java）。

### 3.3 背景氛围

- 无自定义背景时：`--app-ambient` 使用两层 radial-gradient（左上 accent 6%、右下 teal 5%）+ 2% 噪点（内联 SVG data URI，不引外链）。轻量、不干扰内容。
- 自定义背景：`html.has-wallpaper` 时渲染 `.app-backdrop`（fixed, object-fit cover），表面 token 转为半透明玻璃（surface 1/2/3 使用 color-mix + backdrop-filter: blur(14px)），文字对比度用 `--wallpaper-dim`（默认 0.35）保证。背景设置保留在设置页。
- 不做整屏粒子/扫描线/荧光。

## 4. 布局与外壳

```
┌─────────────────────────────────────────────────────────────────────┐
│ Titlebar 44px: [mark] 苦力怕启动器 v0.1.7                  [— □ ×] │
├──────────┬──────────────────────────────────────────────────────────┤
│ NavRail  │  Page content（max-width 1240，padding 28/32，可滚动）      │
│ 232/76px │                                                          │
│          │                                                          │
├──────────┴──────────────────────────────────────────────────────────┤
│ （无底部状态栏：运行状态由首页与右下运行浮条承担）                     │
└─────────────────────────────────────────────────────────────────────┘
```

- 窗口启动时按屏幕工作区自适应（约 52% × 63%，限制 960–1040 × 600–700），随后记住上次尺寸；配置兜底 **1000×640**，最小 **880×560**。标题栏固定，主区域滚动；没有底部状态栏。
- NavRail：展开 232px（图标 18 + 文字 13px + 数量/状态），收起 76px（图标居中，labelled by tooltip）；`Ctrl+B` 切换。底部账户卡只在非主页显示——主页已经有头像，避免重复；收起时只显示头像。
- 整个标题栏可拖拽（`data-tauri-drag-region`），按钮区域 `no-drag`。
- 页面切换只淡入 + 8px 上移；主滚动区回顶。
- 没有底部状态栏：运行时长与停止入口在首页，跨页面时由右下运行浮条承担；诊断入口在设置 → 游戏与启动，以及命令面板。
- 侧栏默认展开；窄窗口（<980px）自动收起 NavRail，也可手动折叠。

## 5. 组件原语（`src/ui`）

页面只允许使用这些原语 + 少量页面级 CSS Module 布局类。**不要写全局样式覆盖**。所有组件都支持 `className` 透传合并。

必须实现的 API（名称固定，页面按此 import）：

```tsx
// index.ts 统一导出
export { Button } from "./Button";            // variant: primary|secondary|ghost|soft|danger; size: sm|md|lg; loading, icon, iconRight, full
export { IconButton } from "./Button";        // size sm|md; variant ghost|soft|solid; tooltip, aria-label 必填
export { Badge, Chip } from "./Badge";        // tone: neutral|accent|success|warning|danger|info|loader; dot, icon
export { Card } from "./Card";                // surface: 1|2|3; interactive; padded; className
export { Input, Textarea, SearchInput } from "./Input"; // value/onChange/placeholder/icon/clearable/invalid
export { Select } from "./Select";            // options: {value,label,icon?,hint?}[]; value; onChange; size; disabled; placeholder; 键盘可操作
export { Switch } from "./Switch";            // checked/onChange/label/disabled
export { Slider } from "./Slider";            // min/max/step/value/onChange/format; marks?
export { Tabs, Segmented } from "./Tabs";     // Tabs: underline 导航；Segmented: 分段控件
export { Dialog, Drawer } from "./Overlay";   // 焦点陷阱、Esc 关闭、backdrop 点击关闭、portal；Dialog size sm|md|lg|xl；Drawer side right 宽 380–520
export { Menu, MenuItem, MenuSeparator } from "./Menu"; // 触发器 + 浮层，键盘上下/Esc；danger 项
export { Tooltip } from "./Tooltip";          // 纯 CSS 延迟显示，标题/aria-label 兼容
export { ProgressBar, Spinner } from "./Progress";
export { Skeleton } from "./Skeleton";
export { EmptyState } from "./EmptyState";    // icon/art, title, description, action
export { PageHeader } from "./PageHeader";    // title, description?, actions?, back?
export { Section } from "./Section";          // title, action?, children, dense?
export { Kbd } from "./Kbd";
export { Toasts } from "./Toasts";            // 从 store 读 toasts
export { CreeperMark, CreeperLoader } from "../components/CreeperMark"; // 像素苦力怕 + 加载动画
export { SkinHead, SkinBody } from "../components/SkinCanvas"; // 2D 皮肤头像/全身
export { InstanceIcon } from "./InstanceIcon"; // 程序化封面缩略图（loading 状态可用）
export { ConfirmDialog } from "./ConfirmDialog"; // 挂在 shell，从 store.askConfirm 驱动
```

### 程序化封面 `InstanceIcon`

```tsx
<InstanceIcon versionId name loader size={48} coverUrl? rounded />
```

- 有 `coverUrl`（instance_covers 的 dataUrl）时显示图片。
- 否则由 id 哈希生成：深色 HSL 渐变底 + 2–3 个像素方块 + 中央加载器首字母/版本短号；加载器决定色相。
- 尺寸 32/40/48/64/96 都可清晰渲染（纯 CSS/SVG）。

## 6. 页面规格

### 6.1 主页（Home）

目标：打开即启动。首屏只有三件事：

1. 屏幕中央的玩家头像（有皮肤时显示皮肤头，无账户时显示苦力怕占位；点击打开账户弹窗）；
2. 唯一主按钮：`进入游戏` / `回到游戏` / `创建账户` / `安装游戏版本`（根据账户、实例、运行状态切换；启动中显示"正在启动…"）；
3. 按钮下方一行实例名（点击打开实例选择弹窗）；运行中这一行变为"运行中 00:12 · 停止游戏"。

首屏元素只有头像、玩家名字、主按钮和一行实例切换，没有问候语、页面标题/描述、Hero 封面卡、最近实例列表、固定实例、右侧栏、游玩统计、最近存档卡、空状态大卡片，也没有底部状态栏。其余能力（实例库、资源、诊断、备份）通过侧栏、设置与命令面板进入。

### 6.2 实例页（Instances）`route = instances`

- PageHeader：「实例」+ 数量/描述 + [新建实例]（跳下载页游戏标签）+ [刷新]。
- 工具栏：搜索、筛选 Segmented（全部 / 原版 / 加载器 / 快照）、排序（最近启动 / 名称 / 版本号）、视图（网格 / 列表）。
- 网格实例卡（3 列 @1240）：
  - 16:9 封面（instance_covers 或程序化）
  - 右上角菜单：设为当前 / 固定 / 打开目录 / 备份 / 修复文件 / 删除
  - 名称（15px 600）、版本 + 加载器 chips、元信息（模组 N · 存档 N · 最近游玩）
  - 底部：主按钮 [开始游戏] 或 [当前版本] 标记；设置按钮打开实例抽屉
- 列表模式：行高 64，封面 40，右侧操作收敛。
- 实例抽屉（右侧 460px，Drawer）：
  - 顶部：封面 + 名称 + 版本/加载器 + 当前状态
  - [开始游戏] [打开目录]
  - 启动设置：Java（Select boot.javas + 自动）、内存 Slider 512–32768（显示 GB）、JVM 参数（Textarea）、版本隔离 Switch（保存到 saveVersionSettings）
  - 操作：设为当前版本、修复文件（repair）、创建备份、删除实例（危险区，二次确认）
- 删除前确认文案包含版本名与"永久删除磁盘文件"。
- 没有版本时复用主页空状态。

### 6.3 下载 / 资源中心（Downloads）`route = downloads`

- PageHeader：「资源中心」+ 描述 + [刷新清单]（游戏标签）。
- 一级 Tabs：游戏 / Mod / 整合包 / 资源包 / 光影 / 数据包。
- 游戏：
  - 筛选条：加载器 Segmented（原版/Fabric/Forge/NeoForge）、搜索框、渠道 Segmented（正式版/快照/全部）、可选"已安装"筛选。
  - 版本列表：按发布日期分组（如 2026 年 / 2025 年）的紧凑卡片行：版本号（mono 15px）、类型 badge、发布日期、已安装标记、[安装] / [已安装·去启动]；行悬停高亮。
  - 安装中：行内显示 spinner + 百分比（来自 store.install.progress），并同时出现在右下 InstallDock。
  - 加载时骨架；失败时空状态 + 重试。
- Mod / 资源包 / 光影 / 数据包：
  - 工具栏：目标实例 Select（必选）、搜索、排序（相关度/下载量/最新）、[刷新]。
  - 卡片网格 2 列：64px 图标（失败显示首字母）、标题 + 作者、中文简介 2 行（translateModrinthSummaries）、下载量/更新时间、类别 chips、[安装]；点击卡片打开详情抽屉。
  - 详情抽屉：大图标/画廊图、标题/作者/下载量、完整简介、版本列表（选版本安装）、必需依赖列表、[安装到 {实例}]、外链（Modrinth）。
  - 无实例时引导去游戏标签安装；原版实例提示先装加载器。
  - 安装成功行内变"已安装"并 toast；取消按钮可用。
- 整合包：
  - 目标只列 Fabric 实例（后端限制），卡片网格 + 详情抽屉 + [安装为新实例]；安装成功后跳转实例页并 toast。
  - 失败（非 Fabric）给出清晰文案。
- 所有资源安装中通过 `contentTask` + InstallDock 显示，不重复造进度 UI。

### 6.4 模组（Mods）`route = mods`

- PageHeader：「模组」+ 当前实例上下文条（Instance Select + 加载器/数量/大小）。
- 操作：[导入 Mod]（pickModFiles）、[检查更新]（checkModUpdates）、[打开目录]、[刷新]。
- 问题横幅：缺依赖 / 版本冲突 / 重复 mod id 汇总，展开列出问题与涉及的 mod，点击定位；无问题不显示。
- 工具栏：搜索、筛选 Tabs（全部/已启用/已禁用/有问题）、排序。
- 模组网格（2–3 列）卡片：
  - 40px 图标（mod.icon dataUrl 或首字母色块）、名称 + 版本、中文/英文简介 2 行
  - 底部 meta：文件名 mono、大小、加载器、更新时间
  - 右侧 Switch 启用/禁用；更多菜单：详情 / 删除
  - 有更新：badge「可更新」+ 详情内 [更新到 x.y.z]
  - 缺依赖：行内 warning chip「缺少 xxx」
- Mod 详情 Dialog：图标、名称、作者、版本、描述、依赖列表（已满足/缺失）、冲突、文件名/大小/路径、[启用/禁用] [删除] [更新]。
- 拖拽 .jar 到页面时显示全屏 dropzone，松开导入。
- 无模组空状态 + [导入 Mod] [去下载 Mod]；游戏运行中提示"重启后生效"。

### 6.5 备份（Backups）`route = backups`

- PageHeader + 实例 Select。
- 统计条：备份数 / 占用空间 / 最近备份。
- [创建备份] 打开 Dialog：名称（默认"手动备份 11-30 18:00"）、备注、类型 Segmented（存档 / 完整快照，带说明：存档=世界与设置；完整=额外包含 mods/config/资源包）。
- 列表（行）：图标、名称 + 类型 badge、备注、时间、大小、文件数；[恢复] [打开位置] [删除]。
- 恢复 Dialog：说明会创建恢复前安全快照，确认后执行并 toast 报告 filesRestored。
- 空状态：说明备份用途 + [创建第一个备份]。
- 危险操作（删除）二次确认。

### 6.6 皮肤（Skin）`route = skin`

- PageHeader：「皮肤与披风」+ 账户 Select / [管理账户]。
- 左（约 44%）：3D 预览卡（skinview3d，独立文件，懒加载）：
  - 大画布，深色渐变背景 + 地面光晕；待机姿势；拖拽旋转；[自动旋转] Switch
  - 底部：当前皮肤名称/来源，[导入本地皮肤] [恢复在线皮肤]（有覆盖时）、[上传到 Microsoft]（msa 且已登录）
- 右：Tabs「皮肤库 / 披风 / 我的账户」
  - 皮肤库：4 列全身皮肤卡片（SkinBody，64×128 canvas），选中环 + 名称 + [应用] / 删除；[导入到皮肤库]；本地库 24 张上限说明。
  - 披风：MSA 披风列表（预览图 + 名称 + 当前 badge + [使用]）；离线账户显示空状态。
  - 我的账户：账户信息卡（名字、UUID、类型、登录时间）+ 切换/删除。
- 导入校验：PNG、64×64/64×32/128×128；失败 toast 明确原因；离线皮肤写入本地并提示重启生效。
- 无账户：空状态 + [创建或登录账户]。

### 6.7 设置（Settings）`route = settings`

- 左侧分区导航（sticky，220px），右侧内容（max 760）：
  1. 账户：当前账户卡 + [管理账户]
  2. 外观：主题（深色/浅色/跟随系统 Segmented + 预览）、强调色（6 swatch）、背景图片（选择/清除 + 变暗 Slider）、减少动效 Switch（跟随系统 + 强制）
  3. Java：当前 Java Select、[重新扫描]、[手动选择]、已检测 Java 列表（版本/供应商/架构/来源 + 选择）
  4. 游戏与启动：游戏目录（路径 + 更改）、版本隔离、窗口宽度/高度、全屏、启动后最小化、启动后关闭启动器、启动前自动备份、崩溃时显示日志、全局内存 Slider、全局 JVM 参数
  5. 下载与网络：下载源（官方 / BMCLAPI）、社区来源（Modrinth / MCIM）、并发 Slider 1–64
  6. 数据与存储：打开启动器目录 / 游戏目录 / 日志目录；显示便携数据说明；皮肤库重置（仅本地）
  7. 关于：CreeperMark + 版本 0.1.7 + 许可证 MIT + 第三方说明与免责声明；不列系统信息，不放大号项目主页按钮，仓库地址只作为底部一行弱化文本。
- 保存：编辑草稿；有改动时底部出现 sticky 保存条（[放弃] [保存更改]）；Ctrl+S 保存；保存成功后 toast 并刷新 boot。
- 字段校验：内存 1024–32768、窗口 ≥320×240、并发 1–64、Java 路径必须存在；错误内联展示。

### 6.8 账户弹窗（AccountDialog，全局）

- 560px Dialog：Tabs「正版登录 / 离线账户」。
- 正版：说明 + [使用 Microsoft 登录]（msaEmbeddedLogin；显示"已打开登录窗口…"状态，支持取消/失败重试）；成功后展示角色名 + 皮肤头像，保存并切换。
- 离线：用户名 Input（3–16 字符，正则 `^[A-Za-z0-9_]{3,16}$`）+ [创建并切换]。
- 底部账户列表（多账户时）：每行头像/名字/类型/最近使用 + [切换] [删除]（危险确认）。
- MSA 失败：错误详情 + 建议（网络/代理/重试），不吞错。

### 6.9 启动浮层 / 运行态（全局）

- 启动中：居中 Dialog 640px，背景模糊；顶部实例名 + 版本；五段状态（准备启动 → 构建启动链 → 启动 Java → 等待窗口 → 就绪），依据真实事件推进：launch() 调用后前两步为"进行中"，game-start 后第三步，game-ready 后完成；进度条 indeterminate + 当前步骤文字 + 日志尾部（可展开，等宽 11.5px，最多 12 行）。[取消启动]。
- 启动成功：对勾动画 + "已启动" + 1.6s 后自动收起为右下 GamePill（实例名 + 运行时长 + [回到游戏] [更多]）。
- 启动失败：红色状态头 + CrashReport 标题/摘要 + 建议列表 + [查看完整日志] [运行检查] [重试]。
- 运行中 GamePill：绿色状态点 + 时长 + 停止（二次确认）/重启/打开日志。
- 崩溃报告：Dialog 展示 title/summary/suggestions/logPath + [打开日志目录]。

### 6.10 安装浮层（InstallDock，全局）

- 右下角固定卡片（距窗口底部 14px）：spinner/加载器、任务标题、phase label、百分比 + 进度条、[取消]；完成后 2s 自动收起为成功 toast；可折叠为小胶囊。
- 内容资源安装使用 `contentTask`（取消调用 cancelModrinthInstall）。

## 7. 数据与状态

- 保留 `src/lib/bridge.ts` / `types.ts` / `mock.ts` / `bootCache.ts` 的命令契约，不改 Rust 命令。
- 重写 `src/store.ts`（zustand）：route、boot、loading、toasts、confirm、accountDialog、game、install、contentTask、theme、commandPalette。
- 新增 `src/lib/history.ts`：localStorage 记录每个实例的 `lastPlayedAt / playSeconds / launches / weekBuckets`，事件来源：launch 成功、game-start、game-exit（report.playTimeSecs）；提供 `useHistory()`（useSyncExternalStore）。新增 `pinnedInstances`（最多 3）。
- 新增 `src/lib/theme.ts`：主题模式（dark/light/system）、强调色、背景图、dim、减少动效；写入 localStorage 与 `<html data-theme data-accent>`；首次默认 dark。
- 路由：hash，PageId = home | instances | downloads | mods | backups | skin | settings。旧 hash（launch/versions）重定向。
- 所有 UI 只通过 store/bridge 访问数据；不在组件里直接 subscribe Tauri 事件（store 统一处理）。

## 8. 文件结构与写入范围

```
src/
  main.tsx, App.tsx                    lead
  design/{tokens,base,motion}.css      lead
  ui/**                                 lead
  app/{router,shortcuts}.ts            lead
  lib/{bridge,types,mock,format,bootCache,skins,skinLibrary,useAccountSkin}.ts  保留（lead / 按需）
  lib/{theme,history}.ts               lead
  store.ts                             lead
  components/{CreeperMark,SkinCanvas}.tsx  lead
  features/shell/**                    lead
  features/home/**                     lead
  features/launch/**                   lead
  features/instances/**                agent-instances
  features/downloads/**                agent-downloads
  features/mods/**, features/backups/**  agent-mods
  features/settings/**, features/accounts/**  agent-settings
  features/skin/**                     agent-skin
```

删除：旧 `src/components/*`、`src/pages/*`、`src/styles/*`、`src/ui/primitives.tsx`、`src/lib/appearance.ts` 在迁移完成后删除。谁的文件谁负责删除；**不要删除不属于自己范围的旧文件**（由 lead 统一清理）。

## 9. 质量红线

1. `pnpm exec tsc --noEmit` 必须通过（0 error，0 unused）。
2. 每个页面在 1280×800 与 1024×640 两档截图无溢出、无横向滚动、无被截断的按钮/文字。
3. 任何异步区域必须有 loading / empty / error 三态；任何列表为空必须有引导。
4. 所有可点击元素有 hover + focus-visible；禁用态视觉明确；破坏性操作二次确认。
5. 图标按钮必须有 aria-label / tooltip；表单控件有 label。
6. 数字用 tabular-nums；路径/版本/日志用 mono；正文 ≥13px。
7. 不允许蓝色系统默认按钮、不允许浏览器默认 select/scrollbar 外观（需统一样式）。
8. 不添加未实现的功能按钮；不展示假数据。
9. 动效 120–260ms，`prefers-reduced-motion` 下降级。
10. 中英文混排间距正常（中文与英文/数字之间由排版决定，不插入空格字符）。

## 10. 验证与截图

- 开发服务器：`pnpm dev` → http://127.0.0.1:1420 （mock 数据，无需 Rust）。
- 截图：`node scripts/qa/shot.mjs`，默认输出到 `shots/`，支持 `ROUTES=home,instances SHOT_WIDTH=1024 SHOT_HEIGHT=640 OUT_DIR=shots/1024 node scripts/qa/shot.mjs`。
- 明暗主题截图：在浏览器 localStorage 设置 `creeper-theme`（见 theme.ts）或通过命令面板/设置页切换后截图；脚本支持 `THEME=light` 环境变量（由 lead 扩展）。
- 构建：`pnpm build`（tsc + vite build）。
- Rust 未改动业务逻辑；版本号提升后跑 `cargo check -p creeper-core -p creeper-core-launcher`（lead 负责）。

## 11. 版本与文档

- 版本号 0.1.7：`package.json`、`Cargo.toml` workspace、`src-tauri/tauri.conf.json`、README 徽标/版本、CHANGELOG 顶部新增 0.1.7 条目。
- `docs/DESIGN.md` 重写为新设计系统（token、组件、页面、动效、可访问性）。
- 新增 `docs/REBUILD_0.1.7.md`（本文件）保留为重构记录。
- README 截图更新为 0.1.7 新截图（由 lead 生成）。
- 旧 0.2.0 截图保留在 docs/screenshots 不删除，新截图命名 `0.1.7-*.png`。

## 12. 协作约定

- 一个 agent 只写自己范围的文件；跨范围需要改动时在任务里说明，由 lead 协调。
- 共享原语在 `src/ui`：页面 agent **不允许修改** `src/ui/**`、`src/design/**`、`src/store.ts`、`src/App.tsx`、`src/features/shell/**`；需要新原语时向 lead 提出。
- 页面 agent 只写 `src/features/<自己的目录>/**`。
- 每完成一个页面：跑 `pnpm exec tsc --noEmit`，按 `node scripts/qa/shot.mjs` 截图自查，确认无溢出后把任务标记完成，并在完成说明里列出：文件、截图路径、遗留问题。
- 不要提交 git；不要动 `Cargo.lock`；不要安装新依赖（图标用 lucide-react，主题用纯 CSS）。