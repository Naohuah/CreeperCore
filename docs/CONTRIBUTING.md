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
core/        Rust 启动核心（版本、下载、加载器、Java、登录、模组、备份、整合包、崩溃归因）
src-tauri/   Tauri 桌面壳、窗口、并发进程与 IPC 命令
src/         React 界面、bridge、mock 预览
docs/        隐私、安全、第三方说明与 v0.2.0 截图
```

提交前请运行：

```powershell
cargo clippy --workspace --all-targets -- -D warnings
cargo test --workspace
pnpm test
pnpm build
pnpm test:e2e
```

请保持改动聚焦，避免把构建产物、截图、账号数据或本机路径提交到仓库。
