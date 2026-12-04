# 整份手写更新日志写进更新清单，随检查结果一并下发

应用内更新确认前需要展示「当前版本之后、到目标版本为止」所有版本的 **Changelog**，但 `electron-updater` 自带的多版本日志源（GitHub `releases.atom`）实测最多只返回最近 10 条且会混入另一发行线，另挂 Release 附件又会增加异步请求与失败状态。因此我们把仓库根手写的整份 `CHANGELOG.md` 写进更新清单的 `releaseNotes` 字段，检查到新版本时日志即刻随结果到达，由应用按正式版本号区间筛选展示；代价是更新清单会随历史版本缓慢变大，且打包时不得改用 `electron-builder --publish` 直接发布（否则会把整份日志当成单版 Release 正文）。
