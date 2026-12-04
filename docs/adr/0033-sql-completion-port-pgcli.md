# SQL 补全移植 pgcli 系列，切词复用 lang-sql 语法树

`@codemirror/lang-sql` 自带的补全不分子句、不认别名和外键，而市面上的其他现成库要么缺 SQLite 支持、要么遇到写到一半的语句直接解析报错、要么体积动辄上十 MB。因此我们把成熟命令行客户端 pgcli（MySQL/MariaDB 参照 mycli，SQLite 参照 litecli）的上下文补全与语句切分逻辑移植到 TypeScript（并补上子查询作用域、按子句过滤关键字及按数据源落盘的词频排序），仅把底层切词换为适配编辑器现成的 `lang-sql` 语法树（确保高亮与补全对引号、注释、字符串的认法一致，并对 `lang-sql` 自身的 MySQL 注释缺陷打 `pnpm patch`）。代价是约五千行引擎代码与翻译过来的测试套须由项目长期维护，且 `lang-sql` 切词差异需在适配层兜底。
