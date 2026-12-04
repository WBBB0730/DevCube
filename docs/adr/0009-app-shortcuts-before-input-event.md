# 应用快捷键由主进程拦截，按平台严格匹配修饰键与文案

应用导航类快捷键（切项目、切 Tab、聚焦筛选等）在主进程窗口输入拦截阶段处理并下发，从而优先于页面、终端和 Chromium 默认行为，同时不用 `globalShortcut` 以免在后台抢占其他应用快捷键。修饰键按平台严格匹配（macOS 只认 `⌘`，Windows / Linux 只认 `Ctrl`），避免把 macOS 下 shell 的 `⌃T`、`⌃W`、`⌃F` 误当成应用键抢走；Windows / Linux 焦点在终端时仅把 `Ctrl+E` 让给 shell，而 `Ctrl+W` / `Ctrl+T` 仍保留给 Tab 操作，界面文案统一按 VS Code 的 UILabel 顺序与符号规则生成。
