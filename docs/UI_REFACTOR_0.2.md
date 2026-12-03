> 历史文档：这是 0.2.0 的 UI 重构计划。0.2.0 已发布但未达到可用标准，其界面已被 0.1.7 全量重建取代；当前设计契约见 [REBUILD_0.1.7.md](REBUILD_0.1.7.md) 与 [DESIGN.md](DESIGN.md)。本文仅作历史记录保留。

# Creeper Core 0.2.0 UI 重构基线

## 为什么 0.1.6 继续打补丁是错的

审计结果：

- 样式总量：12,224 行
- CSS 规则：2,245 条
- `!important`：47 处
- 已删除功能留下的选择器引用：809 处
- 主要页面组件：300–630 行
- 没有独立的设计 token / UI primitive 层，页面靠 `refresh.css` 覆盖旧规则

这不是“再换一套配色”能解决的问题。

## 参考项目做对了什么

### BlockHelm

- XAML 按控件类型拆分：Buttons、Inputs、Lists、Navigation、Dialogs
- 页面使用统一的 ListPageFrame / SecondaryMenuFrame
- 下载页是“二级导航 + 列表页”，不是一页里堆两层工具栏
- 皮肤管理以 4 列全身皮肤卡片库为核心
- Light / Dark / Accent 是独立资源

### Axolotl

- 首页是 Widget 网格，支持增删、拖动、调整尺寸
- 组件和页面走统一 surface token，不依赖背景暗化
- 资源中心使用筛选 + 卡片 + 详情层
- 主题通过 `--surface-*`、透明度、radius、divider 等 token 统一驱动
- 组件边界清楚，页面不是靠覆盖样式维持

## 0.2.0 重构原则

1. 删除旧样式，不再新增覆盖层
2. 先建 token，再建 primitive，最后写页面
3. 页面只允许使用 primitive，不直接堆临时 class
4. 背景、卡片、控件必须各自有独立表面，不依赖调暗壁纸
5. 首页使用网格 Widget，位置和尺寸都持久化
6. 资源页统一为筛选栏 + 卡片网格
7. 皮肤是独立页面，以皮肤库为核心
8. 每完成一页删除对应旧 CSS，不保留双轨

## 阶段

### Phase 1 — 地基清理（进行中）

- 删除失效主题 CSS
- 建立 token：颜色、表面、间距、字号、圆角、阴影
- 建立 primitive：PageShell、PageHeader、Toolbar、Card、Button、Tabs、EmptyState、Dialog
- 当前 CSS：12,224 → 9,488 行

### Phase 1.5 — Downloads（已完成）

- 新增 `cc-*` token / primitive 层
- 下载页改用 CCPageHeader / CCTabs / CCSegmented / CCButton / CCBadge
- 版本列表改为资源卡片
- 旧页面样式尚未删除

### Phase 2 — Shell（已完成）

- Titlebar / Sidebar / Main
- 侧栏收起、主题色、表面系统
- 删除 base.css 中遗留的旧壳层规则

### Phase 3 — Home（已完成，简化为单中心启动页）

- 网格 Widget 首页
- 拖动、尺寸、增删、保存
- 替换绝对定位自由画布

### Phase 4 — Resource Center（进行中：下载 + 本地模组已完成）

- 游戏下载
- Mod / 整合包 / 资源包 / 光影 / 数据包
- 筛选栏 + 卡片 + 详情

### Phase 5 — Library（版本 / 备份已完成）

- 版本、备份、皮肤库
- 皮肤以全身卡片为主

### Phase 6 — Settings（已完成）

- 设置页使用新页头、分区导航、设置卡与保存栏
- 皮肤页使用新壳层和双工作面

### Phase 7 — Resource browsers（已完成）

- token 驱动的设置页
- 删除最后一层旧页面 CSS

## 验收

- 不残留 `is-minimal`、`is-tiles`、`cover-wall`、`tile-*`、`theme-option`
- 页面不再依赖 `refresh.css` 叠加修复
- 全页面 1280 / 960 / 787 三档截图回归
- `tsc`、Vite、Tauri release、Rust tests 通过