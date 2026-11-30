# DevCube

一个以项目为维度的通用运行器：在单个面板里聚合多个项目，浏览并运行它们的命令、查看输出。它把 WebStorm 右上角的"运行配置 + 运行按钮 + 控制台"从"一窗口一项目"搬到"单面板、多项目并列"的桌面工具里。

## Language

**Project（项目）**：被登记进运行器的一个本地文件夹，是聚合面板里的一个顶层条目，拥有属于自己的 Discovered Script 与 Run Configuration。
_Avoid_: Workspace, Repo, Folder

**WSL Project（WSL 项目）**：文件夹位于 Windows 上某个 WSL 发行版里的 **Project**，按路径认出，不是另一种条目。它的 **Terminal**、**Run Session**、**Git Tab**、**Content Search**、**Discovered Script** 与变化跟进都在该发行版里进行。
_Avoid_: 远程项目, Linux 项目, WSL 服务器

**Pin（置顶）**：附着在 **Project**、**Server** 或 **Data Source** 上的持久布尔标记，三者规则相同（下文以 Project 为例）。已置顶的 Project 在左树中整段排在未置顶的 Project 之上（组内仍服从当前排序）。
_Avoid_: Favorite, Star, 收藏, Bookmark

**Discovered Script（探测脚本）**：从 Project 实时派生的只读候补——尚未被选中或运行过；被选中或运行一次即"晋升"为 Run Configuration，并从候补区消失。来源有两类：**清单脚本**（如 `package.json` 的 `scripts`，随清单增删）与**约定命令**（按清单所在目录的指纹给出的常用命令，随指纹有无出现/消失）。清单可以在项目根，也可以在项目的子目录里，子目录里的就在那个子目录里运行。候补菜单里两类用小标题隔开，仍是同一种 Discovered Script。
_Avoid_: Task, NPM task, Script（裸用）, 可运行项, Convention Runnable, 约定候补

**Run Configuration（运行配置）**：用户"拥有"的、已保存的可运行配置，分两种：

- **引用型（Referenced）**：由 Discovered Script 首次选中或运行"晋升"而来，纯粹引用其来源（清单脚本名或约定项），运行时按来源解析命令、随来源同步。**完全不可自定义**——没有自定义命令 / cwd / 环境变量，只能运行、停止、重跑、删除。来源消失时**直接删除**（不存在用户手工内容会丢失）。
- **命令型（Command）**：用户拥有的一条独立命令（**Project**、**Server** 上为命令行 + 工作目录 + 环境变量），完全可自定义、独立持久化、不随任何 script 变化、也不会被自动删除。要给某个 script 加环境变量 / 改 cwd / 改命令，就新建一条命令型配置——它不引用、也不同步任何 script。命令型可以属于 **Project**（在本机执行）、**Server**（在服务器上执行，工作目录是服务器上的目录），或 **Data Source**（内容是一段 SQL，Redis 为几行命令，在它的某个库上执行）。命令型配置里都可以留参数，每次运行前填值。

_Avoid_: Task, Profile, Preset

**Run Session（运行会话）**：某条 Run Configuration 的一次"活的执行"，拥有自己的进程（**Data Source** 上的配置为一条到数据库的连接）、输出（**Data Source** 上的配置为这次执行的结果）、状态（运行中 / 已退出 / 失败）与控制（停止、重跑）。一条配置**单实例**：同时最多只有一个活跃的 Run Session；对运行中的配置再次"运行"即"重新运行"（先停旧进程再起新的）。
_Avoid_: Run, Process, Instance, Job

**Terminal（终端）**：项目下的一个自由交互 shell 会话，cwd 默认项目根（也可在项目内某目录起，该目录不持久化），**不绑定任何 Run Configuration / Discovered Script**。壳（身份、名字、顺序）可跨重启恢复，**进程与输出不持久化**；shell 结束即关闭对应 Tab。一个项目可同时拥有任意多个 Terminal。
_Avoid_: Shell（裸用）, 控制台

**Server（服务器）**：被登记进 DevCube 的一台远程主机，是左树里与 **Project** 并列的顶层条目；它要么引用 `~/.ssh/config` 里的一个主机，要么是手填的地址、用户与端口。它恒有一个 **Status Tab** 与一个 **Files Tab**，拥有 0..N 个 **SSH Terminal** 与 0..N 条命令型 **Run Configuration**（在服务器上执行），没有 **Git Tab**，也没有 **Discovered Script**。
_Avoid_: Host, 主机, 远程, Site, 站点, 会话

**SSH Terminal（SSH 终端）**：连到某台 **Server** 的交互终端，可以开在该 Server 下，也可以开在某个 **Project** 下；可在服务器上某目录起（该目录不持久化）。与 **Terminal** 不同：连接断开后 Tab 保留、可原地重连；跨重启只恢复壳，不自动连接。
_Avoid_: 远程终端, SSH 会话, Shell（裸用）

**Git Tab（Git 标签页）**：项目的 Git 图谱视图——展示项目里选中的那个 **Repository** 的提交历史图、引用与详情，并可从中执行 git 操作。每项目**恒有一个**，常驻、不可关闭，是非会话 Tab（无进程、无输出流）。项目里一个仓库都没有时提供初始化入口；仓库状态随文件系统变化自动跟进。
_Avoid_: Git 面板, 图谱 Tab, 仓库视图

**Repository（仓库）**：一个 git 仓库，是 **Git Tab** 一次显示的对象。一个 **Project** 的仓库有两种：项目自己所在的那个（项目可能只是它的一个子目录），和项目里的**嵌套仓库**（含子模块）。项目目录被上层仓库忽略时，那个上层仓库不算它的。
_Avoid_: Repo（裸用）, 版本库, VCS 根, 子仓库

**Files Tab（文件标签页）**：**Project** 或 **Server** 的文件浏览与编辑视图：展示根下的**全部**条目（不按 `.gitignore` 等忽略规则过滤），按文件类型在正文区编辑或内嵌预览（SQLite 文件内嵌 **Data Source Tab** 的视图，它不因此成为 **Data Source**），正文区默认同一时刻**至多打开一个条目**，偏好开着时为若干 **Editor Tab**、可左右分两栏。支持新建、重命名、删除、移动与复制（Server 的不复制），可多选。每个 Project 与 Server **恒有一个**，常驻、不可关闭，是非会话 Tab（与 **Git Tab** 同类）。Project 的随磁盘变化自动跟进、删除进回收站；Server 的从 `/` 起，能在本机与服务器之间上传下载，编辑后手动保存，不自动跟进服务器上的变化，删除即不可恢复。
_Avoid_: Code Tab, 文件面板, Workspace, 远程文件 Tab, SFTP 面板

**Editor Tab（编辑器标签页）**：**Files Tab** 或 **Preview Window** 正文区里代表一个打开的文件的标签。正文区可左右分成两栏，每栏一排，其中至多一个是**临时**的（下一次打开会替换它，改过内容或双击即固定）。它不是项目 Tab 栏上的 Tab，关掉它不影响 Files Tab；偏好「启用编辑器标签页」关着时每个面板只有一个，且不显示。
_Avoid_: 文件 Tab, 内层 Tab, 子 Tab, 预览 Tab（指临时的那个时）, Document Tab

**Status Tab（状态标签页）**：服务器的运行状态视图——连上后定时显示该 **Server** 的 CPU、内存、网络、硬盘、进程与基本系统信息。每台服务器**恒有一个**，常驻、不可关闭，是非会话 Tab（与 **Git Tab** 同类），背后那条状态连接不是 **SSH Terminal**。只支持 Linux 服务器。
_Avoid_: 仪表盘, Dashboard, 监控面板, 概览

**Data Source（数据源）**：被登记进 DevCube 的一个数据库连接（类型、地址与账号，或一个本机 SQLite 文件），是左树里与 **Project**、**Server** 并列的顶层条目；一个 Data Source 下可以有多个库。
_Avoid_: 数据库（指条目时）, 数据库连接, 连接（裸用）, Connection, DB

**Data Source Tab（数据源标签页）**：查看与查询一个 **Data Source** 的视图，由目录（Redis 为按 `:` 分组的键）、「当前对象」（Redis 为「当前键」）与「控制台」组成。它可以开在该 Data Source 下，也可以开在某个 **Project** 下。
_Avoid_: 数据库 Tab, 查询 Tab, 数据库视图, SQL 编辑器

**Console Context（控制台上下文）**：一个 **Data Source Tab** 的控制台眼下在哪个库上执行，以服务器上的实际状态为准：PostgreSQL 为库与 search_path（决定不写前缀的表落在哪个模式），MySQL / MariaDB 为所在的库（`USE` 选的那个），Redis 为库编号；SQLite 没有。
_Avoid_: 当前库（裸用）, 会话库, 选中的库, Current schema

**Content Search（内容搜索）**：在当前 **Project** 内按文本搜索文件内容的浮层面板；确认命中后经 **Files Tab** 打开并定位到行。
_Avoid_: 全文搜索, 全局搜索, Find in Files

**未提交更改行（未提交更改）**：Git 图谱最上方一条合成的虚拟行，代表工作区相对 HEAD 的改动（HEAD 未出生的空仓库相对空树；仅有改动时才出现）。HEAD 未出生时它不锚定任何提交，承担首次提交的入口。选中它，其详情面板即该项目的**提交入口**：按「已暂存 / 未暂存」两段管理文件并从中提交。
_Avoid_: 工作区行, WIP 行, 暂存行

**Check（检查）**：GitHub 上附着在某个提交上的一项自动化结果：Actions 工作流里的一个作业，或其他服务报回 GitHub 的检查、提交状态。一个提交的全部 Check 汇总成一个结果（通过 / 失败 / 进行中），显示在 **Git Tab** 的图谱行上。
_Avoid_: CI 状态, 构建状态, Workflow 状态, Action（指结果时）, 流水线

**Worktree（工作树）**：同一仓库在磁盘上的另一份检出——共享同一套提交、分支与远程，但各有自己的目录、HEAD 与暂存区。`git worktree list` 首条为**主工作树**，其余为**链接工作树**。DevCube 不把工作树当新实体：要在 DevCube 里使用某个工作树目录，就把它登记为一个 **Project**，与主工作树的 Project 并列；**Git Tab** 负责列出、新建与删除同仓库的工作树，标注被其他工作树占用的分支，并提供前往对应 Project 的入口。
_Avoid_: 工作区（指工作树时）, 副本, 多检出, Linked checkout

**External Open（外部唤起）**：DevCube 被系统或外部工具带着路径拉起 / 聚焦的入口统称（命令行、deep link、系统右键菜单、「打开方式」、其他应用的 Open in 都汇于此），分两种动作。**打开**：目录走「添加项目」语义，未登记则登记为 **Project**，已登记则仅聚焦选中；文件则开一个 **Preview Window**。**压缩**：带一组路径开一个压缩窗口，不聚焦主窗口。
_Avoid_: 协议唤起, 命令行打开, Deep link（指整个入口时）

**Preview Window（预览窗口）**：DevCube 作为系统「打开方式」被带着一个**文件**拉起时开的窗口——就是一个根泛化了的 **Files Tab** 面板，根默认是文件所在文件夹（落在已登记 **Project** 内则取项目根）、可逐级上翻；按根认（文件落在某个窗口的树里就在那个窗口打开）、可多开、不是 Project、不是 Tab、不落盘；没有 Git Tab / Terminal / Run Session / Content Search，可「添加为项目」。
_Avoid_: 看图窗口, 独立窗口, Viewer, 预览器

**Release Edition（发行身份）**：正式版或 Beta 二者之一，决定一次安装的系统身份（与另一身份可并行、数据隔离、显示名可辨），并由 semver 派生——无 prerelease 为正式版，仅 `-beta` / `-beta.N` 为 Beta。应用内更新只跟随**同一发行身份**的 GitHub Release，不跨线。
_Avoid_: Channel（裸用）, Track, Flavor, Variant, 通道（指安装身份时）

**Changelog（更新日志）**：一个正式版本对应的一段手写说明，逐条列出用户能感知到的变化。Beta 不单独写，共用同号正式版那段；某一版可以不写。
_Avoid_: Release Notes, 发版说明, 更新说明, 提交记录（指日志内容时）

**Task（任务）**：用户发起的、会报进度的一次耗时操作，如克隆、拉取、推送。它可以被隐藏，被隐藏的列在顶栏的任务清单里。
_Avoid_: 后台任务, 作业, Job, Operation

### Flagged ambiguities

- **「置顶」一词两义**：「新项目在某种排序下落到列表最前」是排序结果，不是 **Pin**。域语言里 **Pin / 置顶** 专指上述持久布尔标记。

- **「终端」裸用**：「终端」裸用专指本机的 **Terminal**；连到 **Server** 的一律称 **SSH Terminal**，即使它开在某个 **Project** 下。

- **「项目」与「仓库」**：**Project** 是登记进来的文件夹，**Repository** 是 git 仓库，二者不是一一对应：项目可以是仓库的子目录，也可以里面有好几个仓库，或一个都没有。「仓库设置」「仓库的远程」说的都是选中的那个 Repository。

- **「工作区」与「工作树」两义**：「工作区」在本文与实现里恒指**一份检出内**的文件状态（未提交更改相对 HEAD 的改动；监听通道 `git-worktree` 也是此意，指 working tree 文件）；「工作树」专指 `git worktree` 的一份检出（**Worktree**）。两词不可互换。

- **「数据库」裸用**：左树条目、Tab 与菜单里一律称 **Data Source（数据源）**；「库」专指一个 Data Source 下的某个数据库（PostgreSQL 的一个 database、MySQL 的一个 schema）。

- **「默认库」与「当前库」**：「默认库」专指 **Data Source** 连接信息里的库（没填时为连上后服务器给的那个）：Tab 连上时控制台先在它上面，**Run Configuration** 留空时也用它。控制台眼下在哪个库上是 **Console Context**，切走了也不改默认库。「当前库」裸用分不清两者，不用。

- **「显示的库」**：一个 **Data Source** 的目录里列出的那几个库（PostgreSQL、MySQL / MariaDB），由用户勾选，同一个 Data Source 的各个 Tab 一样；没勾选过时只有默认库。它决定目录列出、DevCube 替用户读好的是哪几个库，控制台选库时也只列它们；它不改默认库，也不是 **Console Context**。不说「用过的库」「选中的库」。

- **「控制台」**：专指 **Data Source Tab** 里写语句（Redis 为命令）、看结果的那一格。**Terminal** 与 **Run Session** 的输出区不用这个词，右侧放 Tab 的区域也不叫控制台；早期文档把 Run Session 的输出区叫「控制台」，是沿用 WebStorm 的说法。**Data Source** 上的配置的 **Run Session** 显示结果的样子与控制台相同，但它是 Run Session 的输出，也不叫控制台。DESIGN 里 xterm 的配色与字体小节（「控制台（xterm 主题）」「控制台字体」等）沿用 WebStorm 的叫法，指终端与运行会话的 xterm，不算违例。

- **「参数」**：专指命令型 **Run Configuration** 里留待每次运行前填值的占位（写作 `${{名称}}`）：**Project**、**Server** 上的留在命令、工作目录或环境变量的值里，**Data Source** 上的留在内容里。它不是命令行参数，不是 shell 变量（`${名称}`），也不是 SQL 预编译语句的绑定参数（`?`、`$1`、`:名称`）。

- **「文件 Tab」**：口头可能指项目 Tab 栏上常驻的「文件」，也可能指正文区里一个打开的文件；前者写 **Files Tab**，后者写 **Editor Tab**。VS Code 叫「预览」的那种会被替换的 Tab 在这里叫**临时** Editor Tab，「预览」专指 Markdown / SVG / CSV 的预览态与 **Preview Window**。

- **「任务」裸用**：专指 **Task**。**Discovered Script**、**Run Configuration** 不叫任务（哪怕它们来自 npm 等工具里叫 task 的东西）；应用自己在后台做的事（自动获取、更新下载）也不是 Task。

### 关系

- 一个 **Project** 拥有 0..1 个 **Pin** 状态（已置顶 / 未置顶）。左树展示时已置顶与未置顶各成一个区块：置顶区块整体在上，区块内顺序由当前项目排序决定；自定义序下两区块边界密封（拖拽不可跨界改 Pin）。置顶时进入置顶区块**开头**，取消置顶时进入未置顶区块**开头**（自定义序落盘如此；其他排序模式的展示序仍由该模式决定）。
- 一个 **Project** 拥有 0..N 个 **Discovered Script**（实时派生：项目根与各子目录里的清单脚本与约定命令；隐藏目录、`node_modules` 与被 git 忽略的目录里的不算）和 0..N 个 **Run Configuration**（已保存）。同一 Project 可同时命中多个来源；候补菜单按来源分小标题展示，未命中的来源不出现空组。
- 选中或运行一个 **Discovered Script** 都会把它**晋升**为一条**引用型 Run Configuration**（不必等运行）；按 `(Project, 子目录, 来源, 名)` 去重，晋升后候补区不再显示它。同名可在不同子目录、不同来源下并存，靠所在的子目录与来源区分。
- **引用型**配置所引用的清单脚本若从清单消失，或所依据的约定指纹不再成立（清单所在的子目录没了也算）→ 该配置**自动删除**；清单脚本改名视作"删旧出新"（旧配置删除，新名字作为全新 Discovered Script 候补重新出现）。
- 一切自定义只落在**命令型**配置上；**引用型**不承载任何自定义，因而其自动删除永不丢失用户内容。
- 一条 **Run Configuration** 至多对应一个活跃的 **Run Session**；不同配置的 Run Session 可并发存在。
- 一个 **Project** 拥有 0..N 个 **Terminal**。**Terminal** 与 **Run Session** 都是"活的会话"，但 Terminal 不由任何配置派生、彼此独立——不做单实例去重，同一项目可并存任意多个。
- 一台 **Server** 拥有 0..N 条命令型 **Run Configuration**，运行时在服务器上执行，其 **Run Session** 出现在该 Server 的 Tab 栏里；引用型只属于 **Project**。移除 Server 连同它的配置一起删除。
- 一台 **Server** 拥有 0..N 个 **SSH Terminal**；一个 **Project** 也可以拥有 0..N 个连到某台 Server 的 **SSH Terminal**，与它的 **Terminal** 并列在 Tab 栏里。移除一台 Server 会关闭所有连到它的 SSH Terminal，无论开在哪里。
- **Project**、**Server** 与 **Data Source** 同在左树，共用 **Pin**、排序、拖拽与名称筛选；左树可以按类型只显示其中几类。
- 一台 **Server** 恒有一个 **Status Tab**（在其 Tab 栏最前，点开服务器默认就是它）与一个 **Files Tab**（紧随其后）；两者各有一条独立于 **SSH Terminal** 的连接，点「连接」才建立、切走不断、可手动断开。
- 一个 **Data Source** 恒有一个常驻的 **Data Source Tab**（不可关闭、在其 Tab 栏最前），另可有 0..N 个可关闭的；一个 **Project** 也可以拥有 0..N 个连到某个 Data Source 的 Data Source Tab，与 **Terminal** 等并列在 Tab 栏里。项目里开着的 Data Source Tab 就是项目与库的关联，二者之间没有别的绑定。移除一个 Data Source 会关闭所有连到它的 Data Source Tab，无论开在哪里。
- 一个 **Data Source** 拥有 0..N 条命令型 **Run Configuration**，运行时在它的某个库上执行，其 **Run Session** 出现在该 Data Source 的 Tab 栏里。移除 Data Source 连同它的配置一起删除。
- 一个 **Data Source Tab** 的控制台有 0..1 个 **Console Context**（SQLite 没有）；同一个 **Data Source** 的各个 Tab 各有各的，互不影响。**Run Session** 不用它。
- 同一个库可以登记成多个 **Data Source**，同一台服务器也可以登记成多台 **Server**；它们各自独立，互不关联。
- 一个 **Project** 恒有一个 **Git Tab**（在其 Tab 栏最前）与一个 **Files Tab**（紧随其后）。常驻 Tab 与会话 Tab 共用激活与循环规则。
- 一个 **Files Tab** 或 **Preview Window** 的正文区有 1–2 栏，每栏 0..N 个 **Editor Tab**、至多一个临时；同一个文件可在两栏各有一个，共用同一份内容。偏好「启用编辑器标签页」关着时恰好 1 栏、至多 1 个 Editor Tab。
- 从 **Git Tab**「打开文件」进入该项目的 **Files Tab** 并打开对应路径；Files Tab 另提供「在其他应用中打开」（系统默认应用）。
- **Content Search** 作用于当前 **Project**、同一时刻至多打开一个；它不是 Tab（浮层），确认命中后经 **Files Tab** 打开并定位。
- 工作台按条目记住激活 Tab，并全局记住当前条目与左树选中；合法记忆优先于默认激活。**默认激活 Tab**（无合法记忆 / 首次解析）：若有运行中的 **Run Session**，取 Tab 栏从左到右第一个运行中的；否则取 Tab 栏第一个（即第一个常驻 Tab）。**关闭**激活 Tab 仍回落左邻，其次右邻（不套用上述默认规则）。**Run Session** Tab 不随工作台落盘跨冷启动恢复。
- 一个 **Project** 有 0..N 个 **Repository**：项目自己所在的仓库（有则排第一个），加上项目里的嵌套仓库与子模块（隐藏目录、`node_modules` 与被 git 忽略的目录里的不算）。**Git Tab** 一次显示其中一个，选中哪个按项目记住；只有项目自己所在的那一个时不出现仓库下拉。同一个仓库可以同时出现在几个 Project 里。
- 一个文件归离它最近的 **Repository**：外层仓库的未提交更改里不含嵌套仓库，它们的改动在 Git Tab 切到它们时看；子模块例外地也在外层显示为一条改动（它指向的提交变了）。**Files Tab** 的 Git 标记与编辑器的改动条纹都按文件所在的仓库。
- 一个 **Git Tab** 的图谱含 0..1 个 **未提交更改行**（工作区有改动才合成）；它是选中的那个 **Repository** 在 DevCube 内的提交入口。
- 一次安装恰好属于一个 **Release Edition**；正式版只消费非 Pre-release 的 GitHub Release，Beta 只消费 Pre-release 的 GitHub Release，二者不互相升级。
- 一个正式版本有 0..1 段 **Changelog**，同号 Beta 与它共用；应用内更新确认前展示「当前版本之后、到新版本为止」的各段（两端都按正式版号比），没写的版本不出现。
- **External Open** 的系统入口（协议、右键菜单、CLI 名、文件打开方式）随 **Release Edition** 分线注册，双装互不抢注；目录唤起落到既有的「添加项目」语义上，不引入新的登记方式；文件唤起落到 **Preview Window**；压缩唤起只开压缩窗口，不登记、不打开任何条目。
- 一个 **Preview Window** 持有一个可上翻的根，系统带来的、落在这个根之内的文件都在它里面以 **Editor Tab** 打开；也可从主窗口项目菜单「在新窗口中打开」以某个 **Project** 根开出（无初始文件）；它的根不必是 **Project**，但「添加为项目」可把当前根按 External Open 的目录语义登记 / 聚焦。**Files Tab** 与 Preview Window 共用同一套面板能力。
- 一个提交在 GitHub 上有 0..N 项 **Check**；**Git Tab** 只在登录 GitHub 后、对远程指向 github.com 的仓库显示它们，没有 Check 的提交不显示任何标记。
- 一个仓库恒有 1 个主 **Worktree**、0..N 个链接 **Worktree**；每个 Worktree 至多对应一个 **Project**（按目录登记），登记与否不影响它在 git 层面的存在。
- 一个 **WSL Project** 恰属于一个发行版；同一发行版的 WSL Project 共用一条连接：其中任一个被用到即连上，都不在用满偏好时长即断开，没有「连接」按钮。没连上时它的 **Discovered Script** 保持上次连上时的结果（从未连上则没有），引用型配置不因此删除。
- **WSL Project** 下开的终端仍是 **Terminal**（不是 **SSH Terminal**），只是 shell 在发行版里；它的链接 **Worktree** 登记出来也是 WSL Project。
- 一条本地分支同一时刻至多被一个 **Worktree** 检出；**Git Tab** 对被其他 Worktree 占用的分支不执行检出，改为引导前往该 Worktree 对应的 **Project**（未登记则先登记）。
- 一个 Git 动作的 **Task** 属于一个 **Repository**，经它归到所在的 **Project**（克隆不属于任何 Project）；同一仓库上的 Task 按发起顺序一个一个执行，排在后面的在等待中。Task 不是 **Run Session**：它没有输出，不来自任何 **Run Configuration**，做完即消失（被隐藏后失败的留到用户关掉）。

## Example dialogue

> **开发者**：我把 `~/code/web` 加进来了，它下面出来一堆东西。
> **领域专家**：那些是 **Discovered Script**——有的来自 `package.json` 清单脚本，有的是按项目指纹给的约定命令；菜单里用小标题隔开，你还没选中或跑过，所以是只读的。
> **开发者**：我在候补菜单里点了 `dev`。
> **领域专家**：一选中它就**晋升**成一条 **Run Configuration** 了，不必等运行——进了配置列表，候补区里不再重复显示。它按 `(项目, 子目录, 来源, 名)` 引用那条候补，来源还在就跟着同步。
> **开发者**：另一个仓库里 web、app、后端各占一个子目录，`package.json` 都不在根上。
> **领域专家**：子目录里的清单同样派生 **Discovered Script**，和项目根的并排列在候补菜单里，名字下面写着它在哪个子目录。三个 `dev` 各自晋升、各在自己的子目录里运行，不用把子目录另登记成 **Project**。
> **开发者**：那我再手写一条带环境变量的 `docker compose up` 呢？
> **领域专家**：那是第二种 **Run Configuration**——一条不依赖任何探测来源的独立命令。Compose 若已被约定探测出来，晋升用的是引用型；要定制就另建命令型。
> **开发者**：我想在这个项目里随手跑几条 `git`、`ls`，不想每次都建配置。
> **领域专家**：那就在它下面开个 **Terminal**——项目根目录里的一个自由 shell，跟任何配置都无关，想开几个开几个。关掉或 shell 自己退出，Tab 就没了；重启后仍会按你留下的名字和顺序把壳找回来，但里面是新的空 shell，上次输出不保留。它不是 **Run Session**，别混为一谈。
> **开发者**：我还想在 DevCube 里连公司那台测试服务器。
> **领域专家**：把它添加成一台 **Server**——可以从你的 `~/.ssh/config` 里勾选，也可以手填地址。它和 **Project** 并排在左树里，下面可以开 **SSH Terminal**，想开几个开几个。
> **开发者**：它和项目里的 **Terminal** 有什么不一样？
> **领域专家**：**Terminal** 是本机的 shell，进程一结束 Tab 就没了；**SSH Terminal** 断线后 Tab 还在，报错留着给你看，按回车就重连。在项目里新建终端时也能直接选「连接到服务器」，开出来的同样是 **SSH Terminal**，不是 **Terminal**。
> **开发者**：我还想改一下那台服务器上的 nginx 配置，再把本机打好的包传上去。
> **领域专家**：切到这台 **Server** 的 **Files Tab**，就在 **Status Tab** 后面。树从 `/` 开始，点开配置就能改，保存即写回服务器；把包从 Finder 拖到目标目录就是上传。它不会自己发现服务器上的变化，切回来时会刷新一次；另外服务器上没有回收站，删了就找不回来。
> **开发者**：`web` 我天天用，想让它永远在列表最上面，哪怕按名称排序。
> **领域专家**：给它打上 **Pin**——已置顶的项目整段浮在未置顶之上；组内仍按你选的排序排。这和「新加的项目碰巧排到最前」不是一回事。
> **开发者**：我在 Finder 里双击一张 png，DevCube 弹了个窗口出来，但左边项目列表里没多出「下载」。
> **领域专家**：那是 **Preview Window**——DevCube 作为「打开方式」被带着一个文件拉起时开的独立窗口，里面就是 **Files Tab** 的那套面板，根落在文件所在文件夹，能上翻、能编辑、能按类型只看图。它不是 **Project**，关掉不留痕；真要收进面板，「添加为项目」走的就是 **External Open** 的目录语义。
> **开发者**：我想改一下 `src/app.ts`，又不想离开这个面板去开 WebStorm。
> **领域专家**：切到它的 **Files Tab**——和 **Git Tab** 一样常驻、不可关，排在 Git 后面。右边是项目根下的完整文件树，左边默认一次只开一个文件；从 Git 图谱里「打开文件」也会进这里。树上右键就能新建、重命名、删除（删除进回收站）；拖到别的文件夹就是移动，复制粘贴也和 Finder 互通。
> **开发者**：我想左边改 `api.ts`，右边对照着看 `types.ts`。
> **领域专家**：在设置里打开「启用编辑器标签页」，**Files Tab** 的正文区上面就多一排 **Editor Tab**，点「向右分屏」分成两栏。单击树里的文件开的是临时 Tab，再点别的会被替换；改过或双击才留下。⌘W 在这里关的是 Editor Tab，**Files Tab** 本身还是关不掉。
> **开发者**：我同时装着 DevCube 和 DevCube Beta，应用内更新会不会把 Beta 升成正式版？
> **领域专家**：不会。各自是不同的 **Release Edition**——正式版只跟正式 Release，Beta 只跟 Pre-release，数据目录也分开，更新不跨线。
> **开发者**：那 Beta 更新时看到的 **Changelog** 是另写的一份吗？
> **领域专家**：不是。**Changelog** 只按正式版本写，Beta 用同号正式版那段；我从 1.8.0 升到 1.10.0，弹窗里就是 1.10.0 和 1.9.0 两段，哪版没写就不出现。它是手写给用户看的，不是提交记录。
> **开发者**：我想让 Claude 在另一个分支上并行改，又不想动我手头这份代码。
> **领域专家**：给仓库再开一个 **Worktree**——同一个仓库的另一份检出，分支和提交共用，目录和暂存区各自独立。在 DevCube 里它就是一个新的 **Project**，有自己的运行配置、Terminal 和 Git Tab；Git Tab 的工作树下拉能看到同仓库的其他工作树并跳过去。被那边检出的分支在这边会有标记，不能再检出一次。
> **开发者**：我刚推了代码，想知道 GitHub Actions 跑过没有，不想开网页。
> **领域专家**：在设置里登录 GitHub 后，**Git Tab** 图谱每行提交说明后面就是这个提交的 **Check** 汇总：绿勾通过、红叉失败、黄点进行中，推送后会自己跟上。点开提交，详情里逐项列出每个 Check，点名字去 GitHub 看日志。
> **开发者**：那 workflow 文件改坏了也算一项吗？
> **领域专家**：工作流本身不是 Check，它跑出来的每个作业才是；第三方服务报回 GitHub 的结果也一样算。
> **开发者**：前后端两个项目都连同一个云数据库，我想看看里面的用户表。
> **领域专家**：把它添加成一个 **Data Source**，粘贴连接串就行。它和 **Project**、**Server** 并排在左树里，两个项目共用这一份，通常不用登记第二份（真要再登记一份也行，添加时会跟你确认一次）。点开就是它的 **Data Source Tab**：右边是目录，点 `users`，左边「当前对象」里就是这张表的数据。
> **开发者**：我在后端项目里调接口，不想来回切。
> **领域专家**：在项目 Tab 栏的「+」里选「连接到数据源」，同一个库就在项目里多开一个 Data Source Tab，和 dev server 的 **Run Session** 挨着，一打开就连上。它随项目保存，重启后还在，但要点「连接」才连。
> **开发者**：我在控制台里写了条查询，又想去翻一下 `orders` 表，查询结果会不会被冲掉？
> **领域专家**：不会。点表只换「当前对象」那一格，控制台里的语句和结果都还在；要同时开两张表，就再开一个同库的 Tab。
> **开发者**：这个库里有好几个模式，我想在控制台里不写前缀就查 `billing` 下的表。
> **领域专家**：在控制台工具栏的下拉里选 `billing`，它就成了这个 Tab 的 **Console Context**；你在控制台里自己写 `set search_path` 也一样，下拉会跟着服务器变。
> **开发者**：那数据源的默认库也跟着改了？
> **领域专家**：没有。默认库是登记时写的；控制台切到哪儿只管这个 Tab，另一个 Tab 和数据源上的 **Run Configuration** 都不受影响。
> **开发者**：这台 PostgreSQL 上有几十个库，目录里怎么只有一个？
> **领域专家**：目录只列**显示的库**，没勾选过时只有默认库。在目录顶上把要看的库勾上，这个 Data Source 的其他 Tab 也跟着列出来；控制台眼下在哪个库上执行还是看 **Console Context**，选库时只列显示的库。
> **开发者**：项目里的 `app.db` 呢？
> **领域专家**：在 **Files Tab** 里点它，正文区就是同一套视图。它不会因此变成 Data Source；要常用，就另外添加一个 SQLite 类型的 Data Source。
> **开发者**：我每天都要跑同一段清理过期会话的 SQL，每次在控制台里翻出来再选中执行太麻烦。
> **领域专家**：在这个 **Data Source** 上新建一条 **Run Configuration**，写好 SQL，选好在哪个库上执行。它和服务器上的配置一样列在左树里这个数据源下面，点 ▶ 就在它的 Tab 栏里开一个 **Run Session**，看到的表格和语句列表跟控制台一样，但那是这次运行的结果，不是控制台；点停止即取消正在执行的语句。
> **开发者**：清理的天数每次不太一样。
> **领域专家**：在 SQL 里写成 `${{days}}` 这样的**参数**，每次运行前会问你填多少，默认是上次填的。它只是把你填的字原样换进去，和 SQL 里的绑定参数不是一回事。
> **开发者**：项目上的部署配置每次要换版本号，也能这样吗？
> **领域专家**：能。命令里写 `${{version}}`，运行前同样会问；`${HOME}` 这类是 shell 自己的变量，照旧交给 shell，不算**参数**。
> **开发者**：我在 Windows 上，代码都放在 WSL 的 Ubuntu 里，能加进来吗？
> **领域专家**：照常「添加现有项目」，选 `\\wsl.localhost\Ubuntu\…` 下的文件夹就行，它就是一个 **WSL Project**——还是 **Project**，不是 **Server**。点开它就自动连上 Ubuntu，终端、运行、Git、搜索都在 Ubuntu 里做。
> **开发者**：那我在它下面开的终端算 **SSH Terminal** 吗？
> **领域专家**：不算，它是 **Terminal**，只是 shell 在 Ubuntu 里；关掉就没了，不会断线重连。
> **开发者**：我切去别的项目一下午，它会一直连着吗？
> **领域专家**：Ubuntu 里的项目都不在用、满了偏好里设的时长就断开，让 WSL 能休眠；再点开会自己连回来。
> **开发者**：我在拉一个很大的仓库，进度窗挡着，我想先去别的项目看看。
> **领域专家**：点「隐藏」。拉取是一个 **Task**，隐藏后照常在跑，顶栏右边会出现任务钮，圆环跟着进度走；点开任务清单就能看到它，点一下就回到那个项目的 **Git Tab**。
> **开发者**：那我点了「刷新」，也会进清单吗？
> **领域专家**：不会。刷新只在钮上转圈，不是 Task；自动获取、应用自己下载更新也都不是。合并、检出这类几秒就完的也不算。
> **开发者**：我把整个 `~/code` 加成了一个项目，它本身不是仓库，下面每个文件夹才是。
> **领域专家**：那这个 **Project** 有好几个 **Repository**。**Git Tab** 工具栏最左边多一个仓库下拉，一次看一个仓库，选了哪个会记住；Tab 栏上的分支名也是选中那个仓库的。
> **开发者**：`web` 这个仓库里还 clone 了一个 `vendor/sdk`，外层的未提交更改里会出现它吗？
> **领域专家**：不会。它是嵌套仓库，里面的文件归它自己，外层「全部暂存」也会跳过它；要提交它的改动，在下拉里切到 `web/vendor/sdk`。子模块不一样：它在外层也会显示成一条改动，因为外层记着它指向哪个提交。
