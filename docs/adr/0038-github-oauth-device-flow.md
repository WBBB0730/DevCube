# GitHub 集成用自有 OAuth App 走设备授权流程

**Git Tab** 查提交 **Check**、列仓库与新建仓库都需要调用 GitHub API，但桌面应用不该自建中转服务器保存 OAuth client secret，也不能假定普通用户装了 `gh` CLI 或愿意手配个人令牌；而 GitHub App 要求用户和组织管理员额外安装授权、流程过长。因此我们登记自有 GitHub OAuth App 并走无需密钥的设备授权流程（申请 `repo` 与 `read:org` 权限），凭证用系统钥匙串加密存本地且不下发渲染层；代价是只能申请权限较宽的 `repo`、不支持 GitHub Enterprise 与非 github.com 托管，且在无可用钥匙串的 Linux 环境下无法登录。
