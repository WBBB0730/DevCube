# 主进程读写用户文件一律用 original-fs

Electron 为了让应用直接读取打包后的 `app.asar`，在主进程与 worker 线程里魔改了默认的 `node:fs`：只要路径里碰到 `.asar`，就会把它当成虚拟归档钻进去，导致用户在 **Files Tab** 浏览构建目录或压缩含 `.asar` 文件的项目时直接错认类型甚至报错。因此主进程凡是访问用户磁盘文件一律改用 Electron 提供的原版 `original-fs`（仅读应用自身打包资源时继续用普通 `fs`），单测环境则映射回 `node:fs`。
