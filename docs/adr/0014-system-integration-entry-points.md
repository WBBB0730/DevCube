# 系统集成走轻量官方入口，Windows 压缩用原生右键扩展

各平台系统集成入口坚持官方机制、按 **Release Edition** 分线且可干净移除：macOS 用 Finder「快速操作」而不是 FinderSync 扩展（Apple 明确其仅供同步类应用，在 iCloud 目录不显示且正式版/Beta 并装互抢）；Codex 桌面端只局部增删用户配置文件中的自家段落，不做硬编码名单的 Claude 桌面端；Windows 打开菜单走 HKCU 注册表命令动词、不做改写用户 PATH 的 CLI 安装。而 Windows 压缩入口需要多选时一次性拿到全部路径，普通命令动词会把多选拆成多次独立启动，因此单独编写极小的 x64 原生 COM 经典右键扩展 DLL 实现多选一次交付（不做 Windows 11 一级菜单，因稀疏包强制要求可信代码签名，且暂不覆盖 ARM64）。
