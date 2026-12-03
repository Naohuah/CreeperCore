# BlockHelm Launcher 界面与交互调研

> 调研对象：GitHub `zqq-699/BlockHelm-Launcher`（C# / .NET 8 / WPF，GPL-3.0，v0.11.1，commit `1c802f8`，branch `master`，1453 个文件 / 90 个 XAML / 609 个 C#）。
> 源码获取（2026-11-30）：`git/trees/master?recursive=1` 取全树，再整包 tarball 解压到本地临时目录；调研期间 `api.github.com` 间歇可用，`codeload.github.com` 不稳定但 tarball 重试成功。本地副本路径前缀记为 `<SRC>`。
> 限制：本机没有可运行的 Windows 桌面环境，**未启动 BlockHelm**；以下视觉/动效描述均来自 XAML 与代码静态阅读，个别观感（模糊强度、阴影体感）需实机确认。仓库内没有产品截图，故不引截图对比。
> 结论按「主题系统 → 页面框架 → 各页面 → 关键交互 → 可采纳/不采纳」组织；第 5、6 节可直接作为 0.1.7 的落地清单。

## 0. 速览

- BlockHelm 是「**一个统一页面框架 + 二级导航 + 列表行**」的高密度桌面启动器：外壳极简（48px 标题栏 + 62/176px 左导航，无状态栏），页面层统一为「左侧 224px 二级导航面板 + 右侧列表页」，页面头是滚动内容上方的浮动标题层。
- 主题是**双层 token**：底层按 ARGB 命名的原始色（`Color.AFFFFFFF`、`Brush.0891FE`），上层语义资源（`Brush.Text.Primary`、`Brush.Card.Surface`、`Brush.Accent.Primary`…）；Light/Dark 是**同一套 key、重新赋值**的两份字典，Accent 与 Background 是**只覆盖少量 key 的追加层**。
- 交互密度与「四态+动效」非常完整：行 hover/selected/pressed 三层叠加、列表入场 330ms/30ms 阶梯、页面切换 240ms/22px、弹窗 140/180ms、导航展开 360ms、Toast 2.2s。
- 最强的部分：**启动失败诊断模型**（分类/原因/建议/证据/诊断文件排序/脱敏导出）和**页面框架的三态槽位**；最弱的部分：空态只有一行居中文字、资源中心是列表而非卡片、页面框架为 WPF 性能大量特化（渐进模糊、虚拟化动画扫描）。
- 与 0.1.7 的关系：**借它的「结构」与「数值纪律」，不借它的「WPF 实现」与「过度特化」**。

## 1. 主题资源系统

### 1.1 文件、加载顺序与运行时切换

| 层 | 文件 | 作用 |
| --- | --- | --- |
| 共享常量 | `<SRC>/Launcher.App/Resources/Themes/Shared.xaml` | 字体、圆角、间距、控件高度、背景能力开关、8 个强调色种子 |
| 控件样式 | `<SRC>/Launcher.App/Styles/ControlStyles*.xaml`（Buttons/Dialogs/Inputs/Lists/Navigation/Page/Scroll/Effects/Messages） | 按控件类型拆分的样式字典（9 个控件字典 + 1 个汇总 `ControlStyles.xaml`） |
| 主题层 | `Resources/Themes/Dark.xaml`、`Light.xaml` | 同 key 的完整原始色 + 语义 Brush 映射 |
| 强调色层 | `Resources/Themes/Accents/{Blue,Cyan,Green,Emerald,Purple,Pink,Orange,Amber}.xaml` | 只覆盖 accent 相关 key |
| 图片背景层 | `Resources/Themes/Backgrounds/Image.xaml`、`ImageBlur.xaml` | override-only：只改「窗口边框/首页文字/次级按钮/控件 tint/不透明度」等少量 key |

- 运行时由 `Services/Theming/ThemeResourceLayerManager.cs` 管理层：`RemoveLayer → Add(theme) → Add(accent) → 若图片背景 Add(image) → 若控件模糊 Add(imageBlur)`，并缓存字典；主题/强调色/背景切换只重排 MergedDictionaries，不重启。
- `Services/Theming/ThemeService.cs` 负责偏好：`ApplyPreference(theme, followSystem, opacityPercent)`、`ApplyAccent`、`ApplyBackgroundEffect`、`ApplyBackgroundOpacity`；监听 `SystemEvents.UserPreferenceChanged` 实现「跟随系统」。
- 工程侧：`Launcher.App.csproj` 用 Resource 打包 SVG/PNG 与模糊 shader；无第三方 UI 库（仅 CommunityToolkit.Mvvm、Markdig、Serilog、DI/Logging），说明样式全部自绘。

### 1.2 双层 token：原始色 + 语义资源

- 原始色以十六进制命名，如 `<Color x:Key="Color.0891FE">#2196F3</Color>` + `<SolidColorBrush x:Key="Brush.0891FE" .../>`；语义资源再引用原始色，如 `Brush.Accent.Primary → Color.0891FE`。`Dark.xaml` 373 行里约 95 组 Color/Brush 原始色（191 行）+ 约 155 条语义资源（157 行）。
- 语义分组（实际 key）：
  - 文字：`Brush.Text.{Strong,Primary,Secondary,Muted,Subtle,Disabled,Inverse,Warning,Danger,Success}`
  - 图标：`Brush.Icon.{Primary,Secondary,Muted,Danger,Success}`
  - 强调：`Brush.Accent.{Primary,Hover,Pressed,Selection,Border,Outline}` + `LauncherAccentBrush`
  - 危险：`Brush.Danger.{Primary,Hover,Pressed,Subtle}`
  - 控件面：`Brush.Control.{Surface,SurfaceAlt,SurfaceStrong,Hover,Pressed,Selected,Border,BorderStrong,Separator,Disabled}`
  - 卡片/页面/弹层：`Brush.Card.{Surface,Border}`、`Brush.Page.Background`、`Brush.Surface.{Window,Popup,Flyout,SearchBox,Message,DialogOverlay,NavigationBorder,WindowBorder}`
  - 输入/按钮/列表：`Color.Input.TextBox.*`、`Color.Input.ComboBox.*`、`Color.Button.Secondary.*`、`Color.List.Item.*`
  - 二级导航专用：`Color.SecondaryMenu.{Panel,BackdropTint,Border,Header.Start/Middle/End,Shadow.*}`
  - 阴影效果：`Effect.Card.Surface`、`Effect.ToolTip.Surface`（DropShadowEffect 资源）
- **Light 不是「把深色调亮」**：`Light.xaml` 重新定义同名原始色（`Color.AFFFFFFF → #AF000000`、`Color.F4FFFFFF → #F4000000`、`Color.F4F4F4 → #1F2937`），语义层 key 完全不变。页面/卡片值则为 `Color.Page.Background=#EEEEF0`、`Color.Card.Surface=#B3FFFFFF`、`Color.Card.Border=#08000000`。这一「同 key 全量镜像」正是我们 `[data-theme]` 要保证的契约。

### 1.3 关键具体值（Dark 默认）

| 项 | 值（Dark / Light） |
| --- | --- |
| 窗口底 / 页面底 | `Color.Surface.Window #E0151515`；`Color.Page.Background #181818`（Light `#EEEEF0`），叠加 `Opacity.Page.Background=0.85` |
| 卡片 | 面 `#18FFFFFF`、边 `#16FFFFFF`（Light `#B3FFFFFF` / `#08000000`） |
| 文字 | strong `#F4FFFFFF`（α0xF4 白）/ primary `#F4F4F4`（实色）/ secondary `#AFFFFFFF` / muted `#8FFFFFFF` / subtle `#70FFFFFF`；warning `#FFFFC56D`、danger `#FFFF8A8A`、success `#7DFFB2` |
| 强调（默认 Blue） | primary `#2196F3`、hover `#1E8AE0`、pressed `#1C7ECC`、selection `α0x66`、outline `α0x88` |
| 控件面 | `#20FFFFFF` / hover `#22FFFFFF` / pressed `#34FFFFFF` / selected `#80686868` |
| 弹层 | popup `#CC252525`、flyout `#FF252525`、搜索框 `#E6252525`、遮罩 `#99000000`、消息 `#EA252A30` |
| 二级导航面板 | `#804A4A4A`、边框 `#24B0B0B0`、header 渐变 `#D8282828→#C2282828→#00282828` |

- 圆角：小 6 / 中 8 / 大 12 / 弹窗 14→16 / Tooltip 10（`Shared.xaml` + `ControlStyles.Dialogs.xaml`）。
- 字体：`Microsoft YaHei UI`；图标字体 `Segoe MDL2 Assets`；等宽 `Cascadia Mono, Consolas`。
- 控件高度：`LauncherCompactControlHeight=34`；页面内容最大宽 `DetailPageContentMaxWidth=800`；首页启动面板 `224` 宽、折叠高 `72`、行高 `54`、展开动画 `380ms`（ease power 3.2）、折叠延迟 `110ms`。

### 1.4 强调色

- 8 套种子（`Shared.xaml`）：Blue `#2196F3`、Cyan `#00BCD4`、Green `#22C55E`、Emerald `#10B981`、Purple `#8B5CF6`、Pink `#EC4899`、Orange `#F97316`、Amber `#F59E0B`。
- 每个强调色字典只覆盖约 18 个 key（primary/hover/pressed、selection/border/outline、输入框聚焦边、列表选中边、`LauncherAccentBrush`），**不碰中性表面**——与我们「accent 只驱动强调，不改 surface」的规则一致。
- 还支持任意自定义 hex：`Services/Theming/CustomAccentResourceFactory.cs` 用 primary 生成 hover=×0.92、pressed=×0.84、selection=α0x66、outline=α0x88 的字典。好处是任意品牌色；风险是对比度不可控（我们只做 5 套预设 + 绿，建议放弃自定义 hex）。

### 1.5 背景模式（「acrylic」的真实实现）

- 背景效果只有三种（`Launcher.Domain/Models/Settings/LauncherBackgroundEffects.cs`）：`None / Acrylic / Image`；默认 `Acrylic`、不透明度 `85%`、图片控件模糊 `true`，默认主题 `Dark`、默认强调色 `Blue`（`LauncherDefaults.cs`）。
- `LauncherBackgroundPresentationPolicy.Resolve` 决定：Acrylic→开窗口 backdrop + 可调页面不透明度；Image→图片背景 + 可选控件模糊 + 不透明度固定 100。
- Acrylic 的实机链路：`NativeBackdrop.cs` 用 DWM `SystemBackdropType=TransientWindow`（= Acrylic）+`DwmExtendFrameIntoClientArea`+圆角/暗色模式；窗口背景设为透明，主题里的 `Opacity.Page.Background` 让页面底色半透明（默认 0.85），由 `ThemeResourceLayerManager.ApplyPageBackgroundOpacity` 实时改资源。
- 图片背景：`ImageBackdropSource` 控件铺图 + dim overlay；首页 dim=0（`Opacity.LauncherBackground.Image.NonHomeDim=0.40` 只作用于非首页）；Image.xaml 覆盖首页文字为白色并加 12px 阴影、窗口边框透明、次级按钮透明；ImageBlur.xaml 打开 `Is.SecondaryMenu.BackdropBlur.Enabled` 与 `Is.Surface.BackdropBlur.Enabled`，让二级导航/弹窗/按钮模板里的 `BackdropBlurBorder` 生效。
- 另有自研 `ProgressiveGaussianBlur` 像素 shader（`Effects/Shaders/*.fx/.ps`），用于列表滚动到页面头下方时的渐进模糊带（`ListPageFrame` 里的 `PART_BlurBand*`）。**这是 WPF 专属重投入，我们不做。**

### 1.6 主题设置 UI

`<SRC>/Launcher.App/Views/Settings/ThemeSettingsView.xaml`：GroupBox「主题/强调色/背景」三段；「跟随系统」Switch + 主题 ComboBox；强调色 ComboBox + 自定义 hex 输入 + 应用；背景效果 ComboBox + 图片目录三按钮（打开目录/刷新/清除，清除为危险样式）+「控件模糊」Switch + 不透明度 Slider（0–100，宽 162，右侧数值 56）。注意：**用的是 ComboBox 不是预览卡片**，且**即时生效、没有「保存/应用」条**（只有自定义颜色有「确认」）。我们保留「预览 + 草稿保存条」会更好。

## 2. 页面框架

### 2.1 外壳（MainWindow）

- 窗口：`1000×700`，最小 `900×600`（我们 1240×800 / 980×640 更现代，保持我们的）。`WindowChrome CaptionHeight=0`、圆角 8（最大化 0）、resize 边 8、1px token 边框；标题栏高 `48`；右侧三个自绘 caption 按钮 `32×30`、圆角 6、hover `#24FFFFFF`、右/上边距 `12/8`；拖拽区在标题栏左侧（右边留 124）。
- 左侧导航：`ShellNavigationView` 固定第 0 列，**折叠 62 / 展开 176**，`GridLength` 动画 360ms CubicEase InOut（`Services/Navigation/NavigationMenuAnimationService.cs`）；导航按钮高 `46`、外边距 `8,3`、圆角 `12`，图标 24px 居中（图标列宽 30/40），文字 13px 级、展开时 200ms 渐显；选中/悬停用两个独立 Border 叠加（不做颜色切换）。
- 导航项（`Models/Navigation/NavigationCatalog.cs`）：账户、主页、联机、下载、实例设置、资源、设置；底部固定「下载任务」（带脉冲圆点提示进行中）+「展开/收起菜单」。**没有状态栏**——这是与 0.1.7 最大的壳层差异，状态信息只走 Hero 内联 + Toast。
- 页面宿主：9 个页面（8 个主页面 + General 页）**一次性实例化**，用 `PageVisibilityConverter` 切 Visibility（预渲染、保状态）；切换动画在 `PageTransitionService.cs`：位移 `22px`、时长 `240ms`、CubicEase EaseOut，**方向由页序决定**（目标页在下 → 自下而上），并有一个 `opacity=1/255` 的 warmup 帧来预合成（防止首帧掉帧）。我们不需要 warmup hack，但「方向感 + 240ms + 小位移」值得照抄数值。
- Toast：`FloatingMessage` 顶部居中、距顶 `76`、`MinWidth 96 / MaxWidth 560`、padding `18,10`、底色 `#EA252A30`、边框 `#22FFFFFF`、圆角 `14`、半粗体；自动隐藏 `2.2s`；出现动画是 y=-10 + 淡入（`MainViewModel.Messages.cs`）。

### 2.2 二级导航（SecondaryMenuFrame）

- 结构：`<SRC>/Launcher.App/Controls/Navigation/SecondaryMenuFrame.xaml` —— 左上角**浮起的圆角面板**：宽 `224`、外边距 `24,24,0,24`、圆角 `14`、1px 边、DropShadow blur 34；顶部标题 header 高 `70/74`（标题 padding `22,18,22,8`）；中间滚动列表（滚动条 overlay，margin `0,74,5,14`，默认透明、悬停才显示）；底部 `FooterContent` 插槽（实例页用它放「切换 Minecraft 目录」）。
- 页面内容区固定偏移：`Margin="272,36,24,8"`（= 248 面板 + 24 间距 / 标题栏下方 36 / 右 24 / 下 8），在 7 个页面里完全一致；详情页内容最大宽 `800`。
- 二级导航项：`SecondaryMenuOptionButton` 高 `36`、圆角 `10`、padding `12,3`、图标列宽 `36`、选中/悬停也是叠加层；支持「头像 / SVG / 字形」三种图标模式；可带删除按钮（悬停才显示，`SecondaryMenuDeleteButtonStyle` 30 高、圆角 7）。
- 各页导航内容：
  - 实例：上段「实例分类」，下段「实例详情分区」（通用/Java/启动/Mod/存档/资源包/光影/备份/导出）；
  - 下载：版本分类（正式版/快照/愚人节/远古版本/本地导入）；
  - 资源：Mod/资源包/光影/世界/整合包；
  - 设置：通用/下载/语言/启动与内存/Java/主题/关于/反馈/控件列表（9 项）；
  - 账户：账户列表（头像 + 悬停删除）+「添加账户」；
  - 首页启动面板：用同一套面板语言做「实例切换」抽屉（224 宽、行高 54、折叠 72、380ms）。
- **取舍**：0.1.7 不需要「每页都有 248px 二级导航」；但设置页的 sticky 220px 分区导航、账户弹窗内的账户列、资源详情的「步骤内二级导航」都能用同一套组件语言（宽 220–240、行高 36–40、圆角 10）。

### 2.3 列表页框架（ListPageFrame）

`<SRC>/Launcher.App/Controls/Lists/ListPageFrame.xaml`（379 行）是 BlockHelm 的页面级「万能框架」，核心是**浮动页面头 + 可滚动列表 + 三态槽位 + 浮动操作**：

| 槽位 | 用途 | 关键数值 |
| --- | --- | --- |
| `Title/TitleIconSource/HeaderBackCommand` | 页面头：返回、图标 28、标题 24 SemiBold | header 高 `132`（有搜索框）/ `70`（无搜索）；有筛选行 `148`；有工具栏+筛选 `172` |
| `SearchText`、`SearchToolbarContentTemplate`、`SearchLeadingContent`、`SearchFilterContent` | 搜索框（34 高，内置放大镜/占位）+ 左侧筛选按钮 + 下方筛选行 | 搜索框位置 margin `12,46,12,0`；筛选行 `12,100/124`；搜索框高 `30/34` |
| `ListContent` | 列表主体，顶部留出 header 高度（spacer `132`），底部留 `64` | 列表左侧缩进 12、底部 padding 64 |
| `OverlayContent` | 加载/空/错误三态**叠加层**，按 VM 的 `HasLoadError/IsLoading/HasEmptyMessage` 显隐 | 空态文字统一 margin `12,122,0,0`（header 之下） |
| `FloatingContent` | 右下角浮动主操作（如「导出」） | Primary 浮动按钮高 42、圆角 9、边距 `0,0,30,28` |
| 滚动 | 内容在头部下方滚过，用 `VerticalEdgeOpacityMask` 做顶部 140/172/196px 渐隐 + 底部 72px 渐隐 | 顶部 intermediate opacity 0.1，底部 72 |

- 页面头是「透明浮动层」：标题不随滚动；列表项从它下面穿过并被渐隐遮罩淡出；滚动到顶时遮罩自动切换长度（有/无搜索框三档）。这是 BlockHelm 页面最有辨识度的手感。
- 列表底部另有 72px 渐隐 + 14px 右边距，避免内容顶到窗口边。

### 2.4 页面头/工具栏/空态结论

- **页面头**只承担「返回 + 图标 + 标题 + 搜索/筛选」，**主操作不在头部**，而是右下角浮动按钮（下载页「下一步」高 36；实例页「导出」在 FloatingContent）。我们规格里的 PageHeader actions 更好用，保留我们的；但可把「资源安装」做成右下浮动按钮以获得更稳定的鼠标 F 型动线。
- **工具栏**用「左侧按钮 + 中间搜索 + 右侧下拉」三段式（`ResourcesModPageView` 的 SearchLeadingContent/Filter 组合），与我们的「筛选 Segmented + 搜索 + 排序」同构，可直接换成我们的组件。
- **空态是弱项**：`PageEmptyStateTextStyle` 只是 18px 居中文本（`ControlStyles.Page.xaml`），没有插画/图标/行动按钮；LOAD 失败态靠 Error 文本 + 「刷新」按钮拼出来。0.1.7 的 `EmptyState`/`Skeleton`/`ErrorState` 统一组件是明显升级点（保持我们的做法）。

### 2.5 列表行组件（ListPageItemButton）

`<SRC>/Launcher.App/Controls/Lists/ListPageItemButton.xaml`：三列 `[图标列][标题+副标题+徽标][trailing 文本 / 悬停操作]`。

- 行最小高 `52`、padding `16,8`、圆角 `10`；图标默认 40 左右、圆角裁切半径 6、可选 `NearestNeighbor` 缩放（像素图标）；标题 + `TitleTrailingContent`（徽标/标签），副标题 12px 灰色，trailing 默认是日期/大小等元信息，**悬停时淡出元信息、淡入操作图标按钮**（删除/启用/更新等，16px，`InlineIconButtonStyle` 32 高圆角 8）。
- 行本身是 Button（整行可点），带 `IsFirstVisible/IsLastVisible/IsPreviousItemHighlighted/ShouldPlayEnterAnimation/EnterAnimationIndex` 等属性，供入场动画与「相邻高亮」使用。列表项 hover/pressed/selected 三层背景 + 上下分隔线，分隔线在 hover/选中时隐藏。
- 这套解剖适合我们的「实例行 / 版本行 / 资源行」；卡片网格则沿用我们自己的实例卡/资源卡。

## 3. 各页面

### 3.1 首页（Home）

- 结构：`HomePageView` = `HomeLaunchPanelView`（主面板）+ `HomeLaunchGameListView`（z-index 4 的实例切换浮层）。
- 主面板**垂直居中**：头像 64px（悬停放大 1.125、阴影 blur 20→28、220/280ms）→ 账户名 18 SemiBold（无账户显示「选择或创建账户」提示）→ 启动按钮 `190×50`、圆角 9、18px SemiBold、accent 底 + accent 辉光（blur 18 / 0.28）→ 当前版本名 17 SemiBold → 次级「游戏设置」文字按钮 → 下方 92px 区放启动态。
- 启动中（同一位置原地切换）：状态文字 13 + 进度条 `220×5` 圆角 3 + 右侧 28px 取消按钮 + 下载速度 11px。**没有启动弹窗/遮罩**，启动进度不打断页面操作——这是我们可以借的一个交互（见 5.1）。
- 实例切换浮层：224 宽圆角面板、行高 54（名称 14/副标题 11 + 图标/头像）、折叠 72、380ms 展开 + 110ms 折叠延迟，带背景模糊与阴影；面板本身是 `BackdropBlurBorder`（acrylic 模式下才真模糊）。
- 缺口：首页没有「最近实例/统计/运行时长/世界」等区块（BlockHelm 的启动状态只有内联条），也没有封面图；0.1.7 的 Hero + 最近实例 + 右栏信息架构仍以我们的规格为准。

### 3.2 实例（GameSettings）

- 页面 = 二级导航（分类 + 详情分区 + 底部切换 MC 目录）+ 列表页框架（标题/搜索/实例列表）。
- 实例行：实例图标（圆角 6）+ 名称 + 副标题（版本/加载器/最后游玩等）+ trailing（悬停显示：开始/设置/打开目录/删除图标按钮）。列表虚拟化 + 入场动画 + 相邻高亮。
- 选中实例后是**「步骤切换」而不是抽屉**：同一页面内切到详情步骤，头部出现返回按钮，搜索栏变成「多选操作栏」（全选/启用/禁用/删除/多选模式，各类资源管理页共用），内容按 `DataTemplate` 渲染到详情分区（通用页 64 图标 + 名称 + 编辑、GroupBox 卡片、描述/创建时间/目录操作；危险动作「删除」放在页面最下方内联）。
- 详情表单 = GroupBox（标题 14 SemiBold）+ 表面卡片（圆角 10）+ 行级控件；`LaunchSettingsEditor` 用「启动设置模式 ComboBox（全局/独立）」+ Switch 行（检查文件/自动修复/启动后最小化/全屏/自动加入服务器/等待前置命令）+ 内存模式 ComboBox + Slider（仅独立时展开）+ 前置/后置命令与 JVM/游戏参数多行输入（`AnimatedCollapse` 180ms 展开）。
- 我们的 460px 实例抽屉与它的「整页详情步骤」是两种取向：**深设置用页面步骤更稳，快操作抽屉更顺**。0.1.7 建议保留抽屉，但把「修复/备份/删除」等低频操作收进抽屉底部的分区，避免我们现有页面的表单堆叠。

### 3.3 下载

- 页面 = 二级导航（版本分类：正式版/快照/愚人节/远古版本/本地导入）+ 列表页框架（标题 + 搜索；无筛选行）。
- 版本行：版本名（标题）+ 类型（副标题）+ 发布日期（trailing）+ 类型图标（`IconSource`，release/snapshot 等），虚拟化 ListBox、行入场动画；选择一行后进入**第二步「实例选项」**（`DownloadInstanceOptionsView`）：实例名输入 + 加载器卡片列表（标题 16 / 说明 12，各带版本 ComboBox，稳定/预览 tag）+ 附加库版本 + 右下「下一步」。
- 步骤由 `DownloadPageStep.{VersionList,InstanceOptions}` 控制，返回按钮在头部；「本地导入」不是版本分类而是导航项，点了直接弹导入对话框。
- 与我们的差异：他们的**加载器选择在第二步，不在列表筛选**；版本列表不分年/日期组。0.1.7 保持我们的「一级 Tabs + 加载器 Segmented + 按年份分组」，但可借「选版本 → 配置实例 → 开始下载」的两步式（我们的行内展开或 InstallDock 前置 sheet）。

### 3.4 资源中心

- 页面 = 二级导航（Mod/资源包/光影/世界/整合包）+ 列表页框架（标题 + 搜索 + 左侧「筛选」按钮 + 筛选行）。
- **不是卡片网格，而是列表行**：项目行 = 图标 + 标题 + `AdaptiveTagList` 标签（加载器/版本）+ 副标题 + trailing 元信息；点击进入 `ProjectDetailsStep`。该步骤内先渲染 GroupBox 信息区（项目图标 42+、标题、简介、支持版本/加载器/来源超链接/相关网站/下载量/标签、必需依赖 chips），随后是 `InstallTargetStep` 的「安装目标实例」列表（行），选定实例后进入 `ProjectVersionsStep` 版本列表（行）→ 安装。
- 详情描述是普通 TextBlock；仓库另有 `MarkdownView`（Markdig）控件，但只用于主窗口「更新日志」弹窗（`MainWindow.xaml` 1430 行）。我们的详情抽屉用纯文本/简单排版即可，不需要引入 Markdown 依赖。
- 结论：**信息组织顺序值得抄**（详情 = 元信息 → 依赖 → 目标实例 → 版本），**呈现形式不抄**（Modrinth 内容用卡片网格 + 抽屉更好，保持 0.1.7 方案）。

### 3.5 账户 / 皮肤

- 账户页 = 二级导航（账户列表：头像 + 名字 + 悬停删除；底部「添加账户」）+ 右侧详情（64 头像 + 名字 + 类型/UUID + 离线 UUID 模式 ComboBox）。
- 皮肤：右栏「皮肤」区标题 + 操作（添加皮肤/管理皮肤/应用/刷新），主体是 **3D 旋转木马**（`SkinCarousel3DControl`，540×206，显示上一张/当前/下一张，左右切换命令）；披风区同理（`CapeCarousel3DControl`，540×192，应用/刷新，离线时显示不支持提示）。
- 皮肤库管理弹窗：4 列 `UniformGrid` 全身皮肤卡（每张 42×126 的 `SkinFrontPreviewControl`），选中描边、悬停出现「换模型/删除」，最大高度 420，底部确认。
- 我们的皮肤页（skinview3d 3D 预览 + 4 列 SkinBody 全身卡）方向与它一致；差异是他们把「皮肤库」做成弹窗、预览用 WPF 3D。**建议采用 4 列全身卡 + 选中环 + 悬停操作，3D 预览用 skinview3d；不要做左右三张的 carousel。**

### 3.6 设置

- 设置页 = 二级导航（9 个分区，标题「设置」）+ 列表页框架（标题随分区变化，无搜索）+ 内容最大宽 800。
- 行模板：GroupBox（14 SemiBold 标题）套表面卡（圆角 10，padding 由内容决定），行 = 左侧「标签 14 + 描述 12 灰」+ 右侧控件（固定 220 或 162+56）；条件字段用 `AnimatedCollapse` 180ms 展开（仅图片模式显示图片设置、仅自定义色显示输入框、仅独立内存显示 Slider）。
- 分区内容举例：通用（MC 目录/启动器行为/日志级别/任务栏）、下载（下载源/并发/限速/自定义下载）、语言（4 语言）、启动与内存（全局内存模式 + Slider + 系统内存摘要 + 自动分配说明）、Java（自动发现列表 + 手动导入 + 验证）、主题（见 1.6）、关于（版本/更新检查/自更新/参考项目/反馈/协议）、控件列表（交互控件演示页）。
- 与 0.1.7 对齐：**分区导航 + 分组卡 + 右对齐控件 + 条件展开**直接可用；但 BlockHelm 是「改动后 350ms 防抖自动保存 + Toast」（`SettingsPersistenceCoordinator`），没有草稿/保存条；我们保留「草稿 + sticky 保存条 + Ctrl+S」更安全；分区顺序按我们的 7 段（账户/外观/Java/游戏与启动/下载/数据/关于）。

## 4. 关键交互

### 4.1 启动进度

- 进度文本来自结构化阶段（`Utilities/LauncherProgressTextFormatter.cs`）：`LaunchProgressStages.{CheckingJava, DownloadingJava, CheckingFiles, DownloadingFiles}` 映射到本地化文案，未知阶段回落到 `Progress.Message`；安装/整合包/Mod 共用同一 `LauncherProgress` 模型与格式化器（`InstallProgressStages.*`、`ImportProgressStages.*`）。
- 首页启动态：状态文字 + 百分比进度条 + 速度 + 取消；启动结束（取消/失败/成功）由 `HomePageViewModel.Launch.cs` 的 try/catch 分流：取消→Toast、账户错误→映射建议文案、`LaunchFailedException`/进程退出→失败报告（`ReportLaunchFailure`），Java 版本不满足→专用「Java 需求」对话框（展示 required/current/recommended 版本，可「忽略版本要求强制启动」）。
- 启动后：`ObserveGameExit` 后台等待进程退出，只有失败且未被处理过才弹一次报告（`TryMarkExitHandled` 防竞态）；「启动后最小化」由实例设置决定。

### 4.2 启动失败诊断（最值得抄的部分）

- 模型（`Launcher.Application/Services/Launching/`）：
  - `LaunchFailureKind`：`StartupFailed / StartupProcessExited / StartupAbnormalExit / RuntimeAbnormalExit`（启动期 vs 运行期分开）；
  - `LaunchFailureCategory`：`JavaVersionMismatch / ModDependencyMissing / ModVersionIncompatible / MissingGameFiles / OutOfMemory / GameFileIntegrity`；
  - `LaunchFailureAnalysis`：`ReasonTitle / ReasonDetail / Recommendation` + `Details`（缺失依赖/依赖版本不符/MC 版本不符/加载器不符/Mod 冲突/通用，含 `OriginalReason / OriginalSuggestion`）+ `Evidence`（Reason/Suggestion 证据行）+ 结构化字段（required/current Java、ModName、DependencyName、MissingPath、AutoRepairEnabled）；
  - `LaunchFailureReport`：实例名/版本/退出码 + `DiagnosticCandidates`（按优先级：MC crash report → JVM crash report → latest.log → 捕获输出 → 启动器诊断）+ `ExportSensitiveValues`（导出前脱敏）。
- 分析器 `Launcher.Infrastructure/Minecraft/Launching/LaunchFailureAnalyzer*.cs`：用带超时的正则解析 Fabric/Forge/NeoForge 的依赖缺失/版本不符、Java 版本要求、缺 classpath、OOM、崩溃报告尾部等，失败分类后生成上述结构化报告；`LaunchDiagnosticExportService` 生成脱敏诊断包（有体积/条数限制、索引文件）。
- 失败对话框（`MainWindow.xaml` 里的 `LaunchStatusDialogHost`，宽 460、MaxHeight 500）：标题 → 消息 →（有分析时）原因标题 + 详情列表（每条：摘要 + 「原始原因」框 + 「原始建议」框）→ 建议 → 诊断提示 → footer【查看启动报告】【导出报告】【确定】。展示层只消费结构化字段，**不是把日志扔给用户**。
- 0.1.7 落地建议：错误面板固定四段「原因分类标题 / 证据摘录 / 建议动作 / 相关文件」，日志折叠，底部【打开日志】【复制诊断】【重试】；我们后端是否支持导出 zip 需 lead 确认，若不支持就复制结构化文本。

### 4.3 下载任务

- 「下载任务」是一个独立页面（`Views/Install/InstallPageView.xaml`，从导航底部进入，进行中时导航项有脉冲圆点），列表页框架 + 任务卡片：
  - 卡片高 `144`、padding `18`、margin `0,0,12,12`、表面卡 + 1px 边；标题 16 SemiBold、副标题 12、右上取消图标按钮；状态/速度 12px 右对齐；状态文案 12px；底部 5px 进度条 + 百分比（12px 等宽）。
- 任务模型 `DownloadTasksPageViewModel.DownloadTaskItem`：`Title/Subtitle/State(Running,Completed,Failed)/StatusMessage/DownloadSpeedText/ProgressPercent`；**完成的任务保留 3 秒后自动移除**（可配置）；取消立即移除；窗口关闭时等待被跟踪的后台任务（带总超时），避免安装中断。
- 每个任务有 `OperationId` 关联诊断（`DownloadDiagnostics.Capture()`），下载失败可追踪。0.1.7 的 InstallDock 可借「完成 2s 收起 / 取消立刻移除 / 关闭窗口等任务」这三条行为，但我们的进度条/按钮用 token 组件即可。

### 4.4 对话框、Toast、拖放

- 每个弹窗一个 `DialogHost`（`Controls/Dialogs/DialogHost.xaml`）：遮罩 `#99000000`、弹层宽度档位 `360/380/400/420/440/460/500/520/540/560`（默认 420）、圆角 `16`、1px 边 `#24FFFFFF`、阴影 blur 28 / 0.34、内容 padding `24`；淡入 140ms / 淡出 180ms；标题 22 SemiBold、正文 14、副标题 13、字段标签 13、校验 12 危险色；footer 右对齐按钮高 `34`、min width `86`、padding `18`、圆角 `8`（主按钮 accent / 次按钮卡面 / 危险按钮 `#D94343`）。
- 选择项（`DialogChoiceItemStyle`）是整块可点的卡片（圆角 10，选中 2px 描边 + 选中背景）；拖放区 `DialogDropZoneBorderStyle` min-height 148、padding 20、1px 虚线感边、拖入时换 hover 面 + 2px 边。
- 拖放：主窗口 `AllowDrop` + `MainWindow.xaml.cs` 的 PreviewDrag 事件；拖入时用**不自动消失的 FloatingMessage**显示提示（`FloatingMessageRequest.AutoHide=false`，由拖放生命周期清除），可作我们全屏 dropzone 的替代方案参考。
- Toast 只有 2.2s 自动隐藏、不带行动按钮；我们的 Toast/ConfirmDialog 方案更强，保留。

## 5. 优中取优：0.1.7 应该怎么做（可直接采纳）

1. **主题 token 契约「同 key 全量镜像」**：`[data-theme=light]` 必须把 `tokens.css` 里**每一个**颜色/表面/文字变量重新赋值，而不是只覆盖背景与文字；Light 用暖白纸张值（可参考其 `#EEEEF0` 页面底 / `#B3FFFFFF` 卡面），并逐项核对 4.5:1。
2. **强调色层只覆盖 accent 相关变量**：我们的 5 套强调色只改 `--accent/-hover/-press/-soft/-border`，不碰中性面；色值派生规则照它的 `hover=×0.92 / pressed=×0.84 / soft=α0.13 / border=α0.34` 生成，保证 6 套色相一致的观感。
3. **背景/氛围三档（无氛围/环境光/自定义图片）+ 独立强度滑杆**：对应 `html[data-wallpaper]` + `--wallpaper-dim` + 页面表面 alpha；不做 DWM acrylic，但保留「页面底色不透明度」概念（默认 85% 附近的玻璃感），并让「首页 dim=0、其他页 dim=0.35」的页面级差异生效（BlockHelm 的 `NonHomeDim=0.40` 可直接取 0.35–0.4）。
4. **页面框架统一四件套**：`PageHeader（标题 24/600 + 描述 13 + actions）+ 工具栏行 + 滚动列表（顶部 132 高度留白 + 底部 64 padding）+ 固定三态槽位`。列表滚动到头部下方时用 CSS `mask-image`（顶部 24–40px 渐隐）替代它的 `VerticalEdgeOpacityMask`/VisualBrush，成本 1/50、效果 90%。
5. **列表行统一解剖**：`[封面 40–44 圆角 6–8][名称 14/600 + badge][副标题 12 灰][trailing 元信息 → 悬停换操作按钮]`，行高 ≥52、整行可点、hover/选中/按压四态；实例行、版本行、备份行、模组行共用 `Row` variant，避免每页自己拼。
6. **下载页保留我们的 Tabs + Segmented，但借它的「选版本 → 配置 → 开始」两步**：第一步行内/卡片选版本，第二步在 InstallDock 前置一张「实例名 + 加载器卡（标题 16 + 说明 12 + 版本下拉）+ [开始下载]」，避免在列表行里塞太多字段；加载器卡片的「稳定/预览」tag 值得抄。
7. **资源详情按它的信息顺序重排我们的抽屉**：大图标/画廊 → 标题/作者/下载量 → 简介（2–4 行 + 展开）→ 标签 → **必需依赖 chips** → 目标实例选择 → 版本列表 → [安装]；「依赖 chips 可点开被依赖项目」是该做的细节。
8. **启动失败面板结构化**：固定「类别标题 + 原因句 + 证据摘录（mono，最多 6 行） + 建议动作（按优先级 2–4 条） + 相关文件/日志入口」；日志默认折叠，提供【打开日志目录】【复制诊断】【重试】；分类沿用其 6 类（Java 版本/缺依赖/版本冲突/缺文件/OOM/文件完整性），中文文案写死在我们前端映射里。
9. **启动中改为 Hero 原地状态 + 可取消，而不是全屏遮罩**：按钮位置原地变成「状态文案 13 + 220×5 进度 + 取消图标按钮 + 速度 11px」，成功后 1.5–2s 收成右下 GamePill；失败时才弹结构化对话框。这解决「启动一秒弹窗闪一下」的体验问题（我们的 §6.9 可调整为「可取消的启动浮层 + Hero 同步进度」，两者同源）。
10. **安装/下载任务三条行为**：完成保留 2s 后自动收起为成功 toast；取消立即从 dock 移除；关闭窗口时若有运行中任务要确认并等待（避免半成品）。任务卡片的字段顺序照抄：标题 15/600 → 阶段文案 12 → 速度 11 → 5px 进度 + 百分比（tabular）。
11. **弹窗尺寸与节奏规范化**：Dialog 宽档位（400/460/560/720 对应我们 sm/md/lg/xl）、内容 padding 24、标题 20–22/600、正文 14/13、footer 按钮 34 高/8 圆角右对齐；遮罩 `#99000000`；淡入 140ms / 淡出 180ms（我们的 `--dur-fast`/`--dur` 正好覆盖）。危险确认一律 danger 实心按钮 + 二次确认文案带对象名。
12. **设置行模板 + 条件展开**：行 = 标签 14 + 说明 12 灰 + 右侧控件固定 220（滑杆 162 + 数值 56）；只在相关模式显示的子项用 180ms 高度展开（图片设置/自定义色/独立内存）；分区导航用 220px sticky 栏，与我们的规格一致。
13. **骨架/空态/错误三态组件化**（强化而非照抄）：BlockHelm 只有「居中文字」，我们要 `Skeleton`（页面头、行、卡片三种形状）+ `EmptyState`（苦力怕插画 + 标题 + 说明 + 主/次按钮）+ `ErrorState`（原因 + 重试 + 日志入口）；三态槽位挂到每个列表容器的同一位置，禁止页面各自写「暂无数据」。
14. **图标体系命名**：采用它的「页面域/用途」命名（`general/general_search`、`instance_download_page/release`），映射到 lucide 图标组件封装 `<Icon name="..."/>`，避免页面里散落 lucide 直接 import；每页有固定图标域，减少风格漂移。
15. **动效数值对齐**：页切换 240ms/22px ease-out（可保留我们的淡入+8px，但 240ms 更稳）；导航展开 360ms；列表入场 330ms + 30ms 阶梯；弹窗 140/180ms；折叠 180ms；Toast 2s±；全部走 `--dur`/`--dur-slow` 变量并支持 reduced-motion。**不要**抄它的「列表逐项 8 遍 45ms 扫描动画」实现（WPF 性能补丁）。
16. **底部任务入口**：在我们 NavRail 的「下载」项上加「进行中任务数/脉冲点」，点开进资源中心并展开 InstallDock；状态栏可保留（BlockHelm 没有状态栏，但我们的常驻事实面板更适合 1240 宽窗口）。
17. **窗口几何**：保留 1240×800 / 最小 980×640；标题栏 44–48、caption 按钮 32×30、圆角窗口 8–10 均可取。它 1000×700 的默认值偏小，不采纳。

## 6. 不适用 / 不建议照搬

- **WPF 专属实现**：DWM Acrylic/Mica（`NativeBackdrop.cs`）、`Viewport3D` 皮肤/披风 3D 旋转木马、自研 Gaussian blur 像素 shader、`VisualBrush` 缩放模糊带、`WindowChrome` 自绘标题栏与 `Segoe MDL2` 字形图标、`Rect`/`DropShadowEffect` 阴影资源 —— Tauri/WebView 里全部用 CSS/skinview3d/lucide 替代。
- **过度特化/过度工程**：`ListPageFrame` 20+ 依赖属性与 132/148/172 三档手写 header 高度；`VirtualizedListItemStateBehavior`（30KB、逐项 8 遍动画扫描）；全部页面常驻实例化；`MainWindow.xaml` 1761 行、40 个内联 DialogHost；每个页面硬编码 `Margin="272,36,24,8"`。我们用一个 `PageHeader` + `sticky` + `App shell` 足够。
- **原始色命名与 Light 反相映射**：`Color.AFFFFFFF` 在 Light 里等于 `#AF000000`，语义和名字脱节；我们坚持语义 token 直接给值，Light 单独设计。
- **任意自定义强调色 hex**：缺对比度约束，容易把主按钮文字压到不可读；0.1.7 只做 5 套预设 + 默认绿。
- **空态只有居中文字**、加载失败只有「文字 + 刷新」：不要学，用我们的组件化三态。
- **设置自动保存（350ms 防抖）**：误触即写入、改坏下拉/内存值没有回退；保留我们的草稿 + sticky 保存条 + Ctrl+S。
- **资源中心列表行形式**：不适合 Modrinth 的图标/截图/摘要展示；保留卡片网格 + 详情抽屉，只借信息顺序。
- **皮肤 carousel（上一张/当前/下一张）**：多一次左右切换负担；我们的「一个大 3D 预览 + 4 列皮肤库」更直观。
- **多语言（4 个 resx，主 resx 约 1450 行）**：我们只做中文，不引入本地化框架；专有名词英文保留即可。
- **无状态栏**：BlockHelm 把状态都塞进 Hero/Toast；我们保留 28px 常驻事实面板（实例/环境/Java/内存/运行状态），这是 0.1.7 的差异化优势。

## 7. 关键文件索引

| 主题 | 文件 |
| --- | --- |
| 主题字典 | `<SRC>/Launcher.App/Resources/Themes/{Shared,Dark,Light}.xaml`、`Accents/*.xaml`、`Backgrounds/{Image,ImageBlur}.xaml` |
| 主题服务 | `<SRC>/Launcher.App/Services/Theming/{ThemeService,ThemeResourceLayerManager,LauncherBackgroundPresentationPolicy,CustomAccentResourceFactory}.cs`、`Services/Windowing/{NativeBackdrop,LauncherWindowBackdrop}.cs` |
| 样式 | `<SRC>/Launcher.App/Styles/ControlStyles*.xaml`（Buttons 830 行 / Dialogs 586 / Inputs 1012 / Lists 465 / Page 443 / Navigation 273 / Scroll 238 / Effects 185） |
| 外壳 | `<SRC>/Launcher.App/Views/Shell/MainWindow.xaml`(1761 行) + `ShellNavigationView.xaml`、`Services/Navigation/{PageTransitionService,NavigationMenuAnimationService}.cs` |
| 页面框架 | `<SRC>/Launcher.App/Controls/Lists/{ListPageFrame,ListPageItemButton}.xaml`、`Controls/Navigation/{SecondaryMenuFrame,SecondaryMenuOptionButton}.xaml` |
| 首页 | `<SRC>/Launcher.App/Views/Home/{HomePageView,HomeLaunchPanelView,HomeLaunchGameListView}.xaml`、`ViewModels/Home/HomePageViewModel*.cs` |
| 下载 | `<SRC>/Launcher.App/Views/Download/{DownloadPageView,DownloadVersionListView,DownloadInstanceOptionsView}.xaml`、`ViewModels/Download/*` |
| 资源 | `<SRC>/Launcher.App/Views/Resources/ResourcesModPageView.xaml`(52KB)、`ViewModels/Resources/*` |
| 实例 | `<SRC>/Launcher.App/Views/GameSettings/*.xaml`、`Controls/Settings/LaunchSettingsEditor.xaml` |
| 皮肤/账户 | `<SRC>/Launcher.App/Views/Account/AccountDetailsView.xaml`、`Dialogs/SkinManagerDialogView.xaml`、`Controls/Account/*` |
| 设置 | `<SRC>/Launcher.App/Views/Settings/*.xaml`、`ViewModels/Settings/*` |
| 失败诊断 | `<SRC>/Launcher.Application/Services/Launching/{LaunchFailureReport,LaunchFailureAnalysis,LaunchFailureKind,LaunchFailureCategory,LaunchFailureDetail,LaunchFailureEvidence,LaunchDiagnosticType}.cs`、`<SRC>/Launcher.Infrastructure/Minecraft/Launching/LaunchFailureAnalyzer*.cs`、`LaunchDiagnosticExportService*.cs` |
| 任务/进度 | `<SRC>/Launcher.App/ViewModels/Download/DownloadTasksPageViewModel.cs`、`Utilities/LauncherProgressTextFormatter.cs`、`Launcher.Domain/Models/*ProgressStages*` |
| 弹窗/Toast | `<SRC>/Launcher.App/Controls/Dialogs/DialogHost.xaml(.cs)`、`Controls/Common/FloatingMessage.xaml`、`Styles/ControlStyles.Dialogs.xaml` |

---

**一句话总结**：BlockHelm 值得学的是「**资源分层、页面框架、失败诊断、行级交互与数值纪律**」；不值得学的是「**WPF 特化实现、单一列表形式、弱空态、无草稿自动保存**」。0.1.7 用自己的卡片/抽屉/状态栏语言，把这些结构变成 token + 原语即可。
