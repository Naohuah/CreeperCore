# 苦力怕启动器 v0.2.0 · 介绍与发布文案

> 给 GitHub Release、社区发帖和日常分享用的备选文案，尽量平实直接，只写已经做好的功能。

## 一句话介绍

Windows 下的轻量便携 Minecraft 启动器：Rust 核心 + Tauri 2，单 exe 约 9 MB，支持 4 套简洁布局（含 430×580 桌面小窗）和崩溃自动归因。

## GitHub 仓库简介（About Description）

- 中文：`轻量的 Windows 便携 Minecraft 启动器（Rust + Tauri 2），支持多加载器、外置登录、口袋小窗与崩溃自动归因。`
- 英文：`Lightweight portable Minecraft launcher for Windows built with Rust and Tauri 2 — multi-loader, Authlib-Injector, compact mini-window, and crash root-cause diagnosis.`

## 社区发帖 / 简介参考

### B 站 / 贴吧 / 社区长一点的版本

> 自己业余时间用 Rust + Tauri 2 写的 Minecraft 启动器，刚整理到 v0.2.0。
>
> 当初想做的点挺简单：不想一打开启动器满屏广告、签到和乱七八糟的小组件，最好干干净净，平时还能缩成一个 430×580 的小窗挂在角落，点一下就能进游戏。
>
> 目前已经做完的几块功能：
> - 微软正版、外置皮肤站（支持 LittleSkin 等 Authlib-Injector）和离线都能用，令牌走 Windows 系统 DPAPI 加密存本地；
> - 原版 / Fabric / Quilt / Forge / NeoForge 安装、Modrinth 资源搜索、本地 `.mrpack` 整合包导入导出；
> - 崩溃自动归因：闪退后会自动翻这次的崩溃报告和 `hs_err`，识别缺 Java、内存不够、OptiFine 和 Sodium 冲突、缺前置模组、显卡驱动崩溃等 21 种常见情况，直接给一键修复按钮；
> - 托管 Java 一键下载、CAS 去重存档备份、多实例并发独立日志。
>
> 目前只做了 Windows 便携版（单个 exe 不到 10 MB），CurseForge 整合包还没支持，MIT 开源，有兴趣可以试试或者提 Issue。

### 简短分享（动态 / QQ 群）

> 苦力怕启动器 v0.2.0 发版了。Rust + Tauri 2 写的 Windows 便携版（约 9 MB），内置 4 套清爽主题和 430×580 小窗模式，新增外置皮肤站登录、`.mrpack` 导入导出和 21 类崩溃自动归因一键修复。MIT 开源，解压即用。
