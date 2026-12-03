# QA / 截图脚本

前置：`pnpm install`，本地 dev server 运行在 `http://127.0.0.1:1420`（`pnpm dev`），Chromium 路径默认 `C:\Users\54428\AppData\Local\ms-playwright\chromium-1254\chrome-win64\chrome.exe`（可用环境变量 `CHROMIUM_PATH` 覆盖）。

| 脚本 | 用途 |
| --- | --- |
| `node scripts/qa/shot.mjs` | 多路由 / 多分辨率 / 明暗主题截图，输出到 `shots/`；支持 `ROUTES=home,instances SHOT_WIDTH=1024 SHOT_HEIGHT=640 OUT_DIR=shots/1024` |
| `node scripts/qa/audit.mjs` | 1280/1000/960/880 横向溢出、无名称按钮、过小字体、标题截断审计 |
| `node scripts/qa/audit-expanded.mjs` | 侧栏强制展开时的横向溢出审计（1000/960/880） |
| `node scripts/qa/screenshots.mjs` | 生成 `docs/screenshots/0.1.7-*.png` 文档截图（默认晨光 + 深林） |
| `node scripts/qa/flow.mjs` | 启动确认 → 浮层 → 成功 → GamePill → 命令面板 → 明暗 → 停止 |
| `node scripts/qa/verify.mjs` / `verify-launch.mjs` | 交互与启动链路补充验证 |
| `node scripts/qa/actions-install.mjs` / `actions-account.mjs` | 安装、账户、设置保存等动作回归 |
| `node scripts/qa/dialogs.mjs` | 实例抽屉、资源详情、模组详情、备份、账户弹窗 |

截图/临时产物输出到 `shots/`（已 gitignore），不要提交。
