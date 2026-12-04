# WSL 项目经发行版内 Go 静态常驻小助手执行命令与监听

Windows 侧的文件监听对 `\\wsl.localhost` 路径不生效，Windows 版 git 隔着文件共享读仓库既慢又常误报属主和权限变化，而每次临时拉起 `wsl.exe` 延迟太高、杀 `wsl.exe` 又常留下发行版内的孤儿进程。因此我们随 Windows 安装包附带一个 Go 交叉编译的零依赖静态 Linux 小助手和 Linux 版 ripgrep，每个 WSL 2 发行版按需拉起一条常驻连接（直接从安装包目录执行，不往发行版里拷文件），由它负责发行版内的 git、rg、inotify 监听、探测脚本读取和结束运行会话进程组，而单个文件的读写预览仍走 Windows UNC 路径、终端 PTY 仍经 `wsl.exe`；代价是 Windows 构建引入 Go 工具链且仅支持开启 automount 的 Microsoft Store 版 WSL 2。
