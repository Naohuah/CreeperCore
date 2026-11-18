# 隐私说明

Creeper Core 是一个本地优先的桌面启动器。默认情况下，启动器不会把账户、存档、日志或使用数据上传给项目维护者。

## 启动器保存什么

便携模式下数据位于 `CreeperCore.exe` 旁边：

```text
CreeperCore/
  config.json        账户、设置、版本选择
  logs/              本地运行日志
```

账号令牌只保存在本机配置中。自定义壁纸会压缩后保存在本机，不会上传。

## 网络请求

启动器会根据你的操作访问：

- Mojang / BMCLAPI：版本清单与游戏文件
- Modrinth / MCIM：模组、整合包、资源包、光影的搜索与元数据
- Microsoft 登录服务：仅在用户主动登录时访问

这些请求受对应服务自身的隐私政策约束。

## 删除数据

退出启动器后删除 `CreeperCore/config.json`、`CreeperCore/logs/` 和 `CreeperCore/EBWebView/` 即可清除本地启动器数据。游戏目录与你创建的存档不会被自动删除。
