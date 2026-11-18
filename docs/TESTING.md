# 测试与验证记录

> 环境：Windows 11 · Java 25（Mojang runtime epsilon）· Microsoft Edge WebView2
> 日期：2026-10-30 · Creeper Core v0.1.0

## 自动化

### Rust 引擎（42 tests）

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1
# 或
cargo test -p creeper-core
```

覆盖：

- 版本继承合并、`jar_id`、Fabric summary 解析
- `rules_allow` OS 规则
- Maven coords → path
- native artifact 架构过滤
- legacy native classifier 提取
- Java 版本解析与最低兼容选择
- Java offline UUID（对照 `OfflinePlayer:Notch`）
- 用户 JVM 参数字符串解析
- ZIP 路径安全
- 模组 Fabric 元数据与依赖
- 模组启用/禁用/回收
- 快照创建 / 列表 / 恢复 / 空快照拒绝
- 配置 BOM 加载与损坏自愈
- 崩溃签名（OOM、UnsupportedClassVersion、正常 OpenGL 启动不误判）

### 前端

```powershell
pnpm exec tsc --noEmit
pnpm exec vite build
```

Playwright UI 回归脚本（需要本地 Vite 运行在 `127.0.0.1:1420`）：

```powershell
pnpm dev
# 另一个终端
node scripts/capture.mjs
```

覆盖：

- 6 个页面渲染（启动 / 版本 / 下载 / 模组 / 备份 / 设置）
- 账户弹窗的打开与 Esc 关闭
- 运行检查面板与诊断条目
- 启动游戏 → 实时日志 → 停止 → 会话报告
- 下载页原版 / Fabric 切换与安装进度浮层
- 3D 皮肤预览默认待机、鼠标拖动旋转、本地 64×64 皮肤导入与按账户保存；离线启动时生成资源包并启用
- 侧栏账户卡与启动页当前版本卡显示玩家头像；无皮肤时回退到项目图标
- Microsoft 账户已登录时不再显示大号登录按钮；关闭登录窗口显示取消提示而不是红色错误
- 多账户：账户列表带头像/类型，详情显示 UUID 和复制按钮；头像旁的调色板打开皮肤与披风；删除账户清理本地皮肤/披风缓存
- 实例管理：版本页打开面板，概览显示目录/Java/内存/隔离；启动与内存页可保存该版本设置；存档页读取实例条目
- 下载取消：游戏下载启动后顶部显示进度条和“取消下载”，点击后任务消失；Modrinth 列表按钮改为“选择版本”，内容安装按钮在安装中变为“取消”
- 极简启动页：中央头像/启动按钮和底部“版本选择 / 版本设置”在 1000×640 下无滚动条；版本选择弹窗列出 5 个版本，版本设置打开实例面板
- 排版：正文字体 14px、行高 1.6，启动页标题 26px/600，版本表行 12.5px；1000×640 下无溢出
- 标题栏：背景为 `rgba(0,0,0,0)`、下边框 0px，版本号不再显示，与侧栏/页面背景连续
- 外观自定义：导入 Windows 壁纸后启动页进入 `has-background`，图片压缩保存在本机；强调色切换后 `--green` 实际变为 `#2f7fd1`，页面无横向溢出
- 皮肤与披风管理器：真实账户读取 9 个披风并标出当前披风；3D 预览加载皮肤和当前披风；支持上传皮肤、恢复默认和切换披风接口
- 皮肤库：在浏览器中导入 64×64 PNG 后自动出现在皮肤库，显示“皮肤库 1”，可预览、应用/上传和移除
- 下载页紧凑布局：游戏 / Mod / 整合包三标签、单行筛选面板、无大标题、1000×640 下无横向溢出
- 版本列表：44px 行高、正式版不重复类型标签、版本/日期/状态靠左成组、安装操作贴右
- Modrinth 模组：搜索、目标版本切换、加载更多、行内安装与错误态
- 中文简介：mock 翻译返回、英文回退、搜索刷新后翻译状态不串结果
- 模组版本选择：点击行打开详情、版本列表、正式/测试版标记、选定版本安装
- 模组详情外链：Modrinth / MC 百科 / 复制名称按钮；外链命令只允许 HTTPS 与白名单站点
- 前置资源：版本行可选中，选中版本有必需依赖时显示“前置资源”面板；项目名和图标通过 Modrinth `/projects?ids=` 批量读取
- 资源包 / 光影 / 数据包：六标签切换、目标版本选择、三分类搜索、安装结果条和“已安装”状态
- 模组页“下载新 Mod”：跳转到下载页并自动激活 Mod 标签，空状态入口同样可用
- 启动动画：启动中舞台、成功爆发、1.9 秒自动收起、成功通知、游戏悬浮条
- 启动后关闭启动器：确认不再执行 taskkill，游戏进程继续运行；默认不自动最小化
- 无默认账户：空配置无账户、旧 Miner 占位迁移、启动页“创建账户”入口；真实启动后配置为 `accounts=[]`、`activeAccountId=null`、`configVersion=2`
- 社区资源来源：真实 Tauri 中切到 MCIM 保存后 `communitySource=mcim`、下载页来源标记变为 `MCIM`；随后恢复为 official
- Modrinth 整合包：Fabric 基础版本选择、整合包列表与空状态
- 加载器切换：原版 / Fabric / Forge / NeoForge 四段切换
- 1000×640（默认尺寸）与 920×600（最小尺寸）下均无横向溢出
- 1320×840 浅色主题下的控制台错误与 pageerror 收集（结果：0）

### Microsoft 登录

- 真实 Client ID 的内嵌 Microsoft 登录窗口打开；
- OAuth 授权码 + PKCE，回调 `http://localhost` 在 WebView 内被拦截，不经过系统浏览器；
- 账户字段只保存 Minecraft accessToken、Microsoft refreshToken 和过期时间；
- 启动计划使用 `--userType msa` 与真实 Minecraft accessToken；
- 外置 authlib 登录与 authlib-injector 已移除，旧 authlib 账户由配置迁移清理。
- 真实账号授权后，Minecraft Services 以 `Invalid app registration` 拒绝未获 API 权限的 Azure 应用；启动器把这条 403 映射为可操作的申请提示，不写入账户。
- 离线皮肤资源包：26.3 的客户端 jar `version.json` 读出 `pack_format=97`；真实启动生成 60 KB 的 `CreeperCore Skin.zip`，写入 9 个默认皮肤纹理与旧版 Steve/Alex 路径，`options.txt` 变为 `resourcePacks:["vanilla","file/CreeperCore Skin.zip"]`。
- 窗口尺寸：从 26.3 `Main.class` 确认官方参数默认 854×480；旧配置 1280×720 一次性迁移为 854×480，自定义尺寸不被覆盖。
- 版本删除：用临时 `zz-delete-test` 版本真实调用 `delete_version`，版本目录被直接删除，源目录消失；不创建 `.creeper/trash`。
- 模组删除：真实删除 `.jar` 文件，不移动到启动器回收站；两处界面均无“回收站 / 清空回收站”入口。

完整 Xbox Live → XSTS → Minecraft Services 授权链仍需玩家用真实正版账号完成一次登录验证；如果 Azure 应用未通过 Minecraft API 权限审核，登录接口会返回 403。

### Modrinth

真实 API 测试：

```text
GET  /v2/search?query=sodium&facets=[mod,1.21.1,fabric]  → 47 results
GET  /v2/project/AANobbMI/version                        → Sodium 0.8.13
安装 → sodium-fabric-0.8.13+mc1.21.1.jar (1,574,609 bytes)
SHA-1 → 003c114c85ca88ef3362e018deb6aca0c682d6a1
```

依赖解析已实现（必需依赖、项目级依赖、循环去重、同名保护）；在本次网络下 Modrinth 的依赖版本接口曾出现超时，安装器会记录 warning 而不是让整个任务无限等待。

### 中文简介

MCIM 翻译接口实测：

```text
GET https://mod.mcimirror.top/translate/modrinth?project_id=P7dR8mSH
→ 轻量级且模块化的 API，为使用 Fabric 工具链的模组提供常见钩子...
```

- 前端在搜索结果返回后按 project ID 异步请求，最多 6 路并发；
- 后端按项目 ID 做进程内缓存；
- 接口超时或失败时保留 Modrinth 英文原文；
- 标题不走翻译，因为 Modrinth API 没有标题本地化字段。

真实 Tauri invoke 验证：

```text
translate_modrinth_summaries(["P7dR8mSH", "AANobbMI"])
P7dR8mSH → 轻量级且模块化的API，为使用Fabric工具链的模组提供了常见的钩子功能和互操作性措施。
AANobbMI → 一个高性能的 Minecraft 渲染引擎替代品，可大幅提升帧率并减少微卡顿。
```

### Forge / NeoForge

- Forge 版本列表：`bmclapi2.bangbang93.com/forge/minecraft/1.21.1`，69 个版本
- Forge installer：BMCLAPI 下载接口，9,089,841 bytes
- NeoForge 版本元数据：1,853 个版本；`21.1.265` / `26.2.0.93` 可见
- NeoForge installer：BMCLAPI Maven，6,992,412 bytes
- NeoForge `--installClient` 临时目录测试：写出 `versions/neoforge-21.1.265/neoforge-21.1.265.json`，随后访问 `maven.neoforged.net` 下载库时网络超时
- 单元测试：版本排序、NeoForge 前缀映射、XML 版本解析
- 当前环境未完成一次从 installer 到可启动 Forge/NeoForge 版本的完整安装

### Modrinth 整合包

真实 API / CDN 测试：

```text
项目：Fabulously Optimized (1KVo5zza)
版本：6.5.0 for 1.21.1
文件：Fabulously.Optimized-v6.5.0.mrpack (177,589 bytes)
索引解析：通过
独立版本：pack-fabulously-optimized 创建成功
首个文件：BetterGrassify-1.8.6+fabric.1.21.1.jar (87,323 bytes) 落盘
整包：CDN 在后续文件长时间停滞，测试中止
```

解析器、ZIP 路径穿越防护和 31 项 Rust 测试通过；完整整包安装仍需要稳定网络环境复核。

### Tauri 壳层

```powershell
cargo check -p creeper-core-launcher
```

已通过。真实 `tauri dev` 窗口验证过：

- 启动时加载测试游戏目录；
- 自动选择 Java 25；
- 点击“启动游戏”；
- 流式显示 Java 输出；
- 强制结束外部进程后收到 `game-exit` 并打开诊断面板。

## 真实 Minecraft 验证

### 安装 26.2

```text
installed 26.2 · 5147 files · 582 MB · 60.7s
```

随后 `creeper-cli diagnose` 得分 100：

- 131 个运行库存在；
- 5,057 个资源对象存在；
- Java 25 就绪；
- 内存分配安全。

### 启动 26.2

使用 Java 25 与离线档案 `Miner`：

```text
Setting user: Miner
Backend library: LWJGL version 3.4.1+2
Using graphics backend OpenGL, using drivers: 3.3.0 NVIDIA 621.01
Using graphics device: NVIDIA GeForce RTX 3050 Ti Laptop GPU/PCIe/SSE2
Sound engine started
```

关键结论：版本解析、classpath、native 处理、resources、离线参数、无 shell spawn 均可用。

离线登录会在日志里出现：

```text
Failed to fetch user properties
Couldn't look up profile properties
```

这是离线档案没有 Mojang session 的预期现象，不影响单人游戏与主菜单加载。README 已明确 M0 只支持离线身份。

### Fabric

```text
installed fabric-loader-0.20.1-26.2
[main/INFO]: Loading Minecraft 26.2 with Fabric Loader 0.20.1
[main/INFO]: Loading 4 mods:
    - fabricloader 0.20.1
```

当官方 Fabric meta 超时，自动回退 BMCLAPI 成功；Fabric Maven 使用镜像下载成功。Fabric 版本同样通过 `creeper-cli run` 启动到资源加载完成。

## 真实 Tauri 窗口

- 窗口启动成功，浅色自定义标题栏与无边框窗口正常工作。
- 默认窗口为 1000×640，最小 920×600；在真实 WebView 中读取 `window.innerWidth / innerHeight` 得到 `1000 / 640`。
- 启动页读取真实测试目录 `26.2`，显示版本、加载器、Java 25 与内存。
- 真实 WebView 中 3D 皮肤 canvas 正常挂载；默认保持待机，拖动可改变视角。
- Creeper Sense 通过“运行检查”面板打开，诊断项和分数正常显示。
- 使用新启动页实际点击“启动游戏”，观察到 log4j XML 流被清理成 `[Render thread/INFO] ...`，并在 90 秒内出现 `Sound engine started`；随后从运行面板停止游戏，收到会话报告。

![默认窗口内容区 1000×640 的界面预览](screenshots/launch-1000.png)
- 通过外部结束 Java 进程测试 `game-exit` 路径。

> 注意：一次外部强杀曾被旧版分析器误判为“图形上下文初始化失败”，因为旧逻辑匹配了正常启动日志里的 `OpenGL`。该 bug 已修复并添加回归测试（`normal_opengl_startup_is_not_a_graphics_crash`）。UI 预览图里的崩溃报告来自 mock 流程；真实窗口的日志流、启动与退出事件已经验证。

## 发布产物

- 便携版：`release/CreeperCore.exe`（8.50 MB，SHA-256 `627FD3B9B7065D71574C124C4509A0D63E329214143C72937E509ACA9EB8763E`，已在真实 Tauri 窗口中完成启动 / 停止流程；exe 内嵌图标已通过 `ExtractAssociatedIcon` 复核，与 `icons/32x32.png` 一致）。
- 嵌套依赖：D 盘真实实例 12 个模组，修复前 Fabric API/Sodium/Xaero 被误报缺少依赖；修复后模组页无依赖告警，React root 保持存在，无 pageerror。
- 全窗背景：设置壁纸后启动页 `.app` 带 `has-wallpaper`，标题/导航颜色变白，启动页本身透明；侧栏底部 `sidebar-bottom` 分隔线改为半透明白，无滚动条。
- 正版皮肤：真实游戏命令行确认缺少 `--userType msa`；26.3 版本 JSON 不包含该参数。启动参数已显式追加 `--userType msa`，离线账户追加 `--userType legacy`。
- 启动完成：真实启动 26.3 Fabric（加载 Iris/光影/12 个模组，约 55 秒）时，窗口出现前一直显示“等待游戏窗口”，窗口出现后才进入成功并自动收起；启动命令同时确认带 `--userType msa`。
- PCL 风格启动卡：宽度 420px，显示当前步骤/登录方式/启动进度三行，进度条 24% 起随真实日志里程碑推进，底部“取消启动”整行；浏览器预览无 pageerror。
- Mod 选择版本：在 D 盘真实账户/版本上打开下载页 Mod 标签，20 个“选择版本”按钮，点击后版本弹窗出现、无 pageerror/console error、React root 保持存在。
- 嵌套依赖：Fabric API 的 44 个嵌套模块、Sodium 的 9 个、Xaero 的 `xaerolib` 都来自 `META-INF/jars/`；扫描器加入嵌套 JAR 后，Rust 测试 43 项通过。
- 页面崩溃：`CreeperCore.exe` 曾出现整个 WebView 只剩底色的情况；新构建加入页面/根级 ErrorBoundary 与 Rust `panic.log`，在 D 盘真实数据上连续切换启动/版本/下载/模组/设置页面，root 始终存在、无 panic 日志。
- React #310：`ModDetailDialog` 的 `useAppStore` 曾位于 `if (!hit) return null` 之后；点击 Mod 的“选择版本”会触发 Hook 数量变化。修复后在浏览器预览打开版本弹窗，modal 出现、无 pageerror/console error。
- XSTS 网络：本机 `login.microsoftonline.com` 返回 200、`api.minecraftservices.com` 返回 401，而 `xsts.auth.xboxlive.com` 多次测试中偶发连接超时；启动器对 XSTS 增加 3 次重试（每次 10 秒），并在最终失败时提示检查代理/VPN 和重启启动器。
- 关闭启动器不结束游戏：真实启动 26.3（Java PID 46220）后点击窗口关闭，启动器进程退出，Java 进程继续运行；随后手动结束测试游戏。
- NSIS 安装包：Tauri 打包需要从 GitHub 拉取 NSIS 发行版与插件。当前网络的 GitHub 直连超时，安装包未生成；便携版不受影响，且 `scripts/build.ps1 -Bundle` 在网络允许时可重试。

## 手工验收清单

建议每次发布前执行：

- [ ] 首次启动：没有配置时能创建默认目录与档案
- [ ] 官方清单可加载（网络不通时有错误态）
- [ ] 全新安装一个正式版（含全部 assets）
- [ ] 安装完成后诊断 100 分
- [ ] 启动进入主菜单，停止游戏后报告可打开日志
- [ ] Fabric 安装，版本列表出现 `fabric-loader-*`
- [ ] 将一个可用的 Fabric 模组放入 mods，元数据与启用/禁用正确
- [ ] 创建一个存档，创建快照，删除存档，恢复后实际回滚
- [ ] 恢复时自动出现“恢复前自动快照”
- [ ] 更改游戏目录，版本列表重新扫描
- [ ] 关闭启动器时不存在孤儿 `java.exe`
- [ ] 窗口最小化、最大化、关闭、拖拽正常
- [ ] 配置文件中写入 BOM 或损坏 JSON，启动器仍能启动并留下备份

## 已知限制

见 [README · 已知限制](../README.md#已知限制) 与 [ROADMAP](ROADMAP.md)。

## 可复现性说明

真实游戏文件位于本机 `.minecraft`，**不会提交**到源码仓库：

- 体积大；
- 受 Mojang 分发条款约束；
- 每位用户的版本与网络不同。

仓库提供完整安装器与 CLI，而不是分发客户端。
