# 正式版与 Beta 双身份隔离、更新封闭且制品名不含空格

为了允许同一台机器同时安装正式版与 Beta 且互不污染数据，我们按 **Release Edition** 分配独立的应用 ID、图标与数据目录，并在应用内更新采纳候选前严格按当前身份过滤（正式只吃非 Pre-release，Beta 只吃 Pre-release），不用 electron-builder 默认的 `channel=beta`（它会把正式版混进 Beta 通道）。同时进 Release 和更新清单的文件名一律使用无空格的包名而非带空格的显示名，因为 GitHub Release 会把空格变成 `.` 而更新清单常写成 `-`，直接导致 Beta 更新下载 404。
