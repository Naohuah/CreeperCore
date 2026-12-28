# 隐私说明

Creeper Core 是一个本地运行的桌面启动器，没有内置埋点、遥测或后台账号同步。所有配置、账号令牌、皮肤和日志默认都只存在你自己电脑上。

## 本地保存了哪些文件

默认便携模式下，数据放在 `CreeperCore.exe` 同级目录：

```text
CreeperCore/
  config.json        账户信息、启动器设置、实例偏好（令牌经 Windows DPAPI 加密）
  window.json        正常窗口与小窗尺寸记忆
  wallpaper.*        自定义本地壁纸（压缩后仅存本机）
  EBWebView/         WebView2 运行缓存
.minecraft/
  .creeper/          运行日志、CAS 快照备份、托管 Java 运行时、authlib-injector 缓存
```

- **凭据保护**：在 Windows 上，Microsoft 正版令牌与外置皮肤站（Yggdrasil）令牌在落盘前全部通过系统 DPAPI（`CryptProtectData`）绑定当前 Windows 用户加密；如果系统加密调用失败，启动器会直接报错，不会静默回落明文。
- **密码不落盘**：外置登录时输入的密码只用于向你填写的皮肤站换取令牌，不会写入任何配置文件或日志。
- **诊断包脱敏**：手动导出诊断报告时，会自动剔除所有令牌字段，且不会自动上传。

## 会发起哪些网络请求

只有在你主动触发对应功能时，启动器才会联网：

- **Mojang / BMCLAPI**：拉取游戏版本清单、运行库、资源文件、加载器元数据与 `authlib-injector`
- **Modrinth / MCIM**：搜索和下载模组、整合包、资源包、光影、数据包
- **Microsoft / Xbox Live / Minecraft Services**：仅在使用微软正版登录或同步正版皮肤/披风时
- **你填写的外置皮肤站（如 LittleSkin / Blessing Skin）**：仅在添加或刷新外置登录账户时
- **Eclipse Adoptium**：仅在点击“一键安装托管 Java”时下载对应便携版 JDK
- **GitHub Releases API**：仅在「设置 → 账户与关于」主动点击“检查更新”时

## 彻底清除数据

关闭启动器后，删掉 `CreeperCore/` 目录即可清掉全部启动器配置与缓存；`.minecraft/` 里的游戏版本与存档不会被自动删除，按需自行清理即可。
