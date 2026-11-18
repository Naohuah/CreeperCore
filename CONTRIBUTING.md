# 参与开发

感谢你愿意参与 Creeper Core。

## 环境

- Windows 10 1809+ / Windows 11
- Node.js 20+、pnpm 10+
- Rust 1.90+（MSVC toolchain）
- Visual Studio 2022 Build Tools（C++）
- WebView2 Runtime

```powershell
pnpm install
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/dev.ps1
```

## 结构

```text
core/        Rust 引擎：版本、下载、启动、模组、备份、MSA
src-tauri/   Tauri 命令、窗口、系统集成
src/         React 界面、bridge、mock 预览
docs/        架构、设计、路线图、第三方说明
```

提交前请至少运行：

```powershell
pnpm build
cargo check --workspace
```

请保持改动聚焦，避免把构建产物、截图、账号数据或本机路径提交到仓库。
