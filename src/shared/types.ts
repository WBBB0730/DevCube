// Run —— main / preload / renderer 三端共享的域模型与 IPC 契约。
// 术语见 CONTEXT.md：Project / Discovered Script / Run Configuration（引用型·命令型）/ Run Session。
// Git 图谱（Git Tab）的域模型与 API 在 ./git.ts，经 GitAPI 并入 RunAPI。

import type { AppShortcut } from './app-shortcut'
import type { AppShortcutGroupId } from './app-shortcut-list'
import type { AppUpdateState, DevUpdatePreview } from './app-update-state'
import type { ConnectionTestResult } from './connection'
import type { ContentSearchEvent, ContentSearchOptions } from './content-search'
import type { DiscoverSource } from './discover-source'
import type {
  FilesDirEntry,
  FilesEntryRef,
  FilesReadResult,
  FilesStat,
  FilesTransferResult,
  FilesUiState
} from './files'
import type { FilesImagePreview, FilesImagePyramid } from './files-image-tiles'
import type { FilesTreeFilterResult } from './files-tree-search'
import type { GitHubRepoProtocol } from './github'
import type { GitAPI, GitRepoSettings, GitUiState, GitViewPrefs } from './git'
import type { GitHubAPI } from './github'
import type { GitCloneInput, GitCloneTargetState } from './git-clone'
import type { OpenInAppId, OpenInAppResult } from './open-in-app'
import type { PanelSizes, PanelSizesPatch } from './panel-sizes'
import type { RendererBootstrap } from './renderer-bootstrap'
import type {
  ServerFilesReadProgress,
  ServerFilesReadResult,
  ServerFilesState,
  ServerFilesStateEvent,
  ServerFilesWriteResult,
  ServerTransfer,
  ServerTransfersEvent,
  TransferConflictRequest,
  TransferConflictResponse
} from './server-files'
import type { ServerStatusEvent, ServerStatusState } from './server-status'
import type { SshPromptRequest, SshPromptResponse } from './ssh-connect'
import type { TaskInfo } from './task'
import type {
  DataSource,
  DataSourceAddResult,
  DataSourceInput,
  DataSourceConnectPassword,
  DataSourceNode,
  DataSourceSessionEvent,
  DataSourceSessionState,
  DataSourceTestInput,
  SqlKind
} from './data-source'
import type {
  CatalogCachedLayers,
  CatalogLayersEvent,
  CatalogPath,
  CatalogResult
} from './data-source-catalog'
import type {
  DataSourceRunInput,
  DataSourceRunOutput,
  DataSourceRunOutputEvent
} from './data-source-run'
import type { RunParams } from './run-params'
import type {
  RedisCommandResult,
  RedisDatabasesResult,
  RedisFailure,
  RedisKeyList,
  RedisKeyResult
} from './redis'
import type {
  ConsoleContext,
  ConsoleContextChange,
  ConsoleContextEvent,
  ConsoleContextFailure,
  SavedConsoleContext
} from './data-source-context'
import { DEFAULT_PAGE_SIZE } from './data-source-query'
import {
  DEFAULT_COMPRESS_OPTIONS,
  type CompressOptions,
  type CompressResult,
  type CompressScanResponse,
  type CompressStartRequest
} from './compress'
import type { ExportFormat } from './data-source-export'
import type { DataSourceOpened, DataSourceTabUi } from './data-source-ui'
import type {
  CompletionSchema,
  CompletionUsage,
  ConsoleRun,
  DataSourceExecutedEvent,
  ExportResult,
  ObjectDetail,
  QueryFailure,
  ResultSet,
  TableExportRequest,
  TableCountResult,
  TablePageRequest,
  TablePageResult,
  TableRef
} from './data-source-query'
import type { Server, ServerInput, ServerNode, ServerTestInput, SshConfigHost } from './server'
import type {
  SystemIntegrationApplyResult,
  SystemIntegrationFeatureId,
  SystemIntegrationState
} from './system-integration'
import type { ThemeMode } from './theme'
import type { WindowPlacement, WindowPlacementKey } from './window-placement'
import type { WorkspaceUiState } from './workspace'
import {
  DEFAULT_WSL_IDLE_MINUTES,
  type WslConnectionState,
  type WslIdleMinutes,
  type WslStateEvent
} from './wsl'

export type { DiscoverSource } from './discover-source'

export type PackageManager = 'pnpm' | 'yarn' | 'npm' | 'bun'

/** 被登记进运行器的一个本地文件夹，以绝对路径为标识（ADR-0002）。 */
export interface Project {
  /** 绝对路径 —— 唯一标识 */
  path: string
  /** basename，用于展示 */
  name: string
  /** 登记进 DevCube 的时间（epoch ms）；老档案缺省时读取层补当前时间 */
  addedAt: number
  /** 最近打开该项目的时间（epoch ms）；登记时写入，之后每次选中刷新；老档案缺省为 null */
  lastOpenedAt: number | null
  /** 是否 Pin（置顶）；老档案缺省为 false */
  pinned: boolean
  /** 左树自定义序（与 Server、Data Source 共用一条序列，小的在前）；老档案缺省时读取层按数组序补齐 */
  order: number
}

/** 左树项目列表的排序方式。 */
export type ProjectSortMode = 'custom' | 'name' | 'addedAt' | 'lastOpenedAt'

/** 排序方向：名称 A→Z / 时间旧→新 为 asc；反之 desc。自定义与打开时间忽略方向（打开时间恒为最近→最远）。 */
export type ProjectSortDirection = 'asc' | 'desc'

/** 跨重启保留的项目列表排序偏好。 */
export interface ProjectSortPrefs {
  mode: ProjectSortMode
  direction: ProjectSortDirection
  /** 已 Pin 项目行是否叠放吸顶；关则置顶/未置顶均按当前段吸顶（视口最上一项）。默认开。 */
  pinSticky: boolean
  /** 有配置在运行的条目行是否常驻吸顶（同当前条目：滚过后钉住、不被顶走）。默认关。 */
  runningSticky: boolean
  /** 按类型筛选：是否显示 Project / Server / Data Source；至少保留一类。默认都显示。 */
  showProjects: boolean
  showServers: boolean
  showDataSources: boolean
}

/** 默认：添加时间倒序（新→旧）。已持久化的偏好不被覆盖。 */
export const DEFAULT_PROJECT_SORT_PREFS: ProjectSortPrefs = {
  mode: 'addedAt',
  direction: 'desc',
  pinSticky: true,
  runningSticky: false,
  showProjects: true,
  showServers: true,
  showDataSources: true
}

/** Windows 上 Terminal / Run Session 共用的 shell 偏好。 */
export type WindowsShell = 'git-bash' | 'powershell' | 'cmd'

/** 跨平台应用偏好（windowsShell 仅 win32 生效）。 */
export interface AppPrefs {
  windowsShell: WindowsShell
  /** 应用主题；不跟随系统，默认深色（见 shared/theme.ts） */
  theme: ThemeMode
  /** 上次新建 / 添加项目时，所选项目文件夹的父目录，作为下次对话框的默认位置。 */
  lastProjectParentDir?: string
  /** 自动获取远程更新：Git Tab 到前台时、以及定时对当前项目做一次「刷新」（fetch + 软重载） */
  gitAutoFetch: boolean
  /** 数据源表格的每页行数（所有 Data Source Tab 共用，记住上次的选择） */
  dataPageSize: number
  /** 压缩窗口的勾选（记住上次的选择，全局；docs/prd/compress.md） */
  compressOptions: CompressOptions
  /** 记住窗口和面板布局：开着时窗口几何与面板尺寸落盘、重启恢复（docs/prd/resizable-panels.md） */
  rememberLayout: boolean
  /** 闲置后断开 WSL：一个发行版的 WSL 项目都不在用满这么多分钟即断开，null 为从不（仅 win32 生效，docs/prd/wsl-project.md） */
  wslIdleMinutes: WslIdleMinutes
  /** 设置 → 快捷键里收起的分组（全局，记住上次的选择；docs/prd/settings-keymap.md） */
  collapsedShortcutGroups: AppShortcutGroupId[]
  /** 从 GitHub 选仓库时填哪种地址（设置 → 账号；docs/prd/git-remote-github.md） */
  githubRepoProtocol: GitHubRepoProtocol
  /** 启用编辑器标签页：Files 面板的 Editor Tab 与分栏（docs/prd/files-editor-tabs.md）；关着时一次只开一个文件 */
  filesEditorTabs: boolean
}

export const WINDOWS_SHELLS: readonly WindowsShell[] = ['git-bash', 'powershell', 'cmd']

/**
 * shell 默认 Git Bash，探测不到时运行时回退 PowerShell（见 ADR-0022）；主题默认深色；自动获取默认开；
 * 数据源表格每页 500 行；压缩窗口的勾选见 DEFAULT_COMPRESS_OPTIONS；记住窗口和面板布局默认开；
 * 闲置 15 分钟后断开 WSL；快捷键分组全部展开；从 GitHub 选仓库时填 HTTPS 地址；Files 一次只开一个文件。
 */
export const DEFAULT_APP_PREFS: AppPrefs = {
  windowsShell: 'git-bash',
  theme: 'dark',
  lastProjectParentDir: undefined,
  gitAutoFetch: true,
  dataPageSize: DEFAULT_PAGE_SIZE,
  compressOptions: DEFAULT_COMPRESS_OPTIONS,
  rememberLayout: true,
  wslIdleMinutes: DEFAULT_WSL_IDLE_MINUTES,
  collapsedShortcutGroups: [],
  githubRepoProtocol: 'https',
  filesEditorTabs: false
}

/** Windows shell 选项及本机是否可用（供设置页置灰不可选项）。 */
export interface WindowsShellOption {
  id: WindowsShell
  available: boolean
}

/** 从清单脚本或约定命令实时派生的只读候补，不持久化。 */
export interface DiscoveredScript {
  projectPath: string
  /** 清单所在的子目录（相对项目根，`/` 分隔）；项目根为空串 */
  dir: string
  /** 来源：清单脚本或某类约定指纹 */
  source: DiscoverSource
  /** 在该来源下的名 */
  name: string
  /** 展示用命令行（清单脚本为 package.json 原文；约定为固定命令） */
  command: string
}

/** 引用型：晋升自 Discovered Script，纯引用 (projectPath, dir, source, scriptName)，不可自定义。 */
export interface ReferencedRunConfig {
  id: string
  kind: 'referenced'
  projectPath: string
  /** 清单所在的子目录（相对项目根，`/` 分隔）；缺省即项目根 */
  dir?: string
  source: DiscoverSource
  scriptName: string
}

/** 命令型：用户拥有的独立命令，完全可自定义，不引用任何 script。 */
export interface CommandRunConfig {
  id: string
  kind: 'command'
  projectPath: string
  name: string
  command: string
  /** 相对项目根解析；缺省即项目根 */
  cwd?: string
  /** 叠加在继承环境之上 */
  env?: Record<string, string>
}

/**
 * 命令型（服务器上）：属于某台 Server 的命令型配置，经内置连接在服务器上执行（ADR-0041）。
 * 字段同命令型，只是工作目录是服务器上的目录（缺省即登录后的目录），环境变量在服务器端导出。
 */
export interface RemoteRunConfig {
  id: string
  kind: 'remote'
  serverId: string
  name: string
  command: string
  /** 服务器上的目录；绝对路径或 `~` 开头，缺省即登录后的目录 */
  cwd?: string
  env?: Record<string, string>
}

/**
 * 命令型（数据源上）：属于某个 Data Source，内容是一段 SQL（Redis 为一行一条命令），在它的某个库上执行（ADR-0044）。
 * 数据源改了类型时配置原样保留，运行时按当前类型执行。
 */
export interface DataSourceRunConfig {
  id: string
  kind: 'dataSource'
  dataSourceId: string
  name: string
  /** SQL：整段，运行时切成多条依次执行、遇错即停；Redis：一行一条命令（写法同 redis-cli） */
  script: string
  /**
   * 在哪个库上执行：PostgreSQL / MySQL / MariaDB 为库名，Redis 为库编号；缺省即数据源的默认库。SQLite 没有这一项
   */
  database?: string
}

export type RunConfig =
  ReferencedRunConfig | CommandRunConfig | RemoteRunConfig | DataSourceRunConfig

/** 用户可编辑的配置（命令型：本机、服务器上或数据源上）。 */
export type EditableRunConfig = CommandRunConfig | RemoteRunConfig | DataSourceRunConfig

/** 新建 / 编辑配置的提交内容（不含 id）。 */
export type EditableRunConfigInput =
  Omit<CommandRunConfig, 'id'> | Omit<RemoteRunConfig, 'id'> | Omit<DataSourceRunConfig, 'id'>

/** 落盘的持久化状态（存于 electron-store 的 JSON）。 */
export interface PersistedState {
  projects: Project[]
  /** 已登记的服务器（ADR-0038） */
  servers: Server[]
  /** 记住的服务器密码：键 = 服务器 id，值 = safeStorage 密文的 base64（不下发渲染端） */
  serverSecrets: Record<string, string>
  /** 记住的私钥口令：键 = 私钥文件的绝对路径，值同 serverSecrets（ADR-0041） */
  keyPassphrases: Record<string, string>
  /** 已登记的数据源（ADR-0043） */
  dataSources: DataSource[]
  /** 记住的数据源密码：键 = 数据源 id，值同 serverSecrets（不下发渲染端） */
  dataSourceSecrets: Record<string, string>
  /** 各 Data Source Tab 控制台里写的内容（键 = Tab 键；另存，免得每次输入都重写工作台现场） */
  dataSourceConsoles: Record<string, string>
  /** 各 Data Source Tab 记住的界面状态（键 = Tab 键；关 Tab、移除所在项目或数据源时删掉） */
  dataSourceTabUi: Record<string, DataSourceTabUi>
  /**
   * 各 Data Source Tab 记住的控制台上下文（键 = Tab 键；连上后重新应用。关 Tab、移除所在项目或数据源、数据源的连接
   * 信息被改时删掉）
   */
  dataSourceConsoleContexts: Record<string, SavedConsoleContext>
  /** 各数据源最近打开的对象或键（键 = 数据源 id，新→旧；移除数据源时删掉） */
  dataSourceRecents: Record<string, DataSourceOpened[]>
  /** 各数据源补全的使用次数（键 = 数据源 id；移除数据源时删掉） */
  dataSourceCompletionUsage: Record<string, CompletionUsage>
  configs: RunConfig[]
  /**
   * 各项目里有清单的子目录（键 = 项目绝对路径，值为相对项目根、`/` 分隔的目录）：只记目录、不记内容，启动时按它直接
   * 读，后台再找一遍校正；移除项目时删掉
   */
  discoveryDirs: Record<string, string[]>
  /** 命令型配置上次运行时填的参数值（键 = 配置 id；删除配置、移除所在条目时删掉） */
  runParams: Record<string, RunParams>
  /** 点「立即更新」退出时运行中的配置 id（新版本启动后问一次要不要重新运行，取走即清空） */
  runsToRerun: string[]
  /**
   * 每仓库 git 设置（键 = GitRepo.path：项目自己的仓库为项目绝对路径，嵌套仓库为它的根目录；
   * 存的是覆写快照，读取时与默认值合并）
   */
  gitSettings: Record<string, GitRepoSettings>
  /** 每项目 Git Tab UI（键 = 项目绝对路径） */
  gitUi: Record<string, GitUiState>
  /** 跨项目 git 视图偏好（查找选项、「不再提示」标记） */
  gitViewPrefs: GitViewPrefs
  /** 登录的 GitHub 账号：登录名 + 凭证的 safeStorage 密文 base64（不下发渲染端；ADR-0054）；未登录为 null */
  githubAccount: { login: string; token: string } | null
  /** 左树项目列表排序偏好 */
  projectSortPrefs: ProjectSortPrefs
  /** 应用偏好（Windows shell 等） */
  appPrefs: AppPrefs
  /** 每项目 Files Tab UI（键 = 项目绝对路径） */
  filesUi: Record<string, FilesUiState>
  /** 工作台 Tab 现场（当前项目 / 选中 / 激活 Tab / Terminal 壳） */
  workspaceUi: WorkspaceUiState
  /** 窗口几何（「记住窗口和面板布局」开着时才写，关掉即清空） */
  windowPlacements: Partial<Record<WindowPlacementKey, WindowPlacement>>
  /** 可拖面板的尺寸（同上） */
  panelSizes: PanelSizes
}

/** 一个项目在聚合面板里的完整视图。 */
export interface ProjectNode {
  project: Project
  packageManager: PackageManager | null
  discovered: DiscoveredScript[]
  configs: RunConfig[]
  /**
   * 该项目是链接工作树时，其主工作树目录（左树角标用；术语见 CONTEXT.md「Worktree」）；
   * 主工作树 / 非仓库 / 主进程尚未解析 gitdir 时为 null
   */
  worktreeOf: string | null
}

/** 左树三类条目的全量快照：改动跨类的操作（混排重排、Pin）一并返回。 */
export interface TreeSnapshot {
  tree: ProjectNode[]
  servers: ServerNode[]
  dataSources: DataSourceNode[]
}

/** 添加服务器的结果：最新列表 + 新登记的服务器 id（按输入顺序），供选中与滚入视口。 */
export interface ServerAddResult {
  servers: ServerNode[]
  focusIds: string[]
}

/** 添加 / 新建 / 拖入项目的结果：树 + 应聚焦的路径（取消或无效则为 null）。 */
export interface ProjectAddResult {
  tree: ProjectNode[]
  focusPath: string | null
}

/**
 * 克隆的结果：成功即已登记为项目（树 + 聚焦路径同上；focus 为假即克隆被隐藏着，不抢当前选中），否则给出取消 / 报错。
 * 报错时 Task 留在任务登记处（失败的由界面按它呈现）。
 */
export type ProjectCloneResult =
  | { status: 'ok'; tree: ProjectNode[]; focusPath: string; focus: boolean }
  | { status: 'canceled' }
  | { status: 'error'; message: string }

export type SessionStatus = 'running' | 'exited' | 'failed'

/**
 * 运行目标：一条探测脚本，或一条已保存配置。params 只有本机、服务器上的配置才带：渲染端问好的参数值，主进程换进
 * 配置再执行（ADR-0048）。dataSource 只有数据源上的配置才带：要执行的语句由渲染端换好参数、切好交来（见
 * DataSourceRunInput），所以这类配置只能由渲染端发起运行。
 */
export type RunTarget =
  | { type: 'script'; projectPath: string; dir: string; source: DiscoverSource; name: string }
  | { type: 'config'; id: string; params?: RunParams; dataSource?: DataSourceRunInput }

/** 渲染端看到的会话快照。key 为配置唯一键，同一 script/config 单实例。 */
export interface SessionState {
  key: string
  status: SessionStatus
  exitCode: number | null
}

export interface SessionOutput {
  key: string
  /** 会话代际标识：同 key 重跑即换新会话、bytes 从零重计，跨代事件必须按 sid 丢弃 */
  sid: string
  data: string
  /** 该块写入后本会话输出流的累计字节长度；用于去重，消除「快照 vs 实时事件」的竞态窗口 */
  bytes: number
}

/** 某会话的屏幕快照：主进程无头终端 serialize 出的当前画面（含滚动历史，ADR-0004）。 */
export interface SessionBufferSnapshot {
  /** 快照来源会话的代际标识；渲染端只对同 sid 的实时事件做 bytes 去重 */
  sid: string
  /** 序列化的屏幕内容（按 cols 宽度编码的 ANSI 流），非原始输出流 */
  data: string
  /**
   * 快照对应的累计输出流长度，供实时事件去重——回填期间与完成后皆需：
   * 快照回复与输出事件走不同派发通道，到达顺序没有保证。
   */
  bytes: number
  /** pty 当前列/行数。回填必须先把 xterm 调到此尺寸再写入 */
  cols: number
  rows: number
}

/** 一个活跃 Terminal / SSH Terminal 的最小信息，供渲染端重建其 Tab（术语见 CONTEXT.md）。 */
export interface TerminalInfo {
  /** 会话唯一键（`terminal:<uuid>` / `ssh:<uuid>`），与 Run Session 共用同一套输出/输入/缓冲通道 */
  key: string
  /** 所属左树条目的键（Project 路径或 `server:<id>`；Data Source 条目下不开终端）—— 决定它归属的 Tab 栏 */
  ownerKey: string
  /** SSH Terminal 所连服务器；本地 Terminal 缺省 */
  serverId?: string
}

/** preload 经 contextBridge 暴露给渲染端的 API。随 slice 逐步实现；Git 部分见 GitAPI，GitHub 部分见 GitHubAPI。 */
export interface RunAPI extends GitAPI, GitHubAPI {
  /** preload 阶段同步缓存的首屏快照（每窗口一次） */
  getBootstrap(): RendererBootstrap

  // —— 项目 / 树（slice 1） ——
  getTree(): Promise<ProjectNode[]>
  /** 打开系统文件夹选择器新增项目；取消则 focusPath 为 null */
  addProject(): Promise<ProjectAddResult>
  /** 拖入 / 按路径登记项目；已存在亦返回该路径以便聚焦 */
  addProjectByPath(path: string): Promise<ProjectAddResult>
  /** 打开系统保存面板新建项目文件夹并登记；取消则 focusPath 为 null */
  createProject(): Promise<ProjectAddResult>
  /** 克隆仓库并登记为项目；克隆是一个 Task（进度、取消、隐藏见任务接口），同一时刻只允许一个 */
  cloneProject(input: GitCloneInput): Promise<ProjectCloneResult>
  /** 探测克隆目标目录：不存在 / 空目录 / 被占用 */
  checkCloneTarget(parentDir: string, name: string): Promise<GitCloneTargetState>
  removeProject(path: string): Promise<ProjectNode[]>
  /** 重排左树条目（Project、Server 与 Data Source 混排）的自定义序：按条目键顺序落盘 */
  reorderEntries(orderedKeys: string[]): Promise<TreeSnapshot>
  /** 记录「打开」某项目（更新 lastOpenedAt） */
  touchProject(path: string): Promise<ProjectNode[]>
  /** 设置左树条目（Project / Server / Data Source）的 Pin；置顶/取消后进入目标区块开头 */
  setEntryPinned(key: string, pinned: boolean): Promise<TreeSnapshot>
  getProjectSortPrefs(): Promise<ProjectSortPrefs>
  setProjectSortPrefs(patch: Partial<ProjectSortPrefs>): Promise<ProjectSortPrefs>
  getAppPrefs(): Promise<AppPrefs>
  setAppPrefs(patch: Partial<AppPrefs>): Promise<AppPrefs>
  onAppPrefsChanged(cb: (prefs: AppPrefs) => void): () => void
  /** 记下 / 清掉可拖面板的尺寸（全局共享，主进程推给全部窗口） */
  setPanelSizes(patch: PanelSizesPatch): Promise<PanelSizes>
  onPanelSizesChanged(cb: (sizes: PanelSizes) => void): () => void
  /** 恢复默认布局：面板尺寸回默认，开着的主窗口、预览窗口回到新开时的大小与位置 */
  resetLayout(): Promise<void>
  /** 通用目录选择器（不绑定项目）；取消返回 null */
  pickDirectory(defaultPath?: string): Promise<string | null>
  /** 系统剪贴板纯文本 */
  readClipboardText(): Promise<string>
  /** Windows：列出 shell 选项及是否可用（非 win32 仍可调用，git-bash 通常为 false） */
  getWindowsShellOptions(): Promise<WindowsShellOption[]>
  /** 「记住密码」为什么不可用（没有可用的系统钥匙串）；可用时为 null。服务器与数据源的对话框共用 */
  getPasswordUnavailableReason(): Promise<string | null>

  // —— 数据源（Data Source，ADR-0043） ——
  getDataSources(): Promise<DataSourceNode[]>
  /** 主进程改了数据源列表（如连接时记住或忘掉密码）时推送 */
  onDataSourcesChanged(cb: (dataSources: DataSourceNode[]) => void): () => void
  /** 登记数据源：总是新增一个（连接目标与已登记的重复也照样登记，提交前已确认过），返回新登记的 id */
  addDataSource(input: DataSourceInput): Promise<DataSourceAddResult>
  updateDataSource(id: string, input: DataSourceInput): Promise<DataSourceNode[]>
  /** 移除数据源：删除记住的密码 */
  removeDataSource(id: string): Promise<DataSourceNode[]>
  /** 记录「打开」某数据源（更新 lastOpenedAt） */
  touchDataSource(id: string): Promise<DataSourceNode[]>
  /**
   * 记下显示的库（目录根行的勾选，这个数据源的各个 Tab 一样）：连着的各个 Tab 在后台把新勾上的库读进表结构缓存
   */
  setDataSourceShownDatabases(id: string, databases: string[]): Promise<DataSourceNode[]>
  /** 选择 SQLite 数据库文件；取消返回 null */
  pickSqliteFile(): Promise<string | null>
  /** 测试连接：连上后执行一条最简单的查询即断开；同一时刻只测一个，新测试会取消旧的 */
  testDataSourceConnection(input: DataSourceTestInput): Promise<ConnectionTestResult>
  /** 取消进行中的测试连接（对话框关闭时） */
  cancelDataSourceTest(): Promise<void>
  /** 某个 Data Source Tab 的连接状态（挂载时取一次，之后靠推送） */
  getDataSourceSession(tabKey: string): Promise<DataSourceSessionState>
  /** 点「连接」：password 为未连接页密码框交上来的，没出密码框时为 null（用记住的） */
  connectDataSourceSession(
    tabKey: string,
    dataSourceId: string,
    password: DataSourceConnectPassword | null
  ): Promise<void>
  /** 点「断开」：回到未连接 */
  disconnectDataSourceSession(tabKey: string): Promise<void>
  /** Data Source Tab 关闭：断开并忘掉它的连接，删掉控制台里写的内容 */
  closeDataSourceTab(tabKey: string): Promise<void>
  onDataSourceSessionChanged(cb: (event: DataSourceSessionEvent) => void): () => void
  /**
   * 刷新目录前：SQLite 关掉再重新打开文件（文件被整个替换后也能读到新内容；开着事务时不重开，免得悄悄回滚）；
   * 其余类型不用
   */
  reopenDataSourceSession(tabKey: string): Promise<void>
  /**
   * Files 面板里直接打开 SQLite 文件（临时数据源，不登记、不落盘）；关掉用 closeSqliteFileSession，
   * 所在窗口关闭、页面重载时也一并关掉。打不开（含路径不在授权范围内）即连接断开、显示原因
   */
  openSqliteFileSession(tabKey: string, rootPath: string, filePath: string): Promise<void>
  /** 关掉 Files 面板里直接打开的 SQLite 文件（它没有要删的控制台内容，只断开连接） */
  closeSqliteFileSession(tabKey: string): Promise<void>
  /** 读某个 Data Source Tab 目录的一层（现查；登记的数据源读到的写进表结构缓存） */
  readDataSourceCatalog(tabKey: string, path: CatalogPath): Promise<CatalogResult>
  /** 目录一层的表结构缓存（不访问数据库，先显示它、同时现查）；没有缓存、不缓存的会话为 null */
  peekDataSourceCatalog(tabKey: string, path: CatalogPath): Promise<CatalogResult | null>
  /**
   * 目录各层的表结构缓存（不访问数据库；按层键，同 catalogLayerKey；Files 面板里直接打开的 SQLite 文件为会话内存里的
   * 那份），连同一次读完主体结构还在不在进行：目录按名称筛选时连同已读取的各层一起找。没有缓存、不缓存的会话，各层为空
   */
  peekDataSourceCatalogLayers(tabKey: string): Promise<CatalogCachedLayers>
  /** 一次读完主体结构写进了一批、或读取结束了时推送：进行中的目录筛选重取缓存 */
  onDataSourceCatalogLayersChanged(cb: (event: CatalogLayersEvent) => void): () => void
  /** 翻表的一页（没点排序时按主键排） */
  readDataSourceTablePage(tabKey: string, request: TablePageRequest): Promise<TablePageResult>
  /** 数总行数：另开临时连接；同一个 Tab 新数一次就取消上一次 */
  countDataSourceTableRows(
    tabKey: string,
    table: TableRef,
    where: string
  ): Promise<TableCountResult>
  /** 取消数总行数：叫停服务器上的语句再关掉临时连接 */
  cancelDataSourceTableCount(tabKey: string): Promise<void>
  /** 表与视图以外对象的定义或信息表（现查；读到的写进表结构缓存） */
  readDataSourceObjectDetail(
    tabKey: string,
    path: CatalogPath,
    name: string,
    detail?: string
  ): Promise<ObjectDetail>
  /** 对象定义或信息表的表结构缓存（不访问数据库）；没有为 null */
  peekDataSourceObjectDetail(
    tabKey: string,
    path: CatalogPath,
    name: string,
    detail?: string
  ): Promise<ObjectDetail | null>
  /** 控制台：依次执行各条语句，遇错即停 */
  runDataSourceConsole(tabKey: string, statements: string[]): Promise<ConsoleRun | QueryFailure>
  /** 取消控制台正在执行的语句；叫停失败（如连不上）时交回原因，没在执行或已叫停为 null */
  cancelDataSourceConsole(tabKey: string): Promise<QueryFailure | null>
  /** 登记的数据源执行成功了一些 SQL 语句（控制台与运行配置）时推送（只推给主窗口）：交给补全计数 */
  onDataSourceExecuted(cb: (event: DataSourceExecutedEvent) => void): () => void
  /**
   * 补全用的表结构（库、模式、列与类型、函数、外键等；现查，读到的写进表结构缓存）：范围跟着控制台上下文，searchPath
   * 为控制台连接眼下的。PostgreSQL 给了 database 即读这个库的那份（在它的按库连接上读，searchPath 为那条连接的；表数据的
   * WHERE / ORDER BY 框用于不在控制台所在的库上的表）
   */
  readDataSourceCompletionSchema(
    tabKey: string,
    database?: string
  ): Promise<CompletionSchema | QueryFailure>
  /**
   * 补全用的表结构的缓存（不访问数据库；searchPath 按控制台上下文，见 consoleSearchPath）；没有为 null。PostgreSQL 给了
   * database 即这个库的那份（searchPath 为缓存里的）
   */
  peekDataSourceCompletionSchema(
    tabKey: string,
    database?: string
  ): Promise<CompletionSchema | null>
  /** 数据源补全的使用次数（跨重启保存）；没有为空 */
  getDataSourceCompletionUsage(dataSourceId: string): Promise<CompletionUsage>
  /** 记下数据源补全的使用次数（整份替换）；数据源已移除时不记 */
  setDataSourceCompletionUsage(dataSourceId: string, usage: CompletionUsage): Promise<void>
  /**
   * 控制台上下文（在哪个库上执行；Redis 另为键列表所在的库）：连上后应用完记住的才交回；没有（SQLite、没连上、读不出来）
   * 为 null。之后的变化靠推送
   */
  getDataSourceConsoleContext(tabKey: string): Promise<ConsoleContext | null>
  /** 控制台上下文变了（切换、执行了改它的语句、连上后应用了记住的）时推送 */
  onDataSourceConsoleContextChanged(cb: (event: ConsoleContextEvent) => void): () => void
  /**
   * 切换控制台上下文：先在服务器上执行、再回查并推送（Tab 记住它）；切不过去时交回原因（出错在改 search_path 那一步的
   * 另记下），上下文不变
   */
  switchDataSourceConsoleContext(
    tabKey: string,
    change: ConsoleContextChange
  ): Promise<ConsoleContextFailure | null>
  /** 运行配置对话框「库」的选项：表结构缓存里目录根这一层的库（不访问数据库）；没有为空 */
  peekDataSourceDatabases(dataSourceId: string): Promise<string[]>
  /**
   * 运行配置对话框里的补全：按「数据源 + 库」取表结构缓存（不依赖 Tab），没有时借一个连着的 Data Source Tab 现查；
   * database 为空即数据源的默认库。拿不到为 null
   */
  readDataSourceCompletionFor(
    dataSourceId: string,
    database: string
  ): Promise<CompletionSchema | null>
  /** 控制台里写的内容（跨重启保留；Tab 关闭、所在项目或数据源移除时删掉） */
  getDataSourceConsoleText(tabKey: string): Promise<string>
  /** 写入控制台里写的内容（空串即删掉）；已删掉内容的 Tab 的写入不再收 */
  setDataSourceConsoleText(tabKey: string, text: string): Promise<void>
  /** Tab 记住的界面状态：停在哪一格、上次打开的对象或键、目录的展开（跨重启；同控制台内容随 Tab 删掉） */
  getDataSourceTabUi(tabKey: string): Promise<DataSourceTabUi>
  /** 记下界面状态的改动；已删掉的 Tab 的写入不再收 */
  setDataSourceTabUi(tabKey: string, patch: Partial<DataSourceTabUi>): Promise<void>
  /** 数据源最近打开的对象或键（新→旧，它的各个 Tab 共用） */
  getDataSourceRecents(dataSourceId: string): Promise<DataSourceOpened[]>
  /** 打开了一个对象或键：放到最近打开的最前，交回新的列表 */
  pushDataSourceRecent(dataSourceId: string, opened: DataSourceOpened): Promise<DataSourceOpened[]>
  /** 已不在的从最近打开里去掉，交回新的列表 */
  dropDataSourceRecent(dataSourceId: string, opened: DataSourceOpened): Promise<DataSourceOpened[]>
  /** 导出前选保存位置：在下载目录弹保存对话框（挂在调用方的窗口上），默认文件名为 fileName 加格式的扩展名；取消为 null */
  pickDataSourceExportFile(fileName: string, format: ExportFormat): Promise<string | null>
  /** 导出整张表到已选好的 file：带当前的筛选和排序 */
  exportDataSourceTable(
    tabKey: string,
    request: TableExportRequest,
    format: ExportFormat,
    file: string
  ): Promise<ExportResult>
  /** Redis：SCAN 列出键（最多 1 万个），pattern 为空即全部 */
  scanRedisKeys(tabKey: string, pattern: string): Promise<RedisKeyList>
  /** Redis：一个键的类型、剩余过期时间与值 */
  readRedisKey(tabKey: string, key: string): Promise<RedisKeyResult>
  /** Redis：键还在不在（恢复上次的键、点最近打开时核对） */
  hasRedisKey(tabKey: string, key: string): Promise<boolean | RedisFailure>
  /** Redis 控制台：依次执行各行命令，遇错即停 */
  runRedisCommands(tabKey: string, lines: string[]): Promise<RedisCommandResult[] | RedisFailure>
  /** Redis：库的个数与各库的键数（键列表顶栏的库编号下拉） */
  readRedisDatabases(tabKey: string): Promise<RedisDatabasesResult>
  /** Redis 控制台补全用的命令名（服务器的命令表：COMMAND DOCS，Redis 7 以前为 COMMAND；大写、排好序） */
  readRedisCommands(tabKey: string): Promise<string[] | RedisFailure>
  /** 导出控制台已取回的结果到已选好的 file */
  exportDataSourceRows(
    kind: SqlKind,
    result: ResultSet,
    format: ExportFormat,
    file: string
  ): Promise<ExportResult>

  // —— 服务器（Server，ADR-0038） ——
  getServers(): Promise<ServerNode[]>
  /** `~/.ssh/config`（含 Include）里可直接连接的主机，连接信息按 `ssh -G` 解析 */
  listSshConfigHosts(): Promise<SshConfigHost[]>
  /** 登记服务器：每项都新增一台（连接目标与已登记的重复也照样登记，提交前已确认过），返回新登记的 id */
  addServers(inputs: ServerInput[]): Promise<ServerAddResult>
  updateServer(id: string, input: ServerInput): Promise<ServerNode[]>
  /** 移除服务器：关闭连到它的全部 SSH Terminal，删除记住的密码 */
  removeServer(id: string): Promise<ServerNode[]>
  /** 记录「打开」某服务器（更新 lastOpenedAt） */
  touchServer(id: string): Promise<ServerNode[]>
  /** 选择私钥文件（默认定位到 `~/.ssh`）；取消返回 null */
  pickSshIdentityFile(): Promise<string | null>
  /** 测试连接：登录后立即退出；同一时刻只测一个，新测试会取消旧的 */
  testServerConnection(input: ServerTestInput): Promise<ConnectionTestResult>
  /** 取消进行中的测试连接（对话框关闭时） */
  cancelServerTest(): Promise<void>
  // —— WSL 项目的连接（docs/prd/wsl-project.md） ——
  /** 某个发行版的连接状态（Git / Files 面板挂载时取一次，之后靠推送） */
  getWslState(distro: string): Promise<WslConnectionState>
  /** 「重新连接」：清掉失败状态后重连 */
  reconnectWsl(distro: string): Promise<void>
  /** 某个发行版的连接状态有变化 */
  onWslStateChanged(cb: (event: WslStateEvent) => void): () => void
  /** 某台服务器状态连接的当前状态（Status Tab 挂载时取一次，之后靠推送） */
  getServerStatus(serverId: string): Promise<ServerStatusState>
  /** 点「连接」/「重新连接」：建立状态连接 */
  connectServerStatus(serverId: string): Promise<void>
  /** 点「断开」：结束状态连接（曲线保留） */
  disconnectServerStatus(serverId: string): Promise<void>
  /** 某台服务器的状态有变化（每帧一次） */
  onServerStatusChanged(cb: (event: ServerStatusEvent) => void): () => void
  // —— 服务器文件（Server 的 Files Tab，ADR-0041） ——
  /** 某台服务器文件连接的当前状态（Files Tab 挂载时取一次，之后靠推送） */
  getServerFilesState(serverId: string): Promise<ServerFilesState>
  /** 点「连接」/「重新连接」：建立文件连接 */
  connectServerFiles(serverId: string): Promise<void>
  /** 点「断开连接」：结束文件连接，中止进行中的传输 */
  disconnectServerFiles(serverId: string): Promise<void>
  onServerFilesStateChanged(cb: (event: ServerFilesStateEvent) => void): () => void
  serverFilesListDir(serverId: string, dir: string): Promise<FilesDirEntry[]>
  /** 条目信息（跟随符号链接）；不存在为 null */
  serverFilesStat(serverId: string, path: string): Promise<FilesStat | null>
  /** 打开服务器上的文件；force = 超过预览上限时「仍然打开」。新的打开会取消旧的（旧的返回 canceled） */
  serverFilesRead(serverId: string, path: string, force: boolean): Promise<ServerFilesReadResult>
  /** 取消进行中的打开 */
  serverFilesCancelRead(serverId: string): Promise<void>
  onServerFilesReadProgress(cb: (progress: ServerFilesReadProgress) => void): () => void
  /** 保存文本：base 为载入时的修改时间与大小，服务器上的文件变了就不写、带回冲突 */
  serverFilesWrite(
    serverId: string,
    path: string,
    content: string,
    base: { mtimeMs: number; size: number }
  ): Promise<ServerFilesWriteResult>
  serverFilesCreate(
    serverId: string,
    dir: string,
    name: string,
    kind: 'file' | 'directory'
  ): Promise<FilesDirEntry>
  serverFilesRename(serverId: string, path: string, newName: string): Promise<{ path: string }>
  /** 移到 destDir 下（SFTP 跨目录改名）；目标处已有同名条目且 replace 为假时给 conflict */
  serverFilesMove(
    serverId: string,
    path: string,
    destDir: string,
    replace: boolean
  ): Promise<FilesTransferResult>
  /** 删除（不可恢复）；文件夹连同内容 */
  serverFilesDelete(serverId: string, path: string): Promise<void>
  /** 上传完成等：该服务器的文件树应重新读已展开的目录 */
  onServerFilesEntriesChanged(cb: (serverId: string) => void): () => void
  serverFilesGetUi(serverId: string): Promise<FilesUiState>
  serverFilesSetUi(serverId: string, patch: Partial<FilesUiState>): Promise<FilesUiState>
  /** 把本机文件 / 文件夹上传到服务器上的 remoteDir（进传输队列） */
  serverFilesUpload(serverId: string, remoteDir: string, localPaths: string[]): Promise<void>
  /** 弹系统对话框选本机文件或文件夹（可多选），再上传到 remoteDir */
  serverFilesUploadPick(
    serverId: string,
    remoteDir: string,
    kind: 'file' | 'directory'
  ): Promise<void>
  /** 下载：单个文件弹保存对话框，文件夹或多项选目标目录（取消即不下载） */
  serverFilesDownload(serverId: string, entries: FilesEntryRef[]): Promise<void>
  getServerTransfers(serverId: string): Promise<ServerTransfer[]>
  onServerTransfersChanged(cb: (event: ServerTransfersEvent) => void): () => void
  cancelServerTransfer(serverId: string, id: string): Promise<void>
  /** 关掉一项失败的传输 */
  dismissServerTransfer(serverId: string, id: string): Promise<void>
  /** 传输遇到同名文件，需要用户选择替换或跳过 */
  onTransferConflictRequest(cb: (request: TransferConflictRequest) => void): () => void
  /** 某次同名询问已失效（传输被取消），渲染端应关掉对应弹窗 */
  onTransferConflictDismiss(cb: (id: string) => void): () => void
  respondTransferConflict(response: TransferConflictResponse): void
  /** 上报服务器上有未保存修改的文件数（服务器上的文件手动保存；退出确认用） */
  reportUnsavedServerFiles(count: number): void
  /** 主进程改了服务器列表（如移除后）时推送 */
  onServersChanged(cb: (servers: ServerNode[]) => void): () => void
  /** 内置 SSH 连接的一次提问需要用户回答（主机指纹、密码、私钥口令、交互式提问） */
  onSshPromptRequest(cb: (request: SshPromptRequest) => void): () => void
  /** 某次提问已失效（连接已结束），渲染端应关掉对应弹窗 */
  onSshPromptDismiss(cb: (id: string) => void): () => void
  respondSshPrompt(response: SshPromptResponse): void

  // —— 运行时（slice 3+） ——
  run(target: RunTarget): Promise<void>
  stop(key: string): Promise<void>
  writeStdin(key: string, data: string): void
  resize(key: string, cols: number, rows: number): void
  /** 焦点进出终端（xterm）时上报：主进程据此把与 shell 冲突的快捷键让出去（见 ADR-0013） */
  setTerminalFocused(focused: boolean): void
  /** 拉取某会话的屏幕快照（切换选择/刷新时回填控制台；含累计流长度用于去重） */
  getSessionBuffer(key: string): Promise<SessionBufferSnapshot>
  /** 清空某会话的控制台输出（进程继续跑；换代 sid，bytes 归零） */
  clearSessionOutput(key: string): Promise<void>
  /** 当前所有活跃/已结束但保留的会话快照 */
  getSessions(): Promise<SessionState[]>
  /** 数据源上的配置某次运行的结果（运行会话正文挂载时取一次，之后靠推送）；还没有结果时为 null */
  getDataSourceRunOutput(key: string): Promise<DataSourceRunOutput | null>
  /** 数据源上的配置的运行结果变了（开始运行时清空、执行完交回完整结果） */
  onDataSourceRunOutput(cb: (e: DataSourceRunOutputEvent) => void): () => void
  /** 命令型配置上次运行时填的参数值（参数框预填用）；没填过为空对象 */
  getRunParams(configId: string): Promise<RunParams>
  /** 记下这次运行填的参数值（整份替换；配置已不在时不记） */
  setRunParams(configId: string, params: RunParams): Promise<void>

  // —— 终端（Terminal，自由 shell） ——
  /**
   * 在项目根目录起一个交互 shell 的 Terminal，返回其会话键。
   * 传入 key 则用该键（懒 spawn / 对账）；已存在则原样返回。
   */
  /** cwd 限项目内目录（越界/失效回落项目根；不随壳持久化——重启回项目根） */
  openTerminal(projectPath: string, key?: string, cwd?: string): Promise<string>
  /**
   * 在某左树条目（Project 或 Server）下开一个连到 serverId 的 SSH Terminal，返回其会话键。
   * 同 openTerminal 的约定：不传 key 即新开并立即连接；传 key 是恢复跨重启的壳——只建会话、
   * 提示按回车连接，已存在则原样返回。cwd：登录后进入服务器上的这个目录（不随壳持久化）。
   */
  openSshTerminal(ownerKey: string, serverId: string, key?: string, cwd?: string): Promise<string>
  /** 读取工作台 UI 快照（ADR-0008） */
  getWorkspaceUi(): Promise<WorkspaceUiState>
  /** 整表覆写工作台 UI（渲染端为真相源，变更即写） */
  setWorkspaceUi(state: WorkspaceUiState): Promise<WorkspaceUiState>
  /**
   * 关闭一个 Tab 对应的会话（Run Session 或 Terminal）：
   * 运行中则先 SIGTERM 温和停止（超时升级 SIGKILL），随即弃掉会话与输出。
   */
  closeSession(key: string): Promise<void>
  /** 当前所有活跃 Terminal（供渲染端重建 Tab，如 dev 热重载后） */
  getTerminals(): Promise<TerminalInfo[]>

  // —— 命令型配置（slice 6；本机、服务器上或数据源上） ——
  createCommandConfig(input: EditableRunConfigInput): Promise<TreeSnapshot>
  updateCommandConfig(config: EditableRunConfig): Promise<TreeSnapshot>
  deleteConfig(id: string): Promise<TreeSnapshot>
  /** 重排某左树条目（Project / Server / Data Source）下配置的顺序 */
  reorderConfigs(ownerKey: string, orderedIds: string[]): Promise<TreeSnapshot>
  /**
   * 为命令型配置挑选工作目录。仅放行已登记项目；
   * 返回写入表单的 cwd（项目根下为相对路径，否则绝对；根目录本身为空串）；取消为 null。
   */
  pickConfigCwd(projectPath: string, currentCwd?: string): Promise<string | null>
  /** 把一条探测脚本晋升为引用型配置（选中即入列，不必等运行）；返回更新后的树 */
  promoteScript(
    projectPath: string,
    dir: string,
    source: DiscoverSource,
    scriptName: string
  ): Promise<ProjectNode[]>

  // —— 外链 ——
  /** 在系统默认浏览器打开 http/https 链接（终端可点击链接） */
  openExternal(url: string): Promise<void>
  /** 用系统默认应用打开本地路径（Files「在其他应用中打开」、项目「打开文件夹」等） */
  openPath(path: string): Promise<void>
  /** 在系统文件管理器中定位并选中该文件（「在文件夹中显示」） */
  revealInFolder(path: string): Promise<void>
  /** 探测当前已安装的外部桌面工具（项目「打开于」子菜单，字母序） */
  listOpenInApps(): Promise<OpenInAppId[]>
  /** 在外部桌面工具中打开已登记项目根；未装或失败时返回 ok:false */
  openInApp(id: OpenInAppId, projectPath: string): Promise<OpenInAppResult>

  // —— Preview Window（预览窗口） ——
  /** 「上一级」：把本窗口的根换成 root（主进程换授权与监听）；非预览窗口调用返回 false */
  previewSetRoot(root: string): Promise<boolean>
  /** 「添加为项目」：未登记则登记、已登记则聚焦，并显示主窗口选中它；返回是否已是登记项目 */
  previewAddProject(root: string): Promise<{ registered: boolean }>
  /** 主窗口项目菜单「在新窗口中打开」：以该已登记项目根开一个 Preview Window（未登记则忽略） */
  previewOpenRoot(projectPath: string): Promise<void>
  /** 页面已订阅 onPreviewOpenFile：返回加载期间系统带来、落在本窗口树里的文件（规范化逻辑路径），之后改为推送 */
  previewReady(): Promise<string[]>
  /** 系统带来的文件落在本窗口的树里：在本窗口打开（规范化逻辑路径） */
  onPreviewOpenFile(cb: (file: string) => void): () => void

  // —— 系统集成（设置「系统集成」栏；External Open 入口） ——
  getSystemIntegration(): Promise<SystemIntegrationState>
  /** 安装 / 移除某项系统入口；失败时 ok:false 并附带最新状态 */
  applySystemIntegration(
    id: SystemIntegrationFeatureId,
    enable: boolean
  ): Promise<SystemIntegrationApplyResult>

  // —— 压缩窗口（docs/prd/compress.md）；只在压缩窗口里调用 ——
  /** 按勾选预览：内容特征（决定勾选框是否出现）与将装入的文件个数、字节数 */
  compressScan(options: CompressOptions): Promise<CompressScanResponse>
  /** 位置里是否已有同名包（name 不含 .zip） */
  compressTargetExists(dir: string, name: string): Promise<boolean>
  /** 系统文件夹选择器（挂在压缩窗口上）；取消返回 null */
  compressPickDir(defaultPath: string): Promise<string | null>
  /** 开始压缩：结束（完成 / 取消 / 失败）时返回；完成即由主进程关窗 */
  compressStart(request: CompressStartRequest): Promise<CompressResult>
  compressCancel(): Promise<void>
  onCompressProgress(cb: (percent: number) => void): () => void

  // —— Files Tab ——
  filesListDir(projectPath: string, dirPath: string): Promise<FilesDirEntry[]>
  filesFilterTree(projectPath: string, query: string): Promise<FilesTreeFilterResult>
  filesInvalidateIndex(projectPath: string): Promise<void>
  /** 条目信息（跟随符号链接）；不存在（含断链）为 null，同 serverFilesStat */
  filesStat(projectPath: string, filePath: string): Promise<FilesStat | null>
  filesRead(projectPath: string, filePath: string): Promise<FilesReadResult>
  filesWrite(
    projectPath: string,
    filePath: string,
    content: string
  ): Promise<{ mtimeMs: number; size: number }>
  /** 文件在 HEAD 的基线文本（编辑器 gutter diff）；无基线（非仓库 / 未跟踪 / 二进制 / 超限）为 null */
  filesHeadText(projectPath: string, filePath: string): Promise<string | null>
  /** 超大位图首屏：适配视口的预览图（缓存命中即返，否则 sharp 缩小解码） */
  filesImagePreview(projectPath: string, filePath: string): Promise<FilesImagePreview>
  /** 超大位图瓦片金字塔：缓存命中即返，否则生成后返回（秒级） */
  filesImagePyramid(projectPath: string, filePath: string): Promise<FilesImagePyramid>
  /** 在 dirPath 下新建文件 / 文件夹；重名或名称非法时抛错 */
  filesCreate(
    projectPath: string,
    dirPath: string,
    name: string,
    kind: 'file' | 'directory'
  ): Promise<FilesDirEntry>
  /** 就地重命名（不跨目录移动）；返回新逻辑路径 */
  filesRename(projectPath: string, entryPath: string, newName: string): Promise<{ path: string }>
  /** 移入系统回收站（文件或目录） */
  filesTrash(projectPath: string, entryPath: string): Promise<void>
  /**
   * 把 source（任一授权根内、不是根自身）移到 destDir 下；目标处已有同名条目且 replace 为假时给 conflict，
   * replace 时原有条目先移到回收站（WSL 里直接删除）
   */
  filesMove(
    projectPath: string,
    source: string,
    destDir: string,
    replace: boolean
  ): Promise<FilesTransferResult>
  /** 把 source（可在根外，如 Finder 拖进来的）复制到 destDir 下；复制回原处自动编号，其余同 filesMove */
  filesCopy(
    projectPath: string,
    source: string,
    destDir: string,
    replace: boolean
  ): Promise<FilesTransferResult>
  /**
   * 「复制」「剪切」「复制文件」：把文件 / 文件夹本身放进系统剪贴板（只放行授权根内）；
   * cut 为真即记下这一批，粘贴时剪贴板里仍是它们就移动
   */
  filesCopyToClipboard(paths: string[], cut: boolean): Promise<void>
  /** 粘贴：系统剪贴板里的文件（逻辑路径；没有文件即空），cut 为真即剪切的那一批（读过即撤掉剪切） */
  filesReadClipboard(): Promise<{ paths: string[]; cut: boolean }>
  /** 剪切还在等粘贴的那一批（先核对剪贴板，已被别处换掉即撤掉）；没有即空 */
  filesCutPaths(): Promise<string[]>
  /** 剪切的那一批变了（剪切、粘贴、别处复制了东西）：被剪切的行淡显 */
  onFilesCutChanged(cb: (paths: string[]) => void): () => void
  /** 从文件树拖出：交给系统原生文件拖拽（在 dragstart 里调，只放行授权根内） */
  filesStartDrag(paths: string[]): void
  /** 「压缩」：为所选条目开一个压缩窗口（只放行授权根内） */
  filesCompress(paths: string[]): Promise<void>
  filesGetUi(projectPath: string): Promise<FilesUiState>
  filesSetUi(projectPath: string, patch: Partial<FilesUiState>): Promise<FilesUiState>
  /** 项目文件树相关磁盘变化：渲染端应重拉已缓存目录并同步当前打开文件 */
  onFilesChanged(cb: (projectPath: string) => void): () => void

  // —— 内容搜索（Content Search） ——
  /** 启动搜索（自动终止进行中的旧搜索）；结果经 onContentSearchEvent 按 seq 流式推送 */
  contentSearchStart(
    projectPath: string,
    query: string,
    options: ContentSearchOptions,
    seq: number
  ): Promise<void>
  contentSearchStop(): Promise<void>
  onContentSearchEvent(cb: (e: ContentSearchEvent) => void): () => void

  // —— 事件订阅（返回取消函数） ——
  onTreeChanged(cb: (tree: ProjectNode[]) => void): () => void
  onSessionOutput(cb: (e: SessionOutput) => void): () => void
  onSessionStatus(cb: (e: SessionState) => void): () => void
  /** 会话被彻底销毁（配置删除/对账/项目移除），渲染端应清除其状态 */
  onSessionRemoved(cb: (key: string) => void): () => void
  /** 主进程 before-input-event 命中的应用快捷键 */
  onAppShortcut(cb: (shortcut: AppShortcut) => void): () => void
  /** External Open：主进程已登记项目，渲染端选中并滚入视口 */
  onProjectExternalOpen(cb: (focusPath: string) => void): () => void

  // —— 应用内更新 ——
  /** 任务登记处的全量快照（渲染端重载后接上） */
  getTasks(): Promise<TaskInfo[]>
  onTasksChanged(cb: (tasks: TaskInfo[]) => void): () => void
  cancelTask(id: string): Promise<void>
  hideTask(id: string): Promise<void>
  /** 找回：不再算被隐藏 */
  revealTask(id: string): Promise<void>
  /** 关掉一个失败的 */
  dismissTask(id: string): Promise<void>
  getAppUpdateState(): Promise<AppUpdateState>
  /** @param force 为 true 时绕过进入关于的冷却，用于手动「检查更新」 */
  checkAppUpdates(force?: boolean): Promise<AppUpdateState>
  /** 顶栏更新按钮：安装或打开 Release */
  performAppUpdateAction(): Promise<{ startedInstall: boolean }>
  /** 上次点「立即更新」退出时运行中的配置 id；取一次即清空 */
  takeRunsToRerun(): Promise<string[]>
  onAppUpdateState(cb: (state: AppUpdateState) => void): () => void
  /** 仅未包装开发（顶栏绿色按钮）：读工作区 CHANGELOG.md 生成更新弹窗的本地预览 */
  getDevChangelogPreview(): Promise<DevUpdatePreview>
  /**
   * 仅未包装开发（顶栏绿色按钮）：预览弹窗的「重启并更新」，走与真实更新同一套退出确认、记下运行中的配置与退出清理，
   * 只是没有更新可装（退出后不重开）
   */
  performDevUpdateAction(): Promise<void>
}
