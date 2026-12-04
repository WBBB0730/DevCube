# PDF 预览用 PDF.js 官方 viewer 组件，不用 Chromium 内置阅读器

用 `<iframe>` 嵌入 Chromium 自带 PDF 阅读器虽然零依赖，但要为整窗打开插件模式，工具栏无法换肤，查找和快捷键也落进 iframe 孤岛里，无法与看图手感和主题统一；而 `EmbedPDF` 读不到系统字体，未内嵌字体的中文会显示空白。因此采用 `pdfjs-dist` 的官方 viewer 组件层（`legacy` 构建兼容当前 Electron 的 Chromium），字体表和解码器随应用打包经自定义协议按需加载；代价是 PDF.js 每页首次渲染后缩放不会重解原图（单张大图须设 8 MP 上限防卡死），且需跟踪上游大版本接口变动。
