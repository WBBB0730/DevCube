# 运行配置的参数统一写作 `${{名称}}`

命令型 **Run Configuration** 覆盖本机 shell、服务器 shell、SQL 与 Redis，早期数据源沿用 DataGrip 的 `${名称}` 会直接撞上 shell 与 PowerShell 的环境变量语法（如 `${HOME}`），`{{名称}}` 会撞上 Go 模板，`:名称` 会撞上 PostgreSQL 的 `::` 类型转换。因此三处统一只认 `${{名称}}`（合法 shell 命令、SQL 和 Redis 命令里都不会自然出现，外形贴近 GitHub Actions），填值后按原样文本替换、不自动加引号也不支持转义（真遇到要原样输出 `${{…}}` 的场景再考虑补转义）。
