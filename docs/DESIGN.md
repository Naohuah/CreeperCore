# 设计系统 · Creeper Core 0.1.7

> 这一版推翻了 0.2.0 的"浅色后台表单"界面。原因不是配色，而是可用性：字号 10–11px、单层白卡片、没有实例对象、默认 785×550 的窗口和页面设计宽度错位，且样式总量 1.2 万行、覆盖层叠。
> 0.1.7 的目标是**以实例为中心的现代桌面启动器**：打开 3 秒内知道点哪里开始游戏；所有操作有反馈；界面有苦力怕身份但不过度装饰。

## 设计原则

1. **启动是唯一首屏任务。** 主页只保留头像、进入游戏和一行实例切换；没有问候、卡片区、右侧栏或统计。
2. **实例是核心对象。** 每个版本都是一张有封面、名称、加载器、最近游玩和启动按钮的卡片；页面围绕实例组织，而不是围绕表格。
3. **表面层级靠亮度，不靠阴影。** 深色主题默认；卡片是 1px hairline + 轻阴影；悬停才抬起。
4. **信息密度高但可读。** 正文 13px，控件 13px，元信息 ≥11px；中文界面，不用 9px 英文大写眉题。
5. **每个异步区域三态。** loading（骨架）/ empty（引导）/ error（原因 + 重试）是标准组件，不是临时 div。
6. **动作有且只有一个主操作。** 页面主操作唯一；其余收进图标按钮或菜单。
7. **克制的身份。** 苦力怕像素脸只出现在图标、标题栏、账户、加载态与空态插画；装饰仅限环境光与程序化封面。
8. **所有颜色/字号/间距来自 token。** 页面 CSS 不写死颜色，不新增全局覆盖层。

## 主题

- 浅色（默认，`晨光`，`<html data-theme="light">`）：`#eef2ec` 底，白色卡片，深绿 `#237a2d`；每个 token 重新赋值。
- 深色（`data-theme="dark"`）：`#0a0f0c` 近黑绿底，`#111a14` 卡片，`#16221b` 内嵌，`#1b2a21` 输入/菜单，accent `#54cc5f`；不是把浅色"调暗"。
- 跟随系统：`mode: "system"` 读取 `prefers-color-scheme`。
- 强调色 6 套：苦力怕绿 / 深海青 / 冰霜蓝 / 紫水晶 / 熔岩琥珀 / 樱花粉；只覆盖 accent 家族，不改变中性表面。
- 背景：默认"环境光"（两层 accent/teal 径向渐变 + 噪点）；可选自定义图片（`--wallpaper-image` + `--wallpaper-dim`），图片模式表面变玻璃（backdrop blur）。
- 动效：`prefers-reduced-motion` 与设置里的"减少动效"都会把动画时长压到 0.01ms。

## Token（src/design/tokens.css）

```
颜色   --bg --bg-elev --surface-1..4 --surface-inset --border --border-strong
       --text --text-2 --text-3 --text-disabled
       --accent --accent-hover --accent-press --accent-soft --accent-border --on-accent
       --danger --warning --info --success 及 *-soft
       --loader-vanilla|fabric|forge|neoforge|quilt
       --shadow-1..3 --shadow-glow --focus-ring --scrim
字号   --text-xs 11 / -sm 12 / -md 13 / -lg 14 / -xl 16 / -2xl 20 / -3xl 26 / -4xl 32
间距   --space-1..12（4/8/12/16/20/24/32/40/48）
圆角   --radius-xs 6 / -sm 8 / -md 12 / -lg 16 / -xl 22 / -full
布局   --titlebar-h 44 / --statusbar-h 28 / --nav-w 232 / --nav-w-collapsed 76
       --content-max 1240 / --page-pad-x 32 / --page-pad-y 28
动效   --ease-out --ease-in-out --dur-fast 120 / --dur 180 / --dur-slow 260
```

## 排版

- 字体：`Segoe UI Variable Text / Segoe UI / Microsoft YaHei UI`；展示标题用 `Segoe UI Variable Display`；等宽用 `Cascadia Code / Consolas`。
- 页面标题 26px / 650 / -0.02em；Hero 实例名 32px / 650；区块标题 16px / 600；正文 13px / 1.55；控件 13px；元信息 11px。
- 数字一律 `font-variant-numeric: tabular-nums`；版本号、路径、日志用 `--font-mono`。
- 中文与英文/数字混排不手动插空格；不出现英文全大写装饰眉题。

## 外壳

```
Titlebar 44px   品牌 / 版本 / 导航折叠 ………………… 窗口控件
NavRail 232px   主页 实例 资源中心 模组 备份 皮肤 ─ 设置（非主页底部显示账户卡）
Main            内容最大 1240px，padding 28/32，滚动
```

- 窗口启动时按屏幕工作区自适应（约 52% × 63%，限制在 960–1040 × 600–700），随后记住用户上次调整的尺寸；配置兜底 1000×640，最小 880×560。标题栏固定，主区滚动；没有底部状态栏。
- 无缝壳层：标题栏 / 导航栏与页面共用同一背景，没有分隔色带和圆角面板；文字与间距承担层级，卡片才有独立表面。没有底部状态栏，运行状态由首页与右下运行浮条承担。
- 页面切换纯淡入（180–260ms），不产生 transform，避免破坏 sticky 工具栏。
- 命令面板：Ctrl+K 搜索页面、实例、操作；Ctrl+1..7 切页；Ctrl+B 折叠侧栏；Ctrl+Enter 启动。
- 侧栏默认展开（232px），窄窗口（<980px）自动收起为 76px 图标栏；折叠按钮随时手动切换并记住选择。<760px 卡片单列。

## 组件（src/ui）

- **Button**：primary / secondary / ghost / soft / danger；sm 28 / md 34 / lg 42 / xl 48；loading、icon、full。
- **IconButton**：ghost / soft / solid / danger；必须带 aria-label。
- **Badge / Chip**：neutral / accent / success / warning / danger / info；chip 用于加载器、版本、数量。
- **Card**：surface 1/2/3，padded，interactive（hover 抬起）。
- **Input / SearchInput / Textarea**：focus 3px accent ring；lg 42；SearchInput 带清除。
- **Select**：自绘 listbox，键盘上下/Home/End/Enter/Esc，向上/下自适应。
- **Switch / Slider**：role=switch；slider 填充轨道 + 数值。
- **Tabs**：underline / pill 两种；**Segmented** 用于二级筛选。
- **Dialog / Drawer**：portal、焦点陷阱、Esc/遮罩关闭、进入 200ms；Drawer 三段式（头/滚动体/sticky 底栏）。
- **Menu**：触发器 + 浮层，键盘导航，danger 项。
- **Tooltip / Kbd / ProgressBar / Spinner / Skeleton / EmptyState（compact）/ PageHeader / Section / Toasts / ConfirmDialog**。
- **InstanceIcon / InstanceCover**：优先使用 `instance_covers` 的游戏截图；无截图时按实例 id + 加载器色相生成程序化封面（像素地形 + 星点 + 渐隐），任何尺寸都有内容，不出现灰块。

## 页面

### 主页
极简启动台：屏幕中央依次是玩家头像（点击切换账户）、玩家名字、大号主按钮 [进入游戏] / [回到游戏] / [创建账户] / [安装游戏版本]，按钮下方只有一行当前实例（点击弹出实例选择）；运行中显示时长与"停止游戏"。没有问候语、没有推荐卡片、没有右侧栏、没有状态栏。

### 实例
网格/列表两种视图；搜索 + 加载器筛选 + 排序；卡片封面 16:10、名称、加载器/版本、最近游玩、启动/设置/更多；右侧 460 Drawer：Java、内存、JVM 参数、版本隔离，危险区（设为当前/修复/删除）。

### 资源中心
Tabs：游戏 / Mod / 整合包 / 资源包 / 光影 / 数据包。
游戏：加载器 + 渠道 + 搜索 + 年份分组版本列表，已安装状态与安装进度行内显示。
内容：目标实例 + 搜索 + 卡片网格（图标、作者、中文简介、下载量、类别、安装）；460 Drawer 展示画廊、简介、版本列表、必需依赖与 sticky 安装条。
安装统一走右下 InstallDock + toast，支持取消。

### 模组 / 备份
模组：当前实例上下文、导入/检查更新/打开目录、问题横幅、筛选、卡片（图标/版本/简介/开关/更新 badge/依赖警告）、详情弹窗、拖拽导入。
备份：实例选择、统计条、创建（存档/完整快照）、列表（恢复/打开位置/删除），恢复前自动安全快照。

### 皮肤
3D 预览（skinview3d，懒加载、拖拽旋转、自动旋转开关）+ 皮肤库（4 列全身卡，最多 24 张）+ 披风（Microsoft 账户）+ 我的账户；本地导入校验 64×64/64×32/128×128，离线皮肤重启生效。

### 设置
左侧分区导航：账户 / 外观 / Java / 游戏与启动 / 下载与网络 / 数据与存储 / 关于。
草稿 + sticky 保存条 + Ctrl+S；字段内联校验。外观支持主题、强调色、背景图片与不透明度、减少动效。

## 动效

| 场景 | 参数 |
| --- | --- |
| 页面进入 | fade 260ms ease-out |
| 对话框 | fade + scale .97→1，180–260ms |
| 抽屉 | 右侧滑入 16→0，260ms |
| 按钮按压 | scale .98，120ms |
| 卡片 hover | translateY(-1~2px) + shadow-2，160ms |
| 运行中 Hero | 底边 3px accent 流光，2.4s |
| Toast | 上浮 10px + fade，260ms |
| 骨架 | 1.4s 透明度脉冲 / 扫光 |
| 减少动效 | 0.01ms，全部降级 |

## 可访问性

- 所有交互可 Tab 到达，`:focus-visible` 统一 accent 焦点环；对话框焦点陷阱与 Esc 关闭。
- 图标按钮 aria-label；表单控件有 label；表格行整行可点但操作按钮独立。
- 颜色对比：正文 ≥4.5:1；浅色主题状态文字用深一档颜色；不把亮绿当正文。
- 支持系统减少动效与界面缩放；最小命中区域 28px（主操作 34–48px）。

## 与 0.2.0 的差异

- 删除 `src/pages`、`src/components` 旧页面与 `src/styles/*.css`（约 1.2 万行），改为 `src/features/*` + CSS Modules + token。
- 主题从"跟强调色染全页"改为"分层表面 + 强调色只驱动主操作"；新增以晨光为默认、深林为可选的明暗双主题。
- 默认窗口 785×550 → 按屏幕自适应（约 1000×640，最小 880×560），并记住上次尺寸。
- 首页从单中心启动按钮改为实例中心；新增游玩统计、最近存档、运行状态、固定实例。
- 新增命令面板、运行中浮条、安装浮层、实例抽屉、诊断对话框。
- 资源中心统一为"一级 pill Tab + 二级 Segmented + 卡片 + 抽屉"。
- 版本号重定为 0.1.7（作为这一版的新基线）。