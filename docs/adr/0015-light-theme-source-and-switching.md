# 主题靠 themeSource 与媒体查询切换，浅色直取 WebStorm 原件

为了对齐 WebStorm New UI 的浅色外观并避免人工目测取色误差，浅色配色直接从 WebStorm 安装包解出三份官方原件入库作为唯一依据（Git 图谱 12 色与浅色终端 ANSI 原值均照上游不做改动）。切换机制由主进程把 `nativeTheme.themeSource` 强制钉死为深色或浅色（不跟随系统），渲染层 CSS 只用 `@media (prefers-color-scheme: light)` 响应，不用 HTML 属性加内联引导脚本，因为严格的 CSP 禁止行内脚本而媒体查询能在首帧解析时就定音、天然零闪烁，原生菜单和对话框也能一并跟随。
