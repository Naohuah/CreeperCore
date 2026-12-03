# Axolotl / Modrinth 设计调研（Creeper Core 0.1.7 参考）

> 对象：本地 Axolotl Launcher 克隆（Modrinth App 的 Axolotl 分支），commit 479629c。
> 路径：C:\Users\54428\AppData\Local\Temp\refinfo\ax\Axolotl-Launcher-Axolotl-479629c
> 方法：只读代码（Vue 3 + Tailwind + SCSS + Tauri），未运行、未截图。下文 Axolotl 路径均相对该克隆根；Creeper 路径相对本仓库。
> 用途：给 docs/REBUILD_0.1.7.md 已定的 token、外壳、首页、实例、资源浏览、详情层补"真实数值 + 组件出处 + 我们怎么用"；不改变总纲契约。

## 0. 结论先行

Axolotl 做对的 5 件事：

1. 表面层级靠亮度差，不靠阴影：dark 主题相邻 surface 至少约 1.12:1 对比，卡片只有 1px hairline + 极轻投影，hover 才抬起（packages/assets/styles/variables.scss 的 surface-1..5 与注释）。
2. 一页只有一个主操作：首页=启动、实例页=开始游戏、资源详情=安装，其余动作收敛成 32–40px 图标按钮（components/home/HomeLaunchCard.vue、pages/instance/Index.vue）。
3. 骨架/空态/错误态是标准组件且与真实内容同构，不用整页 spinner（packages/ui/src/components/base/EmptyState.vue、components/project/ProjectCardSkeleton.vue、components/home/HomeWidgetFrame.vue）。
4. 外壳尺寸全部 token 化：标题栏 48px、左侧图标栏 64px、右侧上下文栏 300px、内容区左上 20px 圆角、窗口 8px 圆角（apps/app-frontend/src/App.vue 3758–3884）。
5. 安装/启动/运行全链路常驻反馈：右下 Toast 带 4px 底部进度、导航 pointerdown 即乐观选中、启动卡运行时有边缘流光（notifications/NotificationToast.vue、components/ui/NavRail.vue、HomeLaunchCard.vue）。

可直接搬到 0.1.7 的 6 个模式：Hero 启动卡（状态点 + 运行流光 + accent wash）；实例卡 20px 圆角 + hover 浮出播放；资源浏览 sticky 三行工具栏 + 350px 网格；详情层"头 / 可滚动体 / 常驻安装条"；EmptyState 两档尺寸 + widget 轻空态；尺寸表 + 焦点环 + tabular-nums + reduced-motion 规范。

明确不适用：16px 正文（我们 1240×800 中文）、Vue/Tailwind 实现、首页多布局与可拖拽仪表盘、Modrinth 商业化模块、AI 崩溃分析、自定义主题/字体、OLED、分组/拖拽/多选批量等重功能。

### 调研覆盖（只读，已核对）

- apps/app-frontend/src/App.vue、components/ui/{AppTitlebar,NavRail,NavButton,WindowControls,Instance,InstanceIcon}.vue
- components/home/{HomeMinimal,HomeLaunchCard,HomeItemRow,HomeWidgetFrame,HomeGreeting,HomePinnedInstances,HomePlayInsights}.vue、home-widget.css、home-minimal.ts
- components/GridDisplay.vue、components/ui/library/InstanceGroup.vue、pages/library/{Index,Overview}.vue、pages/instance/Index.vue
- packages/ui/src/layouts/shared/browse-tab/{layout,toolbar,header,sidebar}.vue
- packages/ui/src/components/{base/EmptyState,base/NavTabs,base/buttons/ButtonFrame,base/ContentPageHeader,project/card/ProjectCard,project/ProjectCardList,project/ProjectCardSkeleton,modal/NewModal,modal/ConfirmActionModal,notifications/NotificationToast}.vue
- pages/{Browse,Downloads,Settings,Skins}.vue、pages/project/Index.vue、pages/instance/Index.vue
- packages/assets/styles/{variables,defaults,accessibility}.scss、omorphia.scss；apps/app-frontend/src/assets/stylesheets/global.scss
- packages/tooling-config/tailwind/tailwind-preset.ts；apps/app-frontend/src/store/theme.ts

## 1. 主题与 token

### 1.1 表面阶梯与文本

| token | dark | light | 用途 |
| --- | --- | --- | --- |
| surface-1 | #101215 | #ebebeb | 页面底 |
| surface-2 | #1a1e24 | #f5f5f5 | 卡片内嵌 / 行 hover |
| surface-3 | #262b34 | #f8f8f8 | 卡片、面板、输入 |
| surface-4 | #333a46 | #ffffff | 抬起层、菜单、选中 |
| surface-5 | #424854 | #dddddd | 描边、分隔 |
| text-primary / default / tertiary | #fff / #b0bac5 / #96a2b0 | #1a202c / #2c2e31 / #484d54 | 标题 / 正文 / 元信息 |

出处：packages/assets/styles/variables.scss（.light-properties、.dark-mode、.oled-mode）。

- 我们的阶梯（#111a14→#22352a）比 Axolotl 更绿更暗、层级差约 6–8 个亮度点，方向正确，保留。
- 新增一条硬规则：静态卡片只有 border + shadow-1，hover 才 shadow-2；不允许 hover 同时 translateY + 阴影 + brightness 三件套（Axolotl 实例卡只改 border-color/brightness，首页 tile 才 translateY(-2px)：components/ui/Instance.vue 456、components/home/HomeItemRow.vue 372–374）。
- 浅色主题的状态文字必须用深一档通道色，不能拿 accent 原色当 12px 文字（home-widget.css 65–76 专门给 green/orange/red 配浅色深值）。我们 tokens.css 浅色值已加深（#2e9438 等），保持；Badge/Chip 的 12px 文字在浅色下用 --success/--warning/--danger。
- 壁纸模式：Axolotl 用"不透明快照 + color-mix 比例阶梯"，区分页面层/组件层两套比例（global.scss 67–500），很重。我们 tokens.css 的固定 rgba 够用，但有个坑：surface-2 58% 比 surface-1 66% 更透，壁纸下"行 hover"会透出壁纸。修法二选一：行 hover 改成文字色叠加 tint（Axolotl 的 --home-widget-tint 5% / strong 9%，home-widget.css 43–44，推荐），或壁纸下把 surface-2 提到 ≥70%。

### 1.2 语义色、loader 色、强调色

- Axolotl 语义色 6 组（red/orange/green/blue/purple/pink/gray）各 50–950，外加两档派生 tint：highlight 25%（浅色 22%）、bg 20%（浅色 10%），由 color-mix + 不透明度比例生成。我们只需两档：现有 *-soft（13%）做选中底/软标签；要"更实的选中底"再加一档 20–25%，用 color-mix 现算，不必新增 token。
- loader 品牌色（dark）：fabric #dbb69b、quilt #c796f9、forge #959eef、neoforge #f99e6b、liteloader #7ab0ee（variables.scss --color-platform-*）。我们已有 5 个 loader token 且色相接近，保留我们的，不改 Modrinth 色。
- 强调色：Axolotl 5 套预设 + 系统色 + 自定义 hex，默认粉色（apps/app-frontend/src/store/theme.ts 42–51）。我们固定 6 套、默认苦力怕绿、不做自定义 hex，按总纲执行，不加第 7 套。

### 1.3 形状、字号、间距、阴影、焦点

- 圆角：4 / 8 / 12 / 16 / 20 / 999px（variables.scss html 块）。我们的 6/8/12/16/22/999 对齐；实例卡用 radius-lg(16) 而不是 Axolotl 的 20，因为我们窗口更小、卡片更密。
- 间距：4 / 8 / 12 / 16 / 24（--gap-xs..xl），与我们 --space-1..6 一致。
- 字号：Axolotl body 16px，档位 10/12/14/16/18/20/24/32/48，正文权重 500、标题 800（packages/assets/styles/defaults.scss）。不抄 16px body；抄"关键标题更大"：Hero 实例名 28px/650、页标题 24–26、卡片名 15–16、区块标题 15–16，正文保持 13px。Axolotl 的 10px 只用于徽章/图表标签，我们下限 11px 执行更严。
- 阴影：shadow-raised（多层柔和）/ shadow-floating / shadow-card（0 2px 4px，dark 25% / light 10%）。我们的 shadow-1/2/3 一一对应：卡片默认 shadow-1，浮层 shadow-2/3。
- 焦点：全局 outline 4px solid var(--color-focus-ring)（styles/accessibility.scss），按钮/卡片另用 3–4px brand-shadow 环。我们统一 --focus-ring 3px 可以；硬要求：所有 role=button 的卡/行补 focus-visible 并支持 Enter/Space（Instance.vue 322–330 是范本）。
- 输入：min-height 36、radius 12、focus 4px ring（global.scss 681–714）；浏览搜索框 48px（browse-tab/toolbar.vue 56）。我们 Input 默认 34 / lg 42：表单用默认，工具栏搜索用 lg，不做 48。

### 1.4 数值速查（可直接写进 tokens / 组件说明）

| 项 | 数值 | 出处 |
| --- | --- | --- |
| 标题栏高 | 48px | App.vue 3760 |
| 左图标栏宽 | 64px | App.vue 3761 |
| 右上下文栏 | 300px | App.vue 3762 |
| 内容区左上圆角 | 20px（--radius-xl） | App.vue 3879 |
| 导航按钮 | 48×48，图标 24px，gap 8px | NavButton.vue 10 |
| 卡片圆角 | 实例卡 20px / 弹窗 16px / 输入 12px | Instance.vue 456 / NewModal.vue 30 / global.scss 681 |
| 按钮高度 | 24/28/32/36/40/48px | ButtonFrame.vue 31–47 |
| 页面标题 | 24px/600 | ContentPageHeader.vue 9 |
| 弹窗默认宽 | 60rem，确认框 30rem | NewModal.vue 367 |
| 资源网格 | minmax(350px,1fr)，gap 12 | ProjectCardList.vue 16 |
| 实例网格 | minmax(16rem,1fr)，gap 12 | InstanceGroup.vue 363 |
| 浏览搜索框 | 48px 高 | toolbar.vue 56 |
| Toast 边距 | right/bottom 24px | NotificationPanel.vue 359–370 |
| 骨架脉冲 | 1.4s | home-widget.css 172–187 |

## 2. 布局与导航

- 外壳尺寸：标题栏 --top-bar-height 3rem=48px（App.vue 3760）、左栏 --left-bar-width 4rem=64px（3761）、右栏 300px（3762）、内容区绝对定位 + 左上 20px 圆角（3869–3884）、自定义背景且非最大化时窗口 8px 圆角（3830–3837）。
- 借"内容区左上圆角 + 顶栏侧栏同色"这个签名：Creeper 的 Titlebar/NavRail/StatusBar 已用 --bg-elev，建议给 .main 加 border-top-left-radius: var(--radius-lg)，去掉 NavRail 的 border-right，让外壳连成一体（总纲要的"启动器整体感"）。
- 导航：Axolotl 始终 64px 图标栏，按钮 48×48 圆、图标 24px、栏内 gap 8px、内边距 8px（NavButton.vue 10、App.vue 3181）；active = accent 实心圆 + 选中文字色，subpage = surface-4（NavButton.vue 144–157）；所有 tooltip 向右弹出。
- 我们展开 232 的 38px 行保留（中文标签需要），调整：行高 40、图标 20、计数徽章 11px/18px 高；折叠 76 时用 44–48px 圆形命中块 + 居中图标 + Tooltip（替换原生 title）；补"子页面"二级高亮（下载页切 Mod 子标签、打开资源详情时导航保持 active，靠 PageHeader.back 返回）。
- 导航 IA：Axolotl 为 首页 / 截图 / 世界 / 发现（资源）/ 皮肤 / 多人 / 库（实例）/ 实验室 / 新建 / 设置；"资源发现"与"实例库"是两个顶层，正好印证我们把 downloads 与 instances 分开、mods 放全局但必须有实例上下文的选择。
- 标题栏：logo + 前进/后退 24px 圆按钮 + 面包屑 + 动作区 + 窗口控件（AppTitlebar.vue 20–60，标题栏整体 data-tauri-drag-region，交互区 exclude）；窗口控件 24px 圆钮、close 危险色、点击热区外扩 9px（WindowControls.vue 127–135）。
- 我们 44px 高、42px 宽控件保留；补两点：版本徽章 10px→11px；29px 搜索框偏小，建议 30–32px 并做成"打开命令面板"按钮（Ctrl+K 用 Kbd 展示）。
- 右栏：300px，分区用 p-4 + border-b，不是卡片套卡片（pages/project/Index.vue 1625–1626）。我们首页右栏 340px 保留，但三张卡都用统一 widget 头（28px 高、15px 标题、右侧动作）会更整；设置页左分区 220px 同构。
- 滚动与 sticky：页面滚动容器在 .main；Axolotl 页面切换只用 opacity（global.scss 750–785），就是为了不让 transform 破坏 sticky 工具栏。我们 Shell 的 .stage 用 sl-rise-in（带 translateY），下载/模组页一旦有 sticky 工具栏会错位——建议 lead 对含 sticky 的页面改 opacity-only，或把动画移到不含 sticky 的包裹层。

### 2.1 与当前 Shell 的差异（逐项）

| 项 | Axolotl | 当前 Creeper | 建议 |
| --- | --- | --- | --- |
| 标题栏 | 48px | 44px | 不动 |
| 主导航 | 64px 图标栏常驻 | 232 展开 / 76 折叠 | 保留；折叠态改 44–48px 圆钮 |
| 内容区 | 绝对定位 + 左上 20px 圆角 | 直角 | 加左上圆角 + 去 rail 右边框 |
| 版本徽章 | 12px | 10px | 11px |
| 标题栏搜索 | 48px 输入 | 29px 假输入 | 30–32px 按钮，打开命令面板 |
| 右栏 | 300px 分区列表 | 首页 340 卡列 | 首页保留 340，其余页不设右栏 |

## 3. 首页

- 主区宽度：minimal Home 单列 54rem=864px、紧凑 46rem、旧条 48rem，垂直光学居中（上偏 14vh）（HomeMinimal.vue 46–79）。我们两栏（内容 + 340 右栏）在 1240 下主列约 830px，与 Axolotl 的 864 同量级；不要为"满屏"把左栏拉到 1000+。
- 问候：日期 12px 粗体弱色 + 标题；minimal 标题 2rem/32px leading-tight；按 6 个时段（late-night/dawn/morning/afternoon/evening/night）各 16 句文案池、每天稳定随机（HomeGreeting.vue 151–201）。我们只做 4 档中文问候 + 名字，26px/650，日期 11px；不做文案池（翻译和品味难维护），不做昵称编辑。
- 启动卡（HomeLaunchCard.vue，最值得抄的组件）：
  - 结构：hero 三行 grid（问候 / 图标+文案 / footer）；stage 变体 padding 32×36×28、行距 24、列距 28，卡内图标 80/104px（实心封面换成我们的 16:9，但"大图标 + 信息 + 底部操作"的节奏可用）。
  - 唯一主按钮：xl 规格 48px 高、圆角 16、图标 24、min-width 192px（ButtonFrame.vue 37；HomeLaunchCard.vue 888–890）。建议 lead 给 Button 增加 size=xl；只有 lg(42) 撑不起 Hero。
  - 状态：8px 状态点 + 12px 粗体状态词，四态 running / error / installing / not-installed（HomeLaunchCard.vue 224–230、780–812），running 点 1.6s 脉冲。
  - 卡面：accent wash = radial-gradient(120% 140% at 0% 0%, accent 14%+6% 随透明度, transparent 62%)；右侧实例图标取色光晕 = radial 55% 90% at 100% 35%，alpha 12%+8%；顶部 1px 9% 白高光 + 4%→0 竖向 sheen（home-widget.css 127–131；HomeLaunchCard.vue 660–687、1324–1336）。
  - 我们有封面图：文字压在图上必须加 scrim（我们 InstanceIcon 的 6%→20%→78% 竖向遮罩就是现成值），1px 顶部高光留给无封面兜底态。
  - 运行态：底边 3px 绿色流光 2.4s；Stop 按钮变红（HomeLaunchCard.vue 1340–1354、376–387）。直接抄到 Hero 运行态。
  - 最近实例：3 列卡、gap 12、icon 40 + 名称 14/700 + meta 12，窄容器 34rem 变 1 列（HomeLaunchCard.vue 985–1018）。我们"最近启动"用 4 行列表（行高 48–52、icon 40、右侧 32px accent-soft 播放钮），固定实例用 3 张 16:9 小卡（hover 出播放钮）。
- 右栏与统计：Axolotl 右栏是 300px 分区列表（账户 p-4、每段 border-b）；HomePlayInsights 是本周大数字 + 同比 ±% + 7 日柱（柱高按当周峰值归一，最小 2px）+ 上周 ghost 柱 + 均值线 + tooltip + 空周文案（HomePlayInsights.vue 214–232、319–410）。我们统计卡直接采用：本周时长 26px tabular 为主数字、±% 11px、7 柱 gap 6、空数据先显示 ghost 周或空文案；不做假数据。
- 骨架：widget 级骨架 = 36px 方块 + 两行 12/10，逐行 3 条，不整页 spinner（HomeWidgetFrame.vue 83–90）。首页每个 Section 各自骨架。
- 空态：widget 内空态 = 36px 环形 hairline 图标 + 13px 标题 + 12px 说明 + ghost 动作，最大宽 18rem；一行卡时单行排布（HomeWidgetFrame.vue 169–245）。"固定实例/最近启动"无数据用这个轻量版；整页无实例才用 EmptyState 大插画（契约 6.1）。

### 3.1 首页信息层级映射

| Axolotl | 我们的对应 | 差异处理 |
| --- | --- | --- |
| HomeGreeting（日期 + 问候） | 问候区 + 切换账户 / 管理实例 | 保留动作，标题 26px |
| HomeLaunchCard hero（唯一主按钮 + 最近 3 卡） | Hero 启动卡（16:9 封面 + CTA） | 封面加 scrim，状态点同款 |
| HomePinnedInstances（widget） | 固定实例 3 卡 | 轻空态 + 3 卡 |
| HomeRecentWorlds | 最近存档卡（3 行） | 用 3 行列表 |
| 右栏（账户 / 统计 / 新闻 / 每日挑战） | 右栏 340（账户 / 运行 / 统计 / 存档） | 去新闻、每日挑战 |

## 4. 实例卡

- 库卡片（网格实例卡的参照）：圆角 20px、内边距 12、底 surface-3、1px surface-4 描边、正方形封面；hover 描边升 surface-5 + brightness 1.1，active scale 0.98；名称 16px/600 leading-5、加载器+版本 14px/500 次要色；封面右下 48px 圆按钮默认 opacity 0/scale .75，hover 或 focus-within 才出现，运行时常显红色 Stop（components/ui/Instance.vue 454–556）。
- 我们是 16:9 封面 + 底部主按钮常显；建议：右上"更多"用 28px 圆钮 + 半透明底（别抢封面），播放改成 hover 浮出、运行/可安装时露出；底部只放"当前版本/已安装"状态或次操作，避免两个主操作打架（推荐 hover 浮钮 + 底部状态）。
- 网格：标准 minmax(16rem,1fr) gap 12；卡片模式 minmax(13rem,1fr) gap 16（components/ui/library/InstanceGroup.vue 359–367）。我们 1240 内容宽 1176：minmax(320px,1fr)+gap 16 正好 3 列（1176 = 3×381+2×16），1024 收起导航后 2 列；用 auto-fill，不写死 3 列。
- 列表行：min-h 56、icon 40、版本列 176、最近游玩列 176、末尾 32px 按钮（Instance.vue 322–363）。我们行高 64、封面 40、两列各 160、末尾 32，右侧菜单用 ghost icon。
- 封面兜底：Axolotl 用 Avatar 的 tint-by=instanceId 生成稳定色（InstanceIcon.vue 15–25）。我们的程序化 InstanceIcon 已有渐变/方块/短号，保持；补一条：封面加载失败回落程序化封面并停止重试。
- 状态覆盖：封面中央 30% 直径 spinner + 半透明遮罩（Instance.vue 474–486、661–667）。安装/修复中在封面上盖 overlay + spinner，比整卡 skeleton 轻。
- 实例详情页头（460 抽屉的参照）：64px 图标 + 24px/600 标题 + 一行元信息（版本、加载器、游玩时长，1.5px 圆点分隔）+ 右侧 xl 主操作 + 设置圆钮 + 更多；下面 NavTabs；内容 p-6（pages/instance/Index.vue 22–300；ContentPageHeader.vue）。抽屉顶部照此顺序：封面条 120px + 48–64 图标叠压、名称 20px、chips、主操作行；滚动区放设置与危险区，内容短可不做 sticky 底栏。

## 5. 资源浏览

- 结构（packages/ui/src/layouts/shared/browse-tab/）：sticky 工具栏（tabs 行 / 搜索行 / 控件行 / 筛选区）+ 结果区 + 分页；app 版工具栏 -mx-6 -mt-6、底部 hairline、背景 surface-1 20% + backdrop-blur-xl，吸附时加 0 8px 16px -12px rgba(0,0,0,.35) 投影（toolbar.vue 26–64）。
- 我们下载页：PageHeader 下放 sticky 工具栏（top 0、z 20、背景 color-mix(in srgb, var(--surface-1) 82%, transparent)、blur 16px、底 border），Tab 行 + 搜索 + 筛选分三行；滚动区在 .main 内，天然支持 sticky。
- 一级 Tab：Axolotl 用胶囊（容器 bg-surface-3、p 4px、rounded-full，项 px 16 py 8、14px/700，滑动指示 150ms；components/base/NavTabs.vue 6–17、803–810）。我们 Tabs 是下划线；建议下载页一级分类用胶囊 Tab（给 Tabs 加 variant=pill），二级筛选（加载器/渠道）用 Segmented，视觉上区分"导航"与"筛选"。
- 搜索：48px 高、flex 1 1 16rem、可清空（toolbar.vue 47–58）。我们用 lg(42px) 搜索、flex 1 1 240px，右侧放"目标实例" Select（装 Mod 时必选）。
- 结果网格：auto-fill minmax(350px,1fr) gap 12（ProjectCardList.vue 16–17）；卡片 = 2:1 头图 + p-4 + 56px 圆角 2xl 图标 + 标题/作者 + 2 行简介 + tags + 下载量/日期 + 右下安装钮（ProjectCard.vue 102–119）。
- 列表模式：行 p-4、100px 图标、右侧统计（ProjectCard.vue 226–274；ProjectCardSkeleton.vue 47–70）。游戏版本列表用紧凑行（48–52 高、版本号 mono 15、badge、日期 12、右侧安装钮 32），不用项目卡。
- 骨架：grid 6 个、list 8 个，与真实卡片同尺寸（browse-tab/layout.vue 138–143）。游戏版本/Mod 网格各按列数给 6/8 个同尺寸骨架。
- 空/错误/离线：页内 alert 条 + 重试；空结果 EmptyState + [清除搜索]；离线独立 EmptyState（browse-tab/layout.vue 223–272）。三态都要有，错误态带原因和下一步，不阻塞整页。
- 筛选面板：桌面是分区 accordion（标题 16、按钮 px 12 py 12、内容 ml 8 mr 12、节间 hairline），窄屏变全屏抽屉（bg-surface-3、顶部 24px 圆角、sticky 头 + 关闭；sidebar.vue 36–54、98–124）。我们内容量小，不设常驻筛选侧栏；高级筛选用 Drawer，不用弹窗。
- 详情层：Axolotl 用整页（sticky 头 + ProjectHeader + NavTabs 简介/版本/画廊 + 右侧 300px 分区栏；pages/project/Index.vue 76–96、354–382），安装流程里再用"安装上下文头"（返回圆钮 + 48px 图标 + 名称 + 目标版本/加载器 chips；browse-tab/header.vue 84–152）。
- 我们用 460 Drawer：顶部同构（关闭 + 48–64 图标 + 标题 + 作者 + 下载量 + chips），中部完整简介/版本列表/依赖，底部 sticky 操作条（目标实例 Select + [安装]），保证任何滚动位置都能安装。版本行 = 版本号 mono + 类型 badge + 日期 + 大小 + [安装]。
- 分页：Axolotl 有 Pagination（页码 + 每页数量 + loading），app 版右对齐在结果下方（layout.vue 446–462）。我们游戏版本用"年份分组 + 一次加载"（版本有限），Mod 用"加载更多"或页码，别做两套。

### 5.1 皮肤页与设置页（顺带记录，支撑契约 6.6 / 6.7）

- 皮肤页：左侧 sticky 3D 预览列（sticky top-6，操作按钮 40px 高、圆角 14），右栏 NavTabs 切皮肤/披风/账户，主按钮 40px、bg-brand（pages/Skins.vue 1216–1281、1302）。契约 6.6 的左右分栏与 40px 主按钮一致；3D 画布下留操作条、不压画布。
- 设置页：左 aside.settings-sidebar（固定分区导航）+ 右滚动内容区、内容 max-w 64rem、分区锚点 scroll-margin-top 24（pages/Settings.vue 389、575、623、659）。契约 6.7 的 220px 左导航 + max 760 右内容同构；分区锚点 + 滚动定位可照抄。

## 6. 详情层与覆盖层

- 弹窗（NewModal）：圆角 16、1px surface-5 描边、头 p-6 + 24px/600 标题 + 关闭圆钮 + 底部 hairline、正文 p-6、默认 max-width 60rem（确认框常用 30rem=480px）；遮罩 = 品牌色 + 黑 52%→95% 渐变 + blur 5px；面板 scale .97→1、200ms ease-out，reduced-motion 直接关（packages/ui/src/components/modal/NewModal.vue 30–38、367、449–556）。
- 我们 Dialog radius-xl(22) 偏大且阴影重：建议 Dialog 用 radius-lg(16)、头 20/22 内边距、标题 16–18px，遮罩用 scrim + blur 6（已有），不加彩色渐变（品牌氛围在 shell 已够）；X 按钮 32px 圆、右上、必须 aria-label。
- 抽屉（Drawer）：契约宽 380–520，详情用 460；Esc/遮罩关闭、焦点陷阱、打开时锁滚动；内容分"头 / 可滚动体 / sticky 底条"三段，与 Axolotl"头固定 + 内容滚 + 动作常驻"一致（project/Index.vue 76–91）。
- 破坏性确认：删除实例/备份必须带名称 + 后果（永久删除磁盘文件），主按钮 danger、次按钮在左；Axolotl 的 ConfirmActionModal 只有标题 + 一句后果 + 两个按钮，不堆图标（components/modal/ConfirmActionModal.vue）。我们的 ConfirmDialog 照此，别在确认框里放表单。
- 启动失败/崩溃：Axolotl 崩溃弹窗 = 80vw 双栏（左：20px 标题 + 红色 summary + 建议 + 操作；右：完整日志），遮罩 warning/danger 渐变，diagnosis 覆盖 Java 版本/OOM/磁盘/文件占用等 12 类（components/ui/MinecraftCrashModal.vue 1349–1560、319–418）。
- 我们启动失败 Dialog 640 保留单栏，信息顺序照此：状态标题 → 原因摘要（红）→ 可执行建议（2–4 条）→ [查看完整日志][运行检查][重试]；日志放可展开区或独立全屏。
- 安装/下载进度：Axolotl 不用 modal，用右下 toast（圆角 20、bg surface-3、p-4、底部 4px 进度、右侧 tabular 百分比、成功 2s 收起；NotificationToast.vue 3、175–187），通知面板固定 right/bottom 24px（有侧栏时 right 325；NotificationPanel.vue 359–370）。
- 我们 InstallDock 在右下、状态栏之上；toast 边距 18→24px+，进度条 4px、百分比 tabular；启动过程用居中 Dialog（契约），成功后收成 GamePill；两者不重复进度 UI。

## 7. 交互、动效与可访问性

| 场景 | 参数 | 出处 |
| --- | --- | --- |
| 悬停亮起 | brightness dark 1.25 / light 0.9，150ms ease-out | ButtonFrame.vue 21–27 |
| 按下 | scale 0.97（行内图标按钮 0.94） | ButtonFrame.vue 22；HomeItemRow.vue 265–267 |
| 导航指示 | 150ms cubic-bezier(0.4,0,0.2,1) | NavRail.vue 426–433 |
| 页面切换 | 进入 opacity 180ms、离开 120ms、离开时禁点 | global.scss 761–785 |
| 弹窗 | opacity + scale .97→1，200ms ease-out | NewModal.vue 522–556 |
| Toast 进度 | 宽度/位置 200ms 过渡 | NotificationToast.vue 182 |
| 骨架 | 1.4s 透明度脉冲（不是扫光条） | home-widget.css 172–187 |
| 运行流光 | 3px 底边、2.4s 线性循环 | HomeLaunchCard.vue 1340–1356 |

- 行/卡片：行 hover 用 5% 文字色 tint、选中 9%（home-widget.css 43–44）；tile/卡 hover translateY(-2px) + 描边 14% + 140–160ms；整行可点用 title 的 ::after 铺满（HomeItemRow.vue 221–235）。列表行整行可点、焦点环画在行上，不要给每列加 tabindex。
- 乐观切换：导航/pill 在 pointerdown 就先移动，路由完成后再校准（NavRail.vue 302–346）；我们导航切页要立即更新高亮，不等数据加载。
- 页面切换与 sticky：带 sticky 工具栏的页面只用 opacity 过渡（transform 会成为 sticky 的包含块导致错位/抖动），切换时主滚动区回顶。普通页可保留"淡入 + 8px"。
- 数字与等宽：进度、时长、百分比、版本号用 tabular-nums；路径/日志/版本用 mono（--font-mono 与 .sl-tabular 已在 tokens.css）。版本号、大小、日期一律对齐。
- 可访问性（可直接照抄的做法）：图标按钮同时有 label + tooltip；异步结果区 aria-busy + 加载区 aria-live=polite（browse-tab/layout.vue 231–239）；状态文字 role=status（HomeLaunchCard.vue 332）；可折叠区 aria-expanded（InstanceGroup.vue 260）；导航 aria-current、分段 aria-pressed；命中区够大（导航 48、行内 32、窗口控件热区外扩 9px）；reduced-motion 全局降级（我们的 motion.css 已覆盖，但别用 JS 动画绕开它）。

## 8. 空状态与加载

- 标准 EmptyState：max-w 512px、上下 24、图标 48px 圆角 12 方块（bg surface-2 + hairline）或 200px 插画、标题 24/600、描述 14/24 且限制行宽、动作 gap 8；紧凑档 40px 图标 + 18px 标题（packages/ui/src/components/base/EmptyState.vue 3–42、145–159）。
- 我们的 EmptyState art 64 + 标题 14 偏小：建议整页空态 art 96–112、标题 18–20；卡片内用紧凑档（art 40、标题 14、ghost 动作）。
- Widget 空态（更轻）：36px 环形 hairline + 13px 标题 + 12px 说明 + ghost 动作，最大宽 18rem（HomeWidgetFrame.vue 169–200）。右栏三个卡、最近启动、固定实例都用这一档。
- 加载：骨架与真实内容同构（grid 卡 = 2:1 头图 + 56 图标 + 3 行文字；列表 = 100px 图标 + 3 行），1.4s 脉冲；分页/刷新按钮自身有 loading 态。骨架尺寸必须与真实卡一致，否则切换跳动。
- 错误：页内 alert（hairline + surface-2 + 文案 + [重试]）+ 卡片级 warning 空态；整页失败才用错误插画。错误文案带原因与下一步，不只写"出错了"。
- 首次进入/无实例：Axolotl 库空态 = 160px 插画 + 标题 + 主按钮（pages/library/Index.vue 36–46）。我们首页无实例空态用 Creeper 插画 + "从第一块方块开始" + 两个动作，右栏只留账户卡（契约 6.1）。

## 9. 可直接借鉴清单（按落地优先级）

P0（必须）：

1. 外壳一体感：Titlebar/NavRail/StatusBar 同用 --bg-elev、主内容左上圆角 16–20、去掉 NavRail 右边框（App.vue 3869–3884）→ src/features/shell/*.module.css。
2. Hero 启动卡：8px 状态点 + 12px 状态词 + 48px 主按钮（min-width 192）+ 运行底边 3px 流光 + accent wash（HomeLaunchCard.vue 660–687、888–890、1340–1354）→ src/features/home。
3. 实例卡：16:9 封面 + 78% 底 scrim + 名称 15–16/600 + chips + 右上 28px 更多 + hover 浮出播放（Instance.vue 454–556）→ src/features/instances。
4. 资源浏览：sticky 三行工具栏 + 350px 网格 + 6/8 同尺寸骨架（browse-tab/toolbar.vue、ProjectCardList.vue）→ src/features/downloads。
5. 详情 Drawer：头 / 滚动体 / sticky 安装条三段 + 版本行 48 + 依赖行（project/Index.vue、browse-tab/header.vue）→ src/features/downloads。
6. EmptyState 两档 + widget 轻空态（EmptyState.vue、HomeWidgetFrame.vue 169–200）→ src/ui + 各页面。
7. 持续反馈：每页 loading/empty/error；toast 边距 24px + 4px 进度；InstallDock/GamePill（NotificationToast.vue、NotificationPanel.vue 359–370）→ shell + ui/Toasts。
8. 动效规范：hover 150ms / active .97 / 页面 180ms opacity；reduced-motion 降级（ButtonFrame.vue、global.scss 761–785）→ src/design/motion.css + 页面。

P1（做得到就做）：

9. 列表行整行点击 + ::after 焦点环 + Enter/Space（Instance.vue 322–330、HomeItemRow.vue 221–235）。
10. 封面状态 overlay：30% spinner + 半透明遮罩（Instance.vue 474–486）。
11. 游戏版本行 48–52、年份分组、右侧 32px 安装钮（用 Axolotl 行密度校准契约 6.3）。
12. 游玩统计：大数字 + ±% + 7 柱 + ghost 周 + 均值线（HomePlayInsights.vue）。
13. 拖拽导入 dropzone：2px 虚线 accent + 40% 不透明（InstanceGroup.vue 245–248）。

## 10. 不借鉴 / 需改造

- Vue 3 + Tailwind + SCSS 的实现方式（@apply、container query、v-tooltip）：我们 CSS Modules + CSS 变量，只取视觉结果。
- 16px 正文 / 10px 辅助字：我们要 13px 正文、≥11px 元信息。
- 右侧 300px 常驻上下文栏 + Teleport 结构：我们首页 340 固定列，其余页面不进右栏，保持简单。
- 首页多布局（standard/minimal/pure/classic + 可拖拽 widget 仪表盘、widget 尺寸/透明度/自定义问候）：0.1.7 固定布局，不做定制系统。
- 主题包 / 自定义主题色 / 自定义字体 / 系统强调色 / OLED：只保留明暗 + 6 强调色。
- 分组 / 拖拽排序 / 多选批量 / 实例分享 / 邀请 / 多人服务器 / 截图 / 世界管理：超出范围。
- Modrinth 商业化与运营内容：新闻、每日挑战、广告位（--color-ad）、服务器列表、verified plays、关注创作者、评论/图库：契约禁止假数据，不做。
- AI 崩溃分析、LogShare 上传、遥测：不做（隐私与后端成本）。
- 文本压在封面图上的 Hero：Axolotl 刻意避免（用 wash 和图标），我们必须做，所以要额外保证 scrim + 文字对比；必要时 Hero 底部用实色渐变条而不是纯图。
- 48px 搜索框 / 16–18px 表格元信息：放大后中文页面会显松，按我们 13px 体系收一档。

## 11. 给 lead 的最小改动建议（本任务不实施）

1. src/ui/Button：增加 size=xl（48px 高、radius-lg 16、图标 24），用于 Hero/启动浮层/抽屉主操作；hover 只提亮，glow 只给 primary。
2. src/ui/EmptyState：增加 compact（art 40、标题 14）与 inline（横排图标 + 文案 + 动作），供卡片/右栏使用。
3. src/ui/Tabs：增加 variant=pill（容器 bg surface-2/3 + p 4 + 圆角 full，项 px 16 py 8、13px/600），一级分类用它；二级筛选继续 Segmented。
4. src/design/tokens.css：补 --tint-1 / --tint-2（文字色 5%/9% 叠加，浅色反向），壁纸下做行 hover；可选补状态文字的浅色深值。
5. src/features/shell：Titlebar/NavRail/StatusBar 统一 --bg-elev；.main 左上圆角；NavRail 去右边框；折叠态 44–48px 圆钮 + Tooltip；.stage 动画对含 sticky 页面改 opacity-only。
6. src/features/shell/Titlebar：版本徽章 11px；搜索做成命令面板按钮（30–32 高）；窗口控件补 aria-label，close hover #c42b1c 保留。
7. src/ui/Toasts：右边距/下边距 18 → 24（状态栏之上）；toast 内加 4px 进度条插槽，供 InstallDock 复用视觉语言。
8. 页面侧（agent-instances / agent-downloads / agent-mods）：按第 9 节 P0 落地；Hero 与实例卡先做静态 + hover，再补运行态动画。

## 12. 风险与验证

- sticky + transform 冲突：直接照契约的"淡入 + 8px"会在下载/模组页产生工具栏抖动；改 opacity 后需在 1280×800 / 1024×640 两档验证滚动吸附。
- 封面文字可读性：Hero 与固定实例卡都用图，必须在明暗主题 + 亮色截图上各测一次对比度（正文 ≥4.5:1，主按钮不压图或加实色底）。
- 密度回归：Axolotl 的 48px 搜索 / 56px 行在我们 13px 体系里偏松；照抄尺寸按 0.75–0.85 系数收（48→42、56→48、20→16/22 按 token 就近取）。
- 组件 API 变更（Button xl / Tabs pill / EmptyState compact / Toasts 进度）需要 lead 先改 src/ui，页面 agent 再消费，否则各自 hack 会再次造成样式覆盖。
- 证据边界：本调研为静态代码阅读，未运行 Axolotl；交互手感（动画帧率、滚动性能、大列表 hover 开销）需在 Creeper 实现后用自己的截图/录制复核。

## 13. 建议的落地顺序（供 lead 排期）

1. src/design/tokens.css + motion.css（tint、状态色）+ src/ui/Button/EmptyState/Tabs/Toasts 四个 API 扩展。
2. Shell 一体感（titlebar/nav/内容区圆角、sticky 过渡修正、折叠态 Tooltip）——最先被所有页面共用。
3. Home（Hero + 最近 + 固定 + 右栏三卡）→ Instances（网格 + 列表 + 抽屉）→ Downloads（工具栏 + 网格 + 详情）→ Mods（工具栏 + 卡片 + 问题横幅）→ Backups → Settings → Skin。
4. 每页完成即跑 tsc + 两档截图；空/加载/错误三态与 keyboard/focus 作为验收项，不放到最后。
