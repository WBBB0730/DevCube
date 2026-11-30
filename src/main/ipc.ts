import { app, ipcMain, BrowserWindow, clipboard, nativeImage, shell } from 'electron'
import { debounce } from 'es-toolkit'
import { homedir } from 'node:os'
import { join, posix } from 'node:path'
import { IPC } from '../shared/ipc'
import { configKey, residentDataSourceTabKey } from '../shared/runnable'
import { isOpenInAppId } from '../shared/open-in-app'
import { isSystemIntegrationFeatureId } from '../shared/system-integration'
import { isExternalLink } from '../shared/external-link'
import { normalizePath } from '../shared/files-path'
import { canonicalWslPath, wslDistroOf } from '../shared/wsl-path'
import type { WslStateEvent } from '../shared/wsl'
import { applySystemIntegration, getSystemIntegrationState } from './system-integration'
import type { DiscoverSource } from '../shared/discover-source'
import type {
  AppPrefs,
  EditableRunConfig,
  EditableRunConfigInput,
  ProjectCloneResult,
  ProjectSortPrefs,
  RunTarget,
  ServerAddResult,
  TreeSnapshot,
  WindowsShellOption
} from '../shared/types'
import type { CatalogPath } from '../shared/data-source-catalog'
import type { DataSourceOpened, DataSourceTabUi } from '../shared/data-source-ui'
import type { RunParams } from '../shared/run-params'
import type { PanelSizesPatch } from '../shared/panel-sizes'
import type { ConsoleContextChange } from '../shared/data-source-context'
import type {
  CompletionUsage,
  ExportResult,
  ResultSet,
  TableExportRequest,
  TablePageRequest,
  TableRef
} from '../shared/data-source-query'
import { exportFileName, type ExportFormat } from '../shared/data-source-export'
import { exportResultRows } from './data-source-export'
import {
  dataSourceConnectionChanged,
  type DataSourceAddResult,
  type DataSourceConnectPassword,
  type DataSourceInput,
  type DataSourceTestInput,
  type SqlKind
} from '../shared/data-source'
import { serverConnectionChanged, type ServerInput, type ServerTestInput } from '../shared/server'
import type { SshPromptResponse } from '../shared/ssh-connect'
import type { GitHubCreateRepoInput } from '../shared/github'
import type { TransferConflictResponse } from '../shared/server-files'
import { dataSourceEntryKey, serverEntryKey } from '../shared/tree-entry'
import { resolveClonePath, type GitCloneInput } from '../shared/git-clone'
import { gitTaskTitle } from '../shared/git-task'
import { listOpenInApps, openInApp } from './open-in-app'
import {
  resolveRepoSettings,
  type GitAction,
  type GitActionResult,
  type GitDetailsRequest,
  type GitDiffRequest,
  type GitLoadOptions,
  type GitRepoSettings,
  type GitRevalidateScope,
  type GitUiState,
  type GitViewPrefs
} from '../shared/git'
import { cwdFromPickedDir, findGitBash, resolveCwd } from './command'
import {
  createCommandConfig,
  deleteConfig,
  deleteConfigsOf,
  promoteScript,
  reconcileConfigs,
  reorderConfigs,
  saveRunParams,
  updateCommandConfig
} from './configs'
import { pickDirectory, pickFile, pickPaths, pickSavePath } from './dialogs'
import { respondSshPrompt, setSshPromptSink } from './ssh-prompts'
import { passwordUnavailableReason } from './secrets'
import {
  addDataSource,
  dropDataSourceRecent,
  findDataSource,
  forgetDataSourcePlaces,
  listDataSourceNodes,
  pushDataSourceRecent,
  removeDataSource,
  saveDataSourceCompletionUsage,
  setDataSourceShownDatabases,
  touchDataSource,
  updateDataSource
} from './data-sources'
import { cancelDataSourceTest, testDataSourceConnection } from './data-source-connect'
import { getDataSourceRunOutput } from './data-source-runs'
import {
  cancelDataSourceConsole,
  cancelDataSourceTableCount,
  closeDataSourceSession,
  connectDataSourceSession,
  connectSqliteFileSession,
  countDataSourceTableRows,
  disconnectDataSourceSession,
  disposeDataSourceSessions,
  exportDataSourceTable,
  getDataSourceConsoleContext,
  getDataSourceSession,
  hasRedisKey,
  peekDataSourceCatalog,
  peekDataSourceCatalogLayers,
  peekDataSourceCompletionSchema,
  peekDataSourceDatabases,
  peekDataSourceObjectDetail,
  readDataSourceCatalog,
  readDataSourceCompletionFor,
  readDataSourceCompletionSchema,
  readDataSourceObjectDetail,
  readDataSourceTablePage,
  readRedisCommands,
  readRedisDatabases,
  readRedisKey,
  reopenDataSourceSession,
  resetDataSourceSessions,
  runDataSourceConsole,
  runRedisCommands,
  scanRedisKeys,
  setDataSourceSessionSink,
  switchDataSourceConsoleContext,
  updateDataSourceSessionsPassword,
  updateDataSourceSessionsShown
} from './data-source-sessions'
import {
  addServers,
  cancelServerTest,
  findServer,
  listServerNodes,
  listSshConfigHosts,
  removeServer,
  testServerConnection,
  touchServer,
  updateServer
} from './servers'
import { reorderEntries, setEntryPinned } from './tree-order'
import {
  connectServerStatus,
  disconnectServerStatus,
  disposeServerStatus,
  getServerStatus,
  resetServerStatus,
  setServerStatusSink
} from './server-status'
import {
  cancelServerFileRead,
  cancelServerTransfer,
  connectServerFiles,
  createServerEntry,
  deleteServerEntry,
  disconnectServerFiles,
  disposeServerFiles,
  dismissServerTransfer,
  downloadFromServer,
  getServerFilesState,
  getServerTransfers,
  listServerDir,
  moveServerEntry,
  readServerFile,
  renameServerEntry,
  resetServerFiles,
  respondTransferConflict,
  setServerFilesSink,
  setUnsavedServerFileCount,
  statServerPath,
  uploadToServer,
  writeServerFile
} from './server-files'
import { checkCloneTarget, runClone } from './git-clone'
import {
  addProjectByPath,
  createAndAddProject,
  pickAndAddProject,
  rememberProjectParentDir,
  removeProject,
  touchProject
} from './projects'
import {
  closeSession,
  disposeSession,
  disposeSshTerminalsForServer,
  disposeTerminalsForEntry,
  clearSessionOutput,
  getSessionBuffer,
  getSessions,
  getTerminals,
  openSshTerminal,
  openTerminal,
  resize,
  run,
  setRunnerWindow,
  stop,
  writeStdin
} from './runner'
import {
  deleteFilesUi,
  deleteGitSettings,
  deleteGitUi,
  deleteDataSourceTabState,
  deleteTerminalShells,
  getDataSourceCompletionUsage,
  getDataSourceConsole,
  getDataSourceRecents,
  getDataSourceTabUi,
  deleteWorkspaceUiForEntry,
  getConfigs,
  getRunParams,
  getFilesUi,
  getGitSettings,
  gitSettingsRepoPaths,
  getGitUi,
  getGitViewPrefs,
  getAppPrefs,
  getProjectSortPrefs,
  getProjects,
  getWorkspaceUi,
  setDataSourceConsole,
  setDataSourceTabUi,
  setAppPrefs,
  setFilesUi,
  setGitSettings,
  setGitUi,
  setGitViewPrefs,
  setProjectSortPrefs,
  setWorkspaceUi
} from './store'
import { applyTheme } from './theme'
import { persistLayoutMemory, resetLayoutMemory, updatePanelSizes } from './layout-memory'
import {
  assertFilesRoot,
  copyEntry,
  createEntry,
  filesSysPath,
  filterFilesTreeQuery,
  imagePreviewEntry,
  imagePyramidEntry,
  listDir,
  moveEntry,
  readFileEntry,
  readHeadText,
  renameEntry,
  sanitizeFilesUi,
  statEntry,
  trashEntry,
  writeFileEntry
} from './files'
import { invalidateFilesIndex } from './files-index'
import { startContentSearch, stopContentSearch } from './content-search'
import type { ContentSearchOptions } from '../shared/content-search'
import type { FilesEntryRef, FilesUiState } from '../shared/files'
import type { WorkspaceUiState } from '../shared/workspace'
import { buildTree, clearProjectWorktreeOf, setProjectWorktreeOf } from './tree'
import { isAppQuitting } from './app-shutdown'
import {
  getDetails,
  getFileDiff,
  getFileBinary,
  getRepoConfig,
  getTagDetails,
  loadRepo
} from './git-data'
import { runGitAction } from './git-actions'
import { startTaskDockProgress } from './task-dock'
import { tasks, type TaskOutcome } from './tasks'
import { invalidateWorkingTree } from './git-working-tree'
import {
  cancelGitHubLogin,
  createGitHubRepo,
  getCheckRuns,
  getCommitChecks,
  getDevCubeStarred,
  getGitHubAccount,
  hasGitHubRepo,
  listGitHubOrgs,
  listGitHubRepos,
  loginGitHub,
  logoutGitHub,
  starDevCube
} from './github'
import { getRemoteWebUrl } from './git-remote-web'
import { syncProjectWatchers } from './project-watchers'
import {
  clearRepoRootCache,
  execGit,
  findGit,
  forgetMissingGit,
  mainWorktreePathOf
} from './git-exec'
import {
  forgetProjectRepos,
  getProjectRepos,
  getWatchedRepos,
  isFullyDiscovered,
  orphanedRepoPaths,
  revalidateOwnRepo,
  revalidateProjectRepos,
  toGitRepo
} from './git-repos'
import {
  checkAppUpdates,
  getAppUpdateState,
  getDevChangelogPreview,
  performUpdateButtonAction,
  quitForUpdate,
  startAppUpdater,
  takeRunsToRerun
} from './app-updater'
import { confirmQuitIfNeeded } from './quit-confirm'
import { markQuitAllowed } from './app-shutdown'
import { isPathUnderGrantedRoot } from './files-roots'
import { toSysPath } from './sys-path'
import {
  disconnectWslWithoutProject,
  getWslState,
  onWslState,
  reconnectWsl,
  restartWslIdleTimers,
  setWslCurrentEntry,
  watchWslMainWindow
} from './wsl'
import { forgetWslDiscovery, refreshWslDiscovery } from './wsl-discovery'
import type { DiscoveryChange } from './discovery'
import {
  ensureDiscoveryDirsScanned,
  forgetDiscoveryDirs,
  listedDiscoveryDirs,
  noteDiscoveryChange,
  onDiscoveryDirsChange,
  scanDiscoveryDirs
} from './discovery-dirs'
import {
  openPreviewWindowForRoot,
  resetPreviewWindowsGeometry,
  setPreviewWindowRoot,
  takePreviewQueuedFiles
} from './preview-window'
import {
  cancelCompress,
  compressTargetExists,
  openCompressWindow,
  scanForCompress,
  startCompress
} from './compress'
import { normalizeCompressOptions } from '../shared/compress'
import { pendingCutPaths, putFilesOnClipboard, takeClipboardFiles } from './clipboard-file'
import appIcon from '../../resources/icon.png?asset'
import { setTerminalFocused } from './app-shortcuts'
import { bringToFront, broadcast, resetWindowGeometry } from './app-window'

let mainWindow: BrowserWindow | null = null
/** 没有主窗口时（只开着预览窗口 / macOS 全关）由 index 提供建窗；工作台已预置当前项目 */
let mainWindowFactory: (() => BrowserWindow) | null = null

/** 渲染端交来的逻辑路径里落在授权根内的那些，转成系统路径（「在其他应用中打开」等同一口径） */
function grantedSysPaths(paths: readonly string[]): string[] {
  return paths.filter(isPathUnderGrantedRoot).map((p) => toSysPath(normalizePath(p)))
}

function liveMainWindow(): BrowserWindow | null {
  return mainWindow && !mainWindow.isDestroyed() ? mainWindow : null
}

/** 「重启并更新」前的退出确认（运行会话、文件传输等）：通过即放行这次退出，before-quit 不再问。 */
async function confirmQuitForUpdate(): Promise<boolean> {
  const ok = await confirmQuitIfNeeded(mainWindow)
  if (ok) markQuitAllowed()
  return ok
}

/** Git 动作结果 → 它那个 Task 的终局（提交不在远程这类追问不算失败）。 */
function taskOutcomeOf(result: GitActionResult): TaskOutcome {
  if (result.status === 'error') return { status: 'failed', errors: result.errors }
  if (result.status === 'canceled') return { status: 'canceled' }
  return { status: 'ok' }
}

/**
 * 关掉 Data Source Tab（用户关 Tab、所在项目被移除）：断开并忘掉连接，删掉控制台里写的内容与记住的界面状态（此后渲染端
 * 卸载控制台时晚到的写入不再收，见 deleteDataSourceTabState）。
 */
function closeDataSourceTabs(tabKeys: string[]): void {
  for (const tabKey of tabKeys) closeDataSourceSession(tabKey)
  deleteDataSourceTabState(tabKeys)
}

/** 连到数据源 id 的各个 Data Source Tab 的键：常驻的与另开的（含开在项目里的）。 */
function dataSourceTabKeys(id: string): string[] {
  const opened = Object.values(getWorkspaceUi().terminalsByEntry)
    .flat()
    .filter((shell) => shell.dataSourceId === id)
    .map((shell) => shell.id)
  return [residentDataSourceTabKey(dataSourceEntryKey(id)), ...opened]
}

/** 主动向渲染端推送最新树（供文件监听 / 自动删除等 main 侧变更使用）。 */
export function emitTree(): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(IPC.treeChanged, buildTree())
  }
}

/** 左树三类条目的全量快照（跨类的改动一并返回）。 */
function treeSnapshot(): TreeSnapshot {
  return { tree: buildTree(), servers: listServerNodes(), dataSources: listDataSourceNodes() }
}

/**
 * 某仓库的内容变化（.git 变动 / git 动作完成）：先作废工作区快照，再通知渲染端软刷新其图谱。
 * 处理器在返回前 await 它：通知先于结果送达渲染端（动作的软刷新据此后发先至、落地后才收遮罩）。
 */
async function emitGitChanged(repoPath: string): Promise<void> {
  await invalidateWorkingTree(repoPath)
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(IPC.gitChanged, repoPath)
  }
}

/**
 * 重新发现项目的仓库（范围见 GitAPI.gitRevalidate）：清单变了则对齐 watcher（监听根与另起的 gitdir 订阅可能
 * 跟着变）并通知渲染端重取清单。返回是否变了。
 */
async function revalidateRepos(
  projectPath: string,
  scope: GitRevalidateScope = 'all'
): Promise<boolean> {
  const { changed } = await (scope === 'own'
    ? revalidateOwnRepo(projectPath)
    : revalidateProjectRepos(projectPath))
  if (!changed) return false
  await refreshProjectWatchers()
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(IPC.gitReposChanged, projectPath)
  }
  return true
}

/** 某项目工作区文件变化：作废文件名索引，并通知 Files Tab 重拉已缓存目录 / 同步打开文件。 */
function emitFilesChanged(projectPath: string): void {
  invalidateFilesIndex(projectPath)
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(IPC.filesChanged, projectPath)
  }
}

/**
 * External Open（运行中）：登记（或命中已登记）后对齐 watcher，并推送渲染端选中。
 * 主窗口不存在时把当前项目预置进工作台再建窗（bootstrap 快照直接带出选中，不依赖事后推送）。
 * 返回该路径是否在调用前就已登记。
 */
export function openProjectFromExternal(path: string): { registered: boolean } {
  const registered = getProjects().some((p) => p.path === canonicalWslPath(path))
  const focusPath = addProjectByPath(path)
  if (focusPath === null) return { registered }
  refreshWatchers()
  const win = liveMainWindow()
  if (win) {
    bringToFront(win)
    win.webContents.send(IPC.projectExternalOpen, focusPath)
  } else if (mainWindowFactory) {
    setWorkspaceUi({ ...getWorkspaceUi(), currentEntryKey: focusPath, selectedKey: null })
    mainWindowFactory()
  }
  return { registered }
}

// 每项目一条原生递归监听：按项目里的仓库对齐（不在仓库里 → 盯项目路径，探测 .git 出现）。没打开过的项目只查
// 它自己的仓库，渲染端第一次要清单时完整发现、再对齐一次（git-repos 两档）。
// WSL 项目只在它的发行版连上时才发现、监听：没连上时不碰发行版（docs/prd/wsl-project.md），连上 / 断开时再对齐。
async function refreshProjectWatchers(): Promise<void> {
  if (isAppQuitting()) return
  const reachable = getProjects().filter((p) => {
    const distro = wslDistroOf(p.path)
    return distro === null || getWslState(distro).status === 'connected'
  })
  const projects = await Promise.all(
    reachable.map(async (p) => {
      const repos = await getWatchedRepos(p.path)
      const own = repos.find((r) => r.own) ?? null
      return { projectPath: p.path, ownRoot: own?.root ?? null, repos, own }
    })
  )
  // 有清单的子目录：这次启动以来没找过的项目在后台找一遍（WSL 项目在它的发行版连上时找，见 onWslState）
  for (const p of reachable) {
    if (wslDistroOf(p.path) === null) ensureDiscoveryDirsScanned(p.path)
  }
  syncProjectWatchers(projects, {
    discoveryDirs: listedDiscoveryDirs,
    onDiscoveryChange,
    onFilesChange: emitFilesChanged,
    onGitChange: (repoPath) => void emitGitChanged(repoPath),
    onReposProbe: (projectPath) => void revalidateRepos(projectPath)
  })
  // 左树的工作树角标：buildTree 同步、不能跑 git，gitdir 在这里已解析好，顺手写入；变了才重推树
  let worktreeOfChanged = false
  for (const p of projects) {
    const mainPath = p.own?.gitDirs == null ? null : mainWorktreePathOf(p.own.gitDirs)
    if (setProjectWorktreeOf(p.projectPath, mainPath)) worktreeOfChanged = true
  }
  if (worktreeOfChanged) emitTree()
}

// 清单 / lockfile 事件可能连发，防抖后先对账再重建树推送。
const onDiscoveryWatchEvent = debounce(() => {
  for (const removed of reconcileConfigs()) disposeSession(configKey(removed))
  emitTree()
}, 120)

// 某项目的探测结果可能变了。WSL 项目的探测结果是缓存（建树不访问发行版）：先重读它，再对账推树
function refreshDiscovery(projectPath: string): void {
  if (wslDistroOf(projectPath) === null) onDiscoveryWatchEvent()
  else void refreshWslDiscovery(projectPath).then(onDiscoveryWatchEvent)
}

// 监听报来的变化：内容现读，直接对账推树；子目录名单要不要重找交给 discovery-dirs（找完名单变了再来一次）
function onDiscoveryChange(projectPath: string, change: DiscoveryChange): void {
  noteDiscoveryChange(projectPath, change)
  refreshDiscovery(projectPath)
}
onDiscoveryDirsChange(refreshDiscovery)

// WSL 发行版的连接状态变化：推给各窗口（Git / Files 面板的连接占位页）；连接中之外的变化都重新对齐监听，
// 连上时再读一遍它那些项目的探测结果、对账推树
onWslState((distro, state) => {
  broadcast(IPC.wslStateChanged, { distro, state } satisfies WslStateEvent)
  if (state.status === 'connecting') return
  refreshWatchers()
  if (state.status !== 'connected') return
  const inDistro = getProjects().filter(
    (p) => wslDistroOf(p.path)?.toLowerCase() === distro.toLowerCase()
  )
  void Promise.all(inDistro.map((p) => refreshWslDiscovery(p.path))).then(onDiscoveryWatchEvent)
  // 断开期间的变化监听看不到：连上时把有清单的子目录重找一遍
  for (const p of inDistro) scanDiscoveryDirs(p.path)
})

function refreshWatchers(): void {
  void refreshProjectWatchers()
}

/** 主窗口建成后绑定：运行器输出、更新推送、树推送都只面向主窗口；预览窗口不在此列。 */
export function bindMainWindow(win: BrowserWindow): void {
  mainWindow = win
  setRunnerWindow(win)
  startAppUpdater()
  refreshWatchers()
  setWslCurrentEntry(getWorkspaceUi().currentEntryKey)
  watchWslMainWindow(win)
}

/**
 * 注册全部 IPC handler（进程内一次，须早于任何窗口——冷启动可能只开预览窗口而无主窗口）。
 * `createMainWindow` 供 External Open / 「添加为项目」在没有主窗口时拉起。
 */
export function registerIpcHandlers(createMainWindow: () => BrowserWindow): void {
  mainWindowFactory = createMainWindow
  reconcileConfigs() // 启动对账：清掉关闭期间 script 已消失的引用型配置
  refreshWatchers()

  // —— 项目 / 树 ——
  ipcMain.handle(IPC.treeGet, () => buildTree())

  ipcMain.handle(IPC.projectAdd, async () => {
    const focusPath = await pickAndAddProject()
    refreshWatchers()
    return { tree: buildTree(), focusPath }
  })

  ipcMain.handle(IPC.projectAddByPath, (_e, path: string) => {
    const focusPath = addProjectByPath(path)
    refreshWatchers()
    return { tree: buildTree(), focusPath }
  })

  ipcMain.handle(IPC.projectCreate, async () => {
    const focusPath = await createAndAddProject()
    refreshWatchers()
    return { tree: buildTree(), focusPath }
  })

  ipcMain.handle(
    IPC.projectClone,
    async (_e, input: GitCloneInput): Promise<ProjectCloneResult> => {
      // 同一时刻至多一个克隆（渲染端打开克隆对话框即显示进行中的那个，这里是第二道）；
      // 新的开始时，上一个失败的随之关掉
      const clones = tasks.list().filter((t) => t.kind === 'clone')
      if (clones.some((t) => t.status !== 'failed')) {
        return { status: 'error', message: '已有克隆正在进行' }
      }
      for (const clone of clones) tasks.dismiss(clone.id)
      const task = tasks.create(
        { kind: 'clone', input },
        { action: '克隆', target: input.url },
        { queued: false }
      )
      const outcome = await runClone(input, task)
      if (outcome.status === 'canceled') {
        task.finish(outcome)
        return outcome
      }
      // 失败的克隆留在任务登记处（带着原输入），由克隆对话框或任务清单按它呈现
      const fail = (message: string): ProjectCloneResult => {
        task.finish({ status: 'failed', errors: [message] })
        return { status: 'error', message }
      }
      if (outcome.status === 'error') return fail(outcome.message)
      // 克隆成功：与其余三条登记路径同一收口（登记 + 对齐监听 + 记住父目录）
      const focusPath = addProjectByPath(outcome.path)
      if (focusPath === null) return fail('克隆完成，但目录无法登记为项目')
      rememberProjectParentDir(outcome.path)
      refreshWatchers()
      // 被隐藏着完成的不抢当前选中
      const focus = !task.hidden
      task.finish({ status: 'ok' })
      return { status: 'ok', tree: buildTree(), focusPath, focus }
    }
  )

  ipcMain.handle(IPC.projectCloneCheckTarget, (_e, parentDir: string, name: string) =>
    checkCloneTarget(resolveClonePath(parentDir, name))
  )

  // —— 任务登记处（Task，docs/prd/task-progress.md）：快照只推给主窗口，Dock / 任务栏进度随之更新 ——
  ipcMain.handle(IPC.tasksGet, () => tasks.list())
  ipcMain.handle(IPC.taskCancel, (_e, id: string) => tasks.cancel(id))
  ipcMain.handle(IPC.taskHide, (_e, id: string) => tasks.hide(id))
  ipcMain.handle(IPC.taskReveal, (_e, id: string) => tasks.reveal(id))
  ipcMain.handle(IPC.taskDismiss, (_e, id: string) => tasks.dismiss(id))
  tasks.subscribe((list) => liveMainWindow()?.webContents.send(IPC.tasksChanged, list))
  startTaskDockProgress(liveMainWindow)

  ipcMain.handle(IPC.projectRemove, (_e, path: string) => {
    // 先删掉该项目名下的配置并销毁其会话（杀进程树 + 清状态），再移除项目。
    for (const config of deleteConfigsOf(path)) disposeSession(configKey(config))
    disposeTerminalsForEntry(path) // 一并杀掉并清除它名下的全部 Terminal / SSH Terminal
    // 开在它里面的 Data Source Tab 一并关掉（壳随下面清工作台现场时删掉）
    closeDataSourceTabs(
      (getWorkspaceUi().terminalsByEntry[path] ?? [])
        .filter((shell) => shell.dataSourceId !== undefined)
        .map((shell) => shell.id)
    )
    removeProject(path)
    // 连同它目录里那些仓库的 git 设置（落在别的项目目录里的留着；按路径判断，没打开过的项目没找过嵌套仓库）、
    // 仓库清单与仓库根缓存
    deleteGitSettings(
      orphanedRepoPaths(
        gitSettingsRepoPaths(),
        path,
        getProjects().map((p) => p.path)
      )
    )
    deleteGitUi(path)
    deleteFilesUi(path)
    deleteWorkspaceUiForEntry(path)
    forgetProjectRepos(path)
    clearRepoRootCache(path)
    clearProjectWorktreeOf(path)
    forgetWslDiscovery(path)
    forgetDiscoveryDirs(path)
    // 移除的是当前项目时放下它所在的发行版；该发行版已没有 WSL 项目则立即断开
    setWslCurrentEntry(getWorkspaceUi().currentEntryKey)
    const distro = wslDistroOf(path)
    if (distro !== null) disconnectWslWithoutProject(distro)
    refreshWatchers()
    return buildTree()
  })

  ipcMain.handle(IPC.projectTouch, (_e, path: string) => {
    touchProject(path)
    return buildTree()
  })

  // —— 左树条目（Project、Server 与 Data Source 混排） ——
  ipcMain.handle(IPC.entryReorder, (_e, orderedKeys: string[]): TreeSnapshot => {
    reorderEntries(orderedKeys)
    return treeSnapshot()
  })

  ipcMain.handle(IPC.entrySetPinned, (_e, key: string, pinned: boolean): TreeSnapshot => {
    setEntryPinned(key, pinned)
    return treeSnapshot()
  })

  // —— 数据源（Data Source，ADR-0043） ——
  ipcMain.handle(IPC.dataSourcesGet, () => listDataSourceNodes())
  ipcMain.handle(IPC.dataSourceAdd, (_e, input: DataSourceInput): DataSourceAddResult => ({
    focusId: addDataSource(input),
    dataSources: listDataSourceNodes()
  }))
  ipcMain.handle(IPC.dataSourceUpdate, (_e, id: string, input: DataSourceInput) => {
    const before = findDataSource(id)
    updateDataSource(id, input)
    // 连接信息变了：它的各个 Tab 断开，回到未连接（运行会话的连接不断开，这一次照旧跑完），表结构缓存删掉；连到的
    // 可能已是别的库，显示的库回到默认，最近打开与各 Tab 记住的对象、目录展开、控制台上下文一并忘掉。只改名、改记住的密码不断开；换了密码时之后另开的连接用新密码
    if (before !== null && dataSourceConnectionChanged(before.target, input.target)) {
      resetDataSourceSessions(id)
      forgetDataSourcePlaces(id, dataSourceTabKeys(id))
    } else if (typeof input.password === 'string') {
      updateDataSourceSessionsPassword(id, input.password)
    }
    return listDataSourceNodes()
  })
  ipcMain.handle(IPC.dataSourceRemove, (_e, id: string) => {
    // 先删掉它名下的配置并销毁其运行会话，断开并忘掉连到它的各个 Tab（含开在项目里的）、删掉表结构缓存，
    // 再删它们的控制台内容与记住的界面状态、清工作台现场、删登记与记住的密码、最近打开、补全的使用次数
    for (const config of deleteConfigsOf(dataSourceEntryKey(id))) disposeSession(configKey(config))
    disposeDataSourceSessions(id)
    deleteDataSourceTabState(dataSourceTabKeys(id))
    deleteWorkspaceUiForEntry(dataSourceEntryKey(id))
    deleteTerminalShells((shell) => shell.dataSourceId === id)
    removeDataSource(id)
    return listDataSourceNodes()
  })
  ipcMain.handle(IPC.dataSourceTouch, (_e, id: string) => {
    touchDataSource(id)
    return listDataSourceNodes()
  })
  // 目录根行勾选显示的库：按数据源记（它的各个 Tab 一样）；连着的各个 Tab 在后台把新勾上的库读一遍
  ipcMain.handle(IPC.dataSourceShownDatabasesSet, (_e, id: string, databases: string[]) => {
    const before = findDataSource(id)?.shownDatabases
    setDataSourceShownDatabases(id, databases)
    updateDataSourceSessionsShown(id, before)
    return listDataSourceNodes()
  })
  ipcMain.handle(IPC.dataSourcePickSqliteFile, () => pickFile(undefined, mainWindow))
  ipcMain.handle(IPC.dataSourceTest, (_e, input: DataSourceTestInput) =>
    testDataSourceConnection(input)
  )
  ipcMain.handle(IPC.dataSourceTestCancel, () => cancelDataSourceTest())
  ipcMain.handle(IPC.dataSourceSessionGet, (_e, tabKey: string) => getDataSourceSession(tabKey))
  ipcMain.handle(
    IPC.dataSourceSessionConnect,
    (_e, tabKey: string, dataSourceId: string, password: DataSourceConnectPassword | null) =>
      connectDataSourceSession(tabKey, dataSourceId, password)
  )
  ipcMain.handle(IPC.dataSourceSessionDisconnect, (_e, tabKey: string) =>
    disconnectDataSourceSession(tabKey)
  )
  ipcMain.handle(IPC.dataSourceTabClose, (_e, tabKey: string) => closeDataSourceTabs([tabKey]))
  ipcMain.handle(IPC.dataSourceConsoleRun, (_e, tabKey: string, statements: string[]) =>
    runDataSourceConsole(tabKey, statements)
  )
  ipcMain.handle(IPC.dataSourceConsoleCancel, (_e, tabKey: string) =>
    cancelDataSourceConsole(tabKey)
  )
  ipcMain.handle(IPC.dataSourceCompletion, (_e, tabKey: string, database?: string) =>
    readDataSourceCompletionSchema(tabKey, database)
  )
  ipcMain.handle(IPC.dataSourceCompletionPeek, (_e, tabKey: string, database?: string) =>
    peekDataSourceCompletionSchema(tabKey, database)
  )
  ipcMain.handle(IPC.dataSourceCompletionUsageGet, (_e, id: string) =>
    getDataSourceCompletionUsage(id)
  )
  ipcMain.handle(IPC.dataSourceCompletionUsageSet, (_e, id: string, usage: CompletionUsage) =>
    saveDataSourceCompletionUsage(id, usage)
  )
  ipcMain.handle(IPC.dataSourceConsoleContextGet, (_e, tabKey: string) =>
    getDataSourceConsoleContext(tabKey)
  )
  ipcMain.handle(
    IPC.dataSourceConsoleContextSwitch,
    (_e, tabKey: string, change: ConsoleContextChange) =>
      switchDataSourceConsoleContext(tabKey, change)
  )
  // 运行配置对话框：「库」的选项与补全都先取表结构缓存，不依赖 Tab
  ipcMain.handle(IPC.dataSourceDatabasesPeek, (_e, id: string) => peekDataSourceDatabases(id))
  ipcMain.handle(IPC.dataSourceCompletionFor, (_e, id: string, database: string) =>
    readDataSourceCompletionFor(id, database)
  )
  ipcMain.handle(IPC.dataSourceConsoleTextGet, (_e, tabKey: string) => getDataSourceConsole(tabKey))
  ipcMain.handle(IPC.dataSourceConsoleTextSet, (_e, tabKey: string, text: string) =>
    setDataSourceConsole(tabKey, text)
  )
  ipcMain.handle(IPC.dataSourceTabUiGet, (_e, tabKey: string) => getDataSourceTabUi(tabKey))
  ipcMain.handle(IPC.dataSourceTabUiSet, (_e, tabKey: string, patch: Partial<DataSourceTabUi>) =>
    setDataSourceTabUi(tabKey, patch)
  )
  ipcMain.handle(IPC.dataSourceRecentsGet, (_e, id: string) => getDataSourceRecents(id))
  ipcMain.handle(IPC.dataSourceRecentPush, (_e, id: string, opened: DataSourceOpened) =>
    pushDataSourceRecent(id, opened)
  )
  ipcMain.handle(IPC.dataSourceRecentDrop, (_e, id: string, opened: DataSourceOpened) =>
    dropDataSourceRecent(id, opened)
  )
  // 导出分两步：先在下载目录弹保存对话框（挂在发起导出的窗口上，主窗口或 Preview Window），选好了渲染端才开始导出
  // （导出钮转圈）并交来文件写入；取消即不导出。默认文件名由表名处理成单个合法文件名
  ipcMain.handle(
    IPC.dataSourcePickExportFile,
    (e, fileName: string, format: ExportFormat): Promise<string | null> =>
      pickSavePath(
        join(app.getPath('downloads'), exportFileName(fileName, format)),
        BrowserWindow.fromWebContents(e.sender)
      )
  )
  ipcMain.handle(
    IPC.dataSourceExportTable,
    (
      _e,
      tabKey: string,
      request: TableExportRequest,
      format: ExportFormat,
      file: string
    ): Promise<ExportResult> => exportDataSourceTable(tabKey, request, format, file)
  )
  ipcMain.handle(
    IPC.dataSourceExportRows,
    (_e, kind: SqlKind, result: ResultSet, format: ExportFormat, file: string) =>
      exportResultRows(kind, result, format, file)
  )
  ipcMain.handle(IPC.dataSourceCatalog, (_e, tabKey: string, path: CatalogPath) =>
    readDataSourceCatalog(tabKey, path)
  )
  // 取表结构缓存（不访问数据库）：界面先显示它，同时照常现查
  ipcMain.handle(IPC.dataSourceCatalogPeek, (_e, tabKey: string, path: CatalogPath) =>
    peekDataSourceCatalog(tabKey, path)
  )
  // 目录各层的表结构缓存（不访问数据库）与批量读取还在不在进行：目录按名称筛选时连同已读取的层一起找
  ipcMain.handle(IPC.dataSourceCatalogLayersPeek, (_e, tabKey: string) =>
    peekDataSourceCatalogLayers(tabKey)
  )
  ipcMain.handle(IPC.dataSourceTablePage, (_e, tabKey: string, request: TablePageRequest) =>
    readDataSourceTablePage(tabKey, request)
  )
  ipcMain.handle(IPC.dataSourceTableCount, (_e, tabKey: string, table: TableRef, where: string) =>
    countDataSourceTableRows(tabKey, table, where)
  )
  ipcMain.handle(IPC.dataSourceTableCountCancel, (_e, tabKey: string) =>
    cancelDataSourceTableCount(tabKey)
  )
  ipcMain.handle(
    IPC.dataSourceObjectDetail,
    (_e, tabKey: string, path: CatalogPath, name: string, detail?: string) =>
      readDataSourceObjectDetail(tabKey, path, name, detail)
  )
  ipcMain.handle(
    IPC.dataSourceObjectDetailPeek,
    (_e, tabKey: string, path: CatalogPath, name: string, detail?: string) =>
      peekDataSourceObjectDetail(tabKey, path, name, detail)
  )
  ipcMain.handle(IPC.redisScanKeys, (_e, tabKey: string, pattern: string) =>
    scanRedisKeys(tabKey, pattern)
  )
  ipcMain.handle(IPC.redisReadKey, (_e, tabKey: string, key: string) => readRedisKey(tabKey, key))
  ipcMain.handle(IPC.redisHasKey, (_e, tabKey: string, key: string) => hasRedisKey(tabKey, key))
  ipcMain.handle(IPC.redisRunCommands, (_e, tabKey: string, lines: string[]) =>
    runRedisCommands(tabKey, lines)
  )
  ipcMain.handle(IPC.redisDatabases, (_e, tabKey: string) => readRedisDatabases(tabKey))
  ipcMain.handle(IPC.redisCommands, (_e, tabKey: string) => readRedisCommands(tabKey))
  ipcMain.handle(IPC.dataSourceSessionReopen, (_e, tabKey: string) =>
    reopenDataSourceSession(tabKey)
  )
  // 会话记住发起打开的页面：它关闭、重载时一并关掉；路径越界等打不开的原因显示在面板里
  ipcMain.handle(
    IPC.dataSourceSqliteFileOpen,
    (e, tabKey: string, rootPath: string, filePath: string) =>
      connectSqliteFileSession(e.sender, tabKey, () => filesSysPath(rootPath, filePath))
  )
  // 它不保存控制台内容，关掉只断开连接（不走关 Data Source Tab 的收尾）
  ipcMain.handle(IPC.dataSourceSqliteFileClose, (_e, tabKey: string) =>
    closeDataSourceSession(tabKey)
  )
  setDataSourceSessionSink({
    // Preview Window 里也能直接打开 SQLite 文件：连接状态推给所有窗口，各窗口按 Tab 键认领
    state: (event) => broadcast(IPC.dataSourceSessionChanged, event),
    dataSourcesChanged: () =>
      liveMainWindow()?.webContents.send(IPC.dataSourcesChanged, listDataSourceNodes()),
    context: (event) => broadcast(IPC.dataSourceConsoleContextChanged, event),
    // 补全的计数器在主窗口里（登记的数据源只在主窗口打开），只推给它，免得各窗口重复计数
    executed: (event) => liveMainWindow()?.webContents.send(IPC.dataSourceExecuted, event),
    // 同连接状态：Preview Window 里直接打开的 SQLite 文件也有目录筛选
    catalogLayers: (event) => broadcast(IPC.dataSourceCatalogLayersChanged, event)
  })

  // —— 服务器（Server，ADR-0038） ——
  ipcMain.handle(IPC.serversGet, () => listServerNodes())
  ipcMain.handle(IPC.serverSshConfigHosts, () => listSshConfigHosts())
  ipcMain.handle(IPC.serverAdd, (_e, inputs: ServerInput[]): ServerAddResult => {
    const focusIds = addServers(inputs)
    return { servers: listServerNodes(), focusIds }
  })
  ipcMain.handle(IPC.serverUpdate, (_e, id: string, input: ServerInput) => {
    const before = findServer(id)
    updateServer(id, input)
    // 连接信息变了：文件与状态连接断开，回到未连接（只改名、改记住的密码不断开）
    if (before !== null && serverConnectionChanged(before, input)) {
      resetServerFiles(id)
      resetServerStatus(id)
    }
    return listServerNodes()
  })
  ipcMain.handle(IPC.serverRemove, (_e, id: string) => {
    // 先删掉它名下的配置并销毁其运行会话、关掉连到它的 SSH Terminal（含开在项目里的），
    // 再清工作台现场、删登记与记住的密码
    for (const config of deleteConfigsOf(serverEntryKey(id))) disposeSession(configKey(config))
    disposeSshTerminalsForServer(id)
    disposeServerStatus(id)
    disposeServerFiles(id)
    deleteFilesUi(serverEntryKey(id))
    deleteWorkspaceUiForEntry(serverEntryKey(id))
    deleteTerminalShells((shell) => shell.serverId === id)
    removeServer(id)
    return listServerNodes()
  })
  ipcMain.handle(IPC.serverTouch, (_e, id: string) => {
    touchServer(id)
    return listServerNodes()
  })
  ipcMain.handle(IPC.serverPickIdentityFile, () => pickFile(join(homedir(), '.ssh'), mainWindow))
  ipcMain.handle(IPC.serverTest, (_e, input: ServerTestInput) => testServerConnection(input))
  ipcMain.handle(IPC.serverTestCancel, () => cancelServerTest())
  ipcMain.handle(IPC.serverStatusGet, (_e, serverId: string) => getServerStatus(serverId))
  ipcMain.handle(IPC.serverStatusConnect, (_e, serverId: string) => connectServerStatus(serverId))
  ipcMain.handle(IPC.serverStatusDisconnect, (_e, serverId: string) =>
    disconnectServerStatus(serverId)
  )
  setServerStatusSink((event) => liveMainWindow()?.webContents.send(IPC.serverStatusChanged, event))

  // —— 服务器文件（Server 的 Files Tab，ADR-0041） ——
  ipcMain.handle(IPC.serverFilesGet, (_e, serverId: string) => getServerFilesState(serverId))
  ipcMain.handle(IPC.serverFilesConnect, (_e, serverId: string) => connectServerFiles(serverId))
  ipcMain.handle(IPC.serverFilesDisconnect, (_e, serverId: string) =>
    disconnectServerFiles(serverId)
  )
  ipcMain.handle(IPC.serverFilesListDir, (_e, serverId: string, dir: string) =>
    listServerDir(serverId, dir)
  )
  ipcMain.handle(IPC.serverFilesStat, (_e, serverId: string, path: string) =>
    statServerPath(serverId, path)
  )
  ipcMain.handle(IPC.serverFilesRead, (_e, serverId: string, path: string, force: boolean) =>
    readServerFile(serverId, path, force)
  )
  ipcMain.handle(IPC.serverFilesReadCancel, (_e, serverId: string) =>
    cancelServerFileRead(serverId)
  )
  ipcMain.handle(
    IPC.serverFilesWrite,
    (
      _e,
      serverId: string,
      path: string,
      content: string,
      base: { mtimeMs: number; size: number }
    ) => writeServerFile(serverId, path, content, base)
  )
  ipcMain.handle(
    IPC.serverFilesCreate,
    (_e, serverId: string, dir: string, name: string, kind: 'file' | 'directory') =>
      createServerEntry(serverId, dir, name, kind)
  )
  ipcMain.handle(IPC.serverFilesRename, (_e, serverId: string, path: string, newName: string) =>
    renameServerEntry(serverId, path, newName)
  )
  ipcMain.handle(
    IPC.serverFilesMove,
    (_e, serverId: string, path: string, destDir: string, replace: boolean) =>
      moveServerEntry(serverId, path, destDir, replace)
  )
  ipcMain.handle(IPC.serverFilesDelete, (_e, serverId: string, path: string) =>
    deleteServerEntry(serverId, path)
  )
  // 服务器的 Files UI 按条目键记；不在这里剔除失效路径（要连上才查得了），打开失败时渲染端自行剔除
  ipcMain.handle(IPC.serverFilesGetUi, (_e, serverId: string) =>
    getFilesUi(serverEntryKey(serverId))
  )
  ipcMain.handle(IPC.serverFilesSetUi, (_e, serverId: string, patch: Partial<FilesUiState>) =>
    setFilesUi(serverEntryKey(serverId), patch)
  )
  ipcMain.handle(
    IPC.serverFilesUpload,
    (_e, serverId: string, remoteDir: string, localPaths: string[]) =>
      uploadToServer(serverId, localPaths, remoteDir)
  )
  ipcMain.handle(
    IPC.serverFilesUploadPick,
    async (_e, serverId: string, remoteDir: string, kind: 'file' | 'directory') => {
      const picked = await pickPaths(
        [kind === 'file' ? 'openFile' : 'openDirectory', 'multiSelections'],
        undefined,
        mainWindow
      )
      uploadToServer(serverId, picked, remoteDir)
    }
  )
  // 下载：单个文件弹保存对话框（同名由系统问），文件夹或多项选目标目录；默认都在系统「下载」文件夹
  ipcMain.handle(
    IPC.serverFilesDownload,
    async (_e, serverId: string, entries: FilesEntryRef[]) => {
      const [first] = entries
      if (first === undefined) return
      const downloads = app.getPath('downloads')
      if (entries.length === 1 && !first.isDirectory) {
        const target = await pickSavePath(join(downloads, posix.basename(first.path)), mainWindow)
        if (target !== null) downloadFromServer(serverId, entries, { kind: 'file', path: target })
        return
      }
      const dir = await pickDirectory(downloads, mainWindow)
      if (dir !== null) downloadFromServer(serverId, entries, { kind: 'directory', path: dir })
    }
  )
  ipcMain.handle(IPC.serverTransfersGet, (_e, serverId: string) => getServerTransfers(serverId))
  ipcMain.handle(IPC.serverTransferCancel, (_e, serverId: string, id: string) =>
    cancelServerTransfer(serverId, id)
  )
  ipcMain.handle(IPC.serverTransferDismiss, (_e, serverId: string, id: string) =>
    dismissServerTransfer(serverId, id)
  )
  ipcMain.on(IPC.transferConflictRespond, (_e, response: TransferConflictResponse) =>
    respondTransferConflict(response)
  )
  ipcMain.on(IPC.serverFilesUnsavedCount, (_e, count: number) => setUnsavedServerFileCount(count))
  setServerFilesSink({
    state: (event) => liveMainWindow()?.webContents.send(IPC.serverFilesStateChanged, event),
    transfers: (event) => liveMainWindow()?.webContents.send(IPC.serverTransfersChanged, event),
    readProgress: (event) => liveMainWindow()?.webContents.send(IPC.serverFilesReadProgress, event),
    entriesChanged: (serverId) =>
      liveMainWindow()?.webContents.send(IPC.serverFilesEntriesChanged, serverId),
    conflict: (request) => {
      const win = liveMainWindow()
      // 没有主窗口就没人能回答：按跳过处理
      if (win) win.webContents.send(IPC.transferConflictRequest, request)
      else respondTransferConflict({ id: request.id, action: 'skip', applyToRest: false })
    },
    conflictDismiss: (id) => liveMainWindow()?.webContents.send(IPC.transferConflictDismiss, id)
  })
  ipcMain.on(IPC.sshPromptRespond, (_e, response: SshPromptResponse) => respondSshPrompt(response))
  setSshPromptSink({
    request: (request) => {
      const win = liveMainWindow()
      // 没有主窗口就没人能回答：按取消处理
      if (win) win.webContents.send(IPC.sshPromptRequest, request)
      else respondSshPrompt({ id: request.id, answers: null, remember: false })
    },
    dismiss: (id) => liveMainWindow()?.webContents.send(IPC.sshPromptDismiss, id),
    passwordSaved: () => liveMainWindow()?.webContents.send(IPC.serversChanged, listServerNodes())
  })

  ipcMain.handle(IPC.projectSortPrefsGet, () => getProjectSortPrefs())
  ipcMain.handle(IPC.projectSortPrefsSet, (_e, patch: Partial<ProjectSortPrefs>) =>
    setProjectSortPrefs(patch)
  )

  ipcMain.handle(IPC.passwordUnavailableReason, () => passwordUnavailableReason())
  ipcMain.handle(IPC.appPrefsGet, () => getAppPrefs())
  ipcMain.handle(IPC.appPrefsSet, (_e, patch: Partial<AppPrefs>) => {
    const merged = setAppPrefs(patch)
    // 主题改动即时落到原生侧（themeSource 驱动渲染层 prefers-color-scheme，无需重启窗口）。
    if (patch.theme !== undefined) applyTheme(merged.theme)
    if (patch.rememberLayout !== undefined) persistLayoutMemory(merged.rememberLayout)
    // 闲置后断开 WSL 的时长改了：正在计时的按新时长从头计
    if ('wslIdleMinutes' in patch) restartWslIdleTimers()
    // 推给全部窗口：主窗口与 Preview Window 的设置弹窗都能改，JS 侧读的偏好（自动获取）各窗口同步
    broadcast(IPC.appPrefsChanged, merged)
    return merged
  })
  ipcMain.handle(IPC.panelSizesSet, (_e, patch: PanelSizesPatch) => updatePanelSizes(patch))
  // 恢复默认布局：面板尺寸与记住的窗口几何清空，开着的主窗口、预览窗口回到新开时的样子
  ipcMain.handle(IPC.layoutReset, () => {
    resetLayoutMemory()
    const main = liveMainWindow()
    if (main) resetWindowGeometry(main)
    resetPreviewWindowsGeometry()
  })
  ipcMain.handle(IPC.pickDirectory, (_e, defaultPath?: string) =>
    pickDirectory(defaultPath, mainWindow)
  )
  ipcMain.handle(IPC.clipboardReadText, () => clipboard.readText())
  ipcMain.handle(IPC.windowsShellOptions, (): WindowsShellOption[] => [
    { id: 'git-bash', available: findGitBash() !== null },
    { id: 'powershell', available: true },
    { id: 'cmd', available: true }
  ])

  // —— 运行时 ——
  ipcMain.handle(IPC.run, (_e, target: RunTarget) => {
    // 运行探测脚本即晋升为引用型配置：它随即从候补区移到「我的配置」。
    if (target.type === 'script') {
      promoteScript(target.projectPath, target.dir, target.source, target.name)
      emitTree()
    }
    return run(target)
  })
  ipcMain.handle(IPC.stop, (_e, key: string) => stop(key))
  ipcMain.on(IPC.stdin, (_e, key: string, data: string) => writeStdin(key, data))
  ipcMain.on(IPC.resize, (_e, key: string, cols: number, rows: number) => resize(key, cols, rows))
  ipcMain.handle(IPC.sessionBuffer, (_e, key: string) => getSessionBuffer(key))
  ipcMain.handle(IPC.sessionClear, (_e, key: string) => clearSessionOutput(key))
  ipcMain.handle(IPC.sessions, () => getSessions())
  ipcMain.handle(IPC.dataSourceRunOutputGet, (_e, key: string) => getDataSourceRunOutput(key))
  ipcMain.handle(IPC.runParamsGet, (_e, configId: string) => getRunParams(configId))
  ipcMain.handle(IPC.runParamsSet, (_e, configId: string, params: RunParams) =>
    saveRunParams(configId, params)
  )

  // —— 终端（Terminal，自由 shell）与 Tab 关闭 ——
  ipcMain.handle(IPC.terminalOpen, (_e, projectPath: string, key?: string, cwd?: string) =>
    openTerminal(projectPath, key, cwd)
  )
  ipcMain.handle(
    IPC.sshTerminalOpen,
    (_e, ownerKey: string, serverId: string, key?: string, cwd?: string) =>
      openSshTerminal(ownerKey, serverId, key, cwd)
  )
  // 用户关闭 Tab（Run Session / Terminal 通用）：温和停止 + 弃会话 + 通知渲染端移除 Tab。
  ipcMain.handle(IPC.sessionClose, (_e, key: string) => closeSession(key))
  ipcMain.handle(IPC.terminals, () => getTerminals())
  // 焦点进出终端：应用快捷键据此让出与 shell 冲突的键（见 app-shortcuts / ADR-0013）。
  ipcMain.on(IPC.terminalFocus, (e, focused: boolean) => setTerminalFocused(e.sender, focused))

  // —— 工作台 UI（ADR-0008） ——
  // —— WSL 项目的连接（docs/prd/wsl-project.md） ——
  ipcMain.handle(IPC.wslStateGet, (_e, distro: unknown) =>
    typeof distro === 'string' ? getWslState(distro) : { status: 'disconnected' }
  )
  ipcMain.handle(IPC.wslReconnect, async (_e, distro: unknown) => {
    if (typeof distro !== 'string') return
    // 失败原因随状态推送给渲染端，这里不再抛
    await reconnectWsl(distro).catch(() => undefined)
  })
  ipcMain.handle(IPC.workspaceUiGet, () => getWorkspaceUi())
  ipcMain.handle(IPC.workspaceUiSet, (_e, state: WorkspaceUiState) => {
    const saved = setWorkspaceUi(state)
    setWslCurrentEntry(saved.currentEntryKey)
    return saved
  })

  // 选中探测脚本即晋升为引用型配置（不必等运行；运行路径的晋升见 IPC.run）。
  ipcMain.handle(
    IPC.scriptPromote,
    (_e, projectPath: string, dir: string, source: DiscoverSource, scriptName: string) => {
      promoteScript(projectPath, dir, source, scriptName)
      return buildTree()
    }
  )

  // —— 命令型配置 CRUD（本机、服务器上或数据源上；返回三类条目的快照） ——
  ipcMain.handle(IPC.configCreate, (_e, input: EditableRunConfigInput): TreeSnapshot => {
    createCommandConfig(input)
    return treeSnapshot()
  })

  ipcMain.handle(IPC.configUpdate, (_e, config: EditableRunConfig): TreeSnapshot => {
    updateCommandConfig(config)
    return treeSnapshot()
  })

  ipcMain.handle(IPC.configDelete, (_e, id: string): TreeSnapshot => {
    // 删除前销毁其会话（杀进程树 + 清状态）。
    const config = getConfigs().find((c) => c.id === id)
    if (config) disposeSession(configKey(config))
    deleteConfig(id)
    return treeSnapshot()
  })

  ipcMain.handle(IPC.configReorder, (_e, ownerKey: string, orderedIds: string[]): TreeSnapshot => {
    reorderConfigs(ownerKey, orderedIds)
    return treeSnapshot()
  })

  ipcMain.handle(IPC.configPickCwd, async (_e, projectPath: unknown, currentCwd: unknown) => {
    if (typeof projectPath !== 'string') return null
    if (!getProjects().some((p) => p.path === projectPath)) return null
    const cwd = typeof currentCwd === 'string' && currentCwd !== '' ? currentCwd : undefined
    const picked = await pickDirectory(resolveCwd(projectPath, cwd), mainWindow)
    if (!picked) return null
    return cwdFromPickedDir(projectPath, picked)
  })

  // —— 外链 ——
  // 终端/详情/预览里点击链接 → 系统默认浏览器；白名单 isExternalLink 与开窗守卫同一份。
  ipcMain.handle(IPC.openExternal, (_e, url: string) => {
    if (isExternalLink(url)) shell.openExternal(url)
  })
  // 以下四项收渲染端的逻辑路径，放行后转成系统路径再交给系统（Windows 上还原反斜杠，含 UNC）。
  // Git 详情面板「打开文件」→ 系统默认应用；只放行授权根（登记项目 / 预览窗口根）内的绝对路径。
  ipcMain.handle(IPC.openPath, (_e, path: string) => {
    if (isPathUnderGrantedRoot(path)) void shell.openPath(toSysPath(normalizePath(path)))
  })
  // 「在文件夹中显示」→ 系统文件管理器定位并选中；同样只放行授权根内的绝对路径。
  ipcMain.handle(IPC.openInFolder, (_e, path: string) => {
    if (isPathUnderGrantedRoot(path)) shell.showItemInFolder(toSysPath(normalizePath(path)))
  })
  // 「复制」「剪切」「复制文件」→ 文件 / 文件夹本身进系统剪贴板；同样只放行授权根内的绝对路径。
  ipcMain.handle(IPC.filesCopyToClipboard, (_e, paths: string[], cut: boolean) =>
    putFilesOnClipboard(
      paths.filter(isPathUnderGrantedRoot).map((p) => normalizePath(p)),
      cut
    )
  )
  // 粘贴进文件树：系统剪贴板里的文件；是剪切的那一批即移动（见 clipboard-file）
  ipcMain.handle(IPC.filesReadClipboard, () => takeClipboardFiles())
  ipcMain.handle(IPC.filesCutPaths, () => pendingCutPaths())
  // 从文件树拖出 → 系统原生文件拖拽（Electron 官方做法：在 dragstart 里经 IPC 交给主进程）；只放行授权根内的绝对路径。
  // 图标取系统给这个文件的图标，取不到用应用图标（macOS 上图标不能为空）
  ipcMain.on(IPC.filesStartDrag, async (e, paths: string[]) => {
    const files = grantedSysPaths(paths)
    const [first] = files
    if (first === undefined) return
    const fileIcon = await app.getFileIcon(first, { size: 'small' }).catch(() => null)
    const icon =
      fileIcon !== null && !fileIcon.isEmpty()
        ? fileIcon
        : nativeImage.createFromPath(appIcon).resize({ width: 32 })
    e.sender.startDrag({ file: first, files, icon })
  })
  // 「压缩」→ 为所选条目开一个压缩窗口；同样只放行授权根内的绝对路径。
  ipcMain.handle(IPC.filesCompress, async (_e, paths: string[]) => {
    const sysPaths = grantedSysPaths(paths)
    if (sysPaths.length > 0) await openCompressWindow(sysPaths)
  })
  // —— Preview Window（预览窗口） ——
  ipcMain.handle(IPC.previewSetRoot, (e, root: unknown) => {
    const win = BrowserWindow.fromWebContents(e.sender)
    if (!win || typeof root !== 'string') return false
    return setPreviewWindowRoot(win, root)
  })
  ipcMain.handle(IPC.previewAddProject, (_e, root: unknown) => {
    if (typeof root !== 'string') return { registered: false }
    return openProjectFromExternal(root)
  })
  ipcMain.handle(IPC.previewReady, (e) => {
    const win = BrowserWindow.fromWebContents(e.sender)
    return win ? takePreviewQueuedFiles(win) : []
  })
  ipcMain.handle(IPC.previewOpenRoot, (_e, projectPath: unknown) => {
    if (typeof projectPath !== 'string') return
    if (!getProjects().some((p) => p.path === projectPath)) return
    openPreviewWindowForRoot(projectPath)
  })
  // —— 压缩窗口（docs/prd/compress.md）：会话按发起请求的窗口取 ——
  ipcMain.handle(IPC.compressScan, (e, options: unknown) =>
    scanForCompress(e.sender, normalizeCompressOptions(options))
  )
  ipcMain.handle(IPC.compressTargetExists, (_e, dir: unknown, name: unknown) =>
    typeof dir === 'string' && typeof name === 'string' ? compressTargetExists(dir, name) : false
  )
  ipcMain.handle(IPC.compressPickDir, (e, defaultPath: unknown) =>
    pickDirectory(
      typeof defaultPath === 'string' ? defaultPath : undefined,
      BrowserWindow.fromWebContents(e.sender)
    )
  )
  ipcMain.handle(
    IPC.compressStart,
    (e, request: { dir?: unknown; name?: unknown; options?: unknown }) => {
      if (typeof request?.dir !== 'string' || typeof request.name !== 'string') {
        return { status: 'error' as const, message: '无效参数' }
      }
      return startCompress(e.sender, {
        dir: request.dir,
        name: request.name,
        options: normalizeCompressOptions(request.options)
      })
    }
  )
  ipcMain.handle(IPC.compressCancel, (e) => cancelCompress(e.sender))
  // —— 系统集成（设置「系统集成」栏；状态实时探测不落盘） ——
  ipcMain.handle(IPC.integrationGet, () => getSystemIntegrationState())
  ipcMain.handle(IPC.integrationApply, async (_e, id: unknown, enable: unknown) => {
    if (!isSystemIntegrationFeatureId(id) || typeof enable !== 'boolean') {
      return { ok: false as const, error: '无效参数', state: await getSystemIntegrationState() }
    }
    return applySystemIntegration(id, enable)
  })

  // 项目「打开于」：探测已装桌面工具；打开仅放行已登记项目根。
  ipcMain.handle(IPC.openInAppList, () => listOpenInApps())
  ipcMain.handle(IPC.openInApp, (_e, id: unknown, projectPath: unknown) => {
    if (!isOpenInAppId(id) || typeof projectPath !== 'string') {
      return { ok: false as const, error: '无效参数' }
    }
    if (!getProjects().some((p) => p.path === projectPath)) {
      return { ok: false as const, error: '项目未登记' }
    }
    return openInApp(id, projectPath)
  })

  // —— Files Tab ——
  ipcMain.handle(IPC.filesListDir, (_e, projectPath: string, dirPath: string) =>
    listDir(projectPath, dirPath)
  )
  ipcMain.handle(IPC.filesFilterTree, (_e, projectPath: string, query: string) =>
    filterFilesTreeQuery(projectPath, query)
  )
  ipcMain.handle(IPC.filesInvalidateIndex, (_e, projectPath: string) =>
    invalidateFilesIndex(projectPath)
  )
  ipcMain.handle(IPC.filesStat, (_e, projectPath: string, filePath: string) =>
    statEntry(projectPath, filePath)
  )
  ipcMain.handle(IPC.filesRead, (_e, projectPath: string, filePath: string) =>
    readFileEntry(projectPath, filePath)
  )
  ipcMain.handle(IPC.filesWrite, (_e, projectPath: string, filePath: string, content: string) =>
    writeFileEntry(projectPath, filePath, content)
  )
  ipcMain.handle(IPC.filesHeadText, (_e, projectPath: string, filePath: string) =>
    readHeadText(projectPath, filePath)
  )
  ipcMain.handle(IPC.filesImagePreview, (_e, projectPath: string, filePath: string) =>
    imagePreviewEntry(projectPath, filePath)
  )
  ipcMain.handle(IPC.filesImagePyramid, (_e, projectPath: string, filePath: string) =>
    imagePyramidEntry(projectPath, filePath)
  )
  ipcMain.handle(
    IPC.filesCreate,
    (_e, projectPath: string, dirPath: string, name: string, kind: 'file' | 'directory') =>
      createEntry(projectPath, dirPath, name, kind)
  )
  ipcMain.handle(IPC.filesRename, (_e, projectPath: string, entryPath: string, newName: string) =>
    renameEntry(projectPath, entryPath, newName)
  )
  ipcMain.handle(IPC.filesTrash, (_e, projectPath: string, entryPath: string) =>
    trashEntry(projectPath, entryPath)
  )
  ipcMain.handle(
    IPC.filesMove,
    (_e, projectPath: string, source: string, destDir: string, replace: boolean) =>
      moveEntry(projectPath, source, destDir, replace)
  )
  ipcMain.handle(
    IPC.filesCopy,
    (_e, projectPath: string, source: string, destDir: string, replace: boolean) =>
      copyEntry(projectPath, source, destDir, replace)
  )

  // —— 内容搜索（Content Search） ——
  ipcMain.handle(
    IPC.contentSearchStart,
    (_e, projectPath: string, query: string, options: ContentSearchOptions, seq: number) => {
      startContentSearch(assertFilesRoot(projectPath), query, options, seq, (ev) => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send(IPC.contentSearchEvent, ev)
        }
      })
    }
  )
  ipcMain.handle(IPC.contentSearchStop, () => stopContentSearch())
  ipcMain.handle(IPC.filesGetUi, async (_e, projectPath: string) => {
    const ui = getFilesUi(projectPath)
    const sanitized = await sanitizeFilesUi(projectPath, ui)
    if (sanitized !== ui) {
      setFilesUi(projectPath, { editors: sanitized.editors, recentPaths: sanitized.recentPaths })
    }
    return sanitized
  })
  ipcMain.handle(IPC.filesSetUi, (_e, projectPath: string, patch: Partial<FilesUiState>) =>
    setFilesUi(projectPath, patch)
  )

  // —— Git 图谱 ——
  // 项目里的仓库（docs/prd/git-nested-repos.md）：清单按项目缓存，变化时推 git:repos-changed
  // 渲染端要清单（选中项目、打开它的 Git / 文件页）：第一次时完整发现，找到的嵌套仓库接进监听
  ipcMain.handle(IPC.gitRepos, async (_e, projectPath: string) => {
    const firstTime = !isFullyDiscovered(projectPath)
    const repos = await getProjectRepos(projectPath)
    if (firstTime) void refreshProjectWatchers()
    return repos.map(toGitRepo)
  })
  // 重新发现（Git Tab 到前台 / 非仓库态点刷新 / 选中的仓库不在了）：变化则对齐 watcher 并推 git:repos-changed
  ipcMain.handle(IPC.gitRevalidate, (_e, projectPath: string, scope: GitRevalidateScope) =>
    revalidateRepos(projectPath, scope)
  )
  ipcMain.handle(IPC.gitFound, async (_e, projectPath: string, recheck?: boolean) => {
    if (recheck === true) forgetMissingGit()
    return (await findGit(projectPath)) !== null
  })
  ipcMain.handle(IPC.gitUiGet, (_e, projectPath: string) => getGitUi(projectPath))
  ipcMain.handle(IPC.gitUiSet, (_e, projectPath: string, patch: Partial<GitUiState>) =>
    setGitUi(projectPath, patch)
  )
  // 以下按仓库（GitRepo.path）执行。读操作：每仓库设置在 handler 层解析成有效值传入（git-data 不依赖 store，便于测试）。
  ipcMain.handle(IPC.gitLoad, (_e, repoPath: string, options: GitLoadOptions) =>
    loadRepo(repoPath, options, resolveRepoSettings(getGitSettings(repoPath)))
  )
  ipcMain.handle(IPC.gitDetails, (_e, repoPath: string, request: GitDetailsRequest) =>
    getDetails(repoPath, request)
  )
  ipcMain.handle(IPC.gitFileDiff, (_e, repoPath: string, request: GitDiffRequest) =>
    getFileDiff(repoPath, request)
  )
  ipcMain.handle(IPC.gitFileBinary, (_e, repoPath: string, request: GitDiffRequest) =>
    getFileBinary(repoPath, request)
  )
  ipcMain.handle(IPC.gitTagDetails, (_e, repoPath: string, tagName: string) =>
    getTagDetails(repoPath, tagName)
  )
  ipcMain.handle(IPC.gitRepoConfig, (_e, repoPath: string) => getRepoConfig(repoPath))
  // 写操作：单通道判别联合。完成后无论成败都作废工作区快照、推 git:changed（部分成功也要刷新）；
  // opts.silent 时不推——渲染端自刷新的静默动作（暂存/提交/撤销）避免并发 load 竞态，但快照照样作废。
  ipcMain.handle(
    IPC.gitAction,
    async (_e, repoPath: string, action: GitAction, opts?: { silent?: boolean }) => {
      // 联网动作是一个 Task：同仓库排队时先是等待中，轮到才开始；失败的留在任务登记处，由界面按它呈现
      const title = gitTaskTitle(action)
      const task =
        title === null ? null : tasks.create({ kind: 'git', repoPath }, title, { queued: true })
      const result = await runGitAction(repoPath, action, task)
      task?.finish(taskOutcomeOf(result))
      // init 在项目根新建仓库（repoPath 即项目路径）：显式重新发现 + 对齐 watcher。不等探测
      // watcher 的事件——动作执行期间（含余震窗口）它挂起，转闲才补发，界面会慢一拍
      if (action.kind === 'init') await revalidateRepos(repoPath)
      if (opts?.silent === true) await invalidateWorkingTree(repoPath)
      else await emitGitChanged(repoPath)
      return result
    }
  )
  // 主动刷新（手动、切回、窗口回到前台、自己的文件操作之后）：作废工作区快照，随后的读取重新取
  ipcMain.handle(IPC.gitInvalidateWorkingTree, (_e, repoPath: string) =>
    invalidateWorkingTree(repoPath)
  )
  // 当前生效的 init.defaultBranch（初始化对话框预填）：未配置回落 'main'
  ipcMain.handle(IPC.gitDefaultBranch, async (_e, projectPath: string) => {
    const result = await execGit(projectPath, ['config', '--get', 'init.defaultBranch'])
    const value = result.code === 0 ? result.stdout.toString('utf8').trim() : ''
    return value === '' ? 'main' : value
  })
  ipcMain.handle(IPC.gitRemoteWebUrl, (_e, repoPath: string, remote: string) =>
    getRemoteWebUrl(repoPath, remote)
  )
  // 设置与视图偏好：写返回权威快照。
  ipcMain.handle(IPC.gitSettingsGet, (_e, repoPath: string) => getGitSettings(repoPath))
  ipcMain.handle(IPC.gitSettingsSet, (_e, repoPath: string, patch: Partial<GitRepoSettings>) =>
    setGitSettings(repoPath, patch)
  )
  ipcMain.handle(IPC.gitViewPrefsGet, () => getGitViewPrefs())
  ipcMain.handle(IPC.gitViewPrefsSet, (_e, patch: Partial<GitViewPrefs>) => setGitViewPrefs(patch))

  // —— GitHub 账号与提交检查（ADR-0054） ——
  ipcMain.handle(IPC.githubAccountGet, () => getGitHubAccount())
  // 设备授权的代码只推给发起登录的窗口（设置弹窗所在的那一个）
  ipcMain.handle(IPC.githubLogin, (e) =>
    loginGitHub((code) => {
      if (!e.sender.isDestroyed()) e.sender.send(IPC.githubLoginCode, code)
    })
  )
  ipcMain.handle(IPC.githubLoginCancel, () => cancelGitHubLogin())
  ipcMain.handle(IPC.githubLogout, () => logoutGitHub())
  ipcMain.handle(IPC.githubHasRepo, (_e, repoPath: string) => hasGitHubRepo(repoPath))
  ipcMain.handle(IPC.githubStarGet, () => getDevCubeStarred())
  ipcMain.handle(IPC.githubStarAdd, () => starDevCube())
  ipcMain.handle(IPC.githubCommitChecks, (_e, repoPath: string, hashes: string[]) =>
    getCommitChecks(repoPath, hashes)
  )
  ipcMain.handle(IPC.githubCheckRuns, (_e, repoPath: string, hash: string) =>
    getCheckRuns(repoPath, hash)
  )
  ipcMain.handle(IPC.githubRepos, () => listGitHubRepos())
  ipcMain.handle(IPC.githubOrgs, () => listGitHubOrgs())
  ipcMain.handle(IPC.githubCreateRepo, (_e, input: GitHubCreateRepoInput) =>
    createGitHubRepo(input)
  )

  // —— 应用内更新 ——
  ipcMain.handle(IPC.appUpdateGet, () => getAppUpdateState())
  ipcMain.handle(IPC.appUpdateCheck, (_e, force?: boolean) =>
    checkAppUpdates({ force: force === true })
  )
  ipcMain.handle(IPC.appUpdatePerform, async () => {
    const state = getAppUpdateState()
    if (!state.showButton) return { startedInstall: false }
    if (state.buttonAction === 'quitAndInstall' && !(await confirmQuitForUpdate())) {
      return { startedInstall: false }
    }
    return performUpdateButtonAction()
  })
  ipcMain.handle(IPC.appUpdateTakeRunsToRerun, () => takeRunsToRerun())
  // 绿色预览钮只在未包装开发里有（本地预览要读工作区的 CHANGELOG.md，打包产物不带），打包后不注册
  if (!app.isPackaged) {
    ipcMain.handle(IPC.appUpdateDevPreview, () => getDevChangelogPreview())
    // 预览弹窗的「重启并更新」：与真实更新同一套退出确认、记下运行中的配置与退出清理，只是没有更新可装
    ipcMain.handle(IPC.appUpdateDevPerform, async () => {
      if (await confirmQuitForUpdate()) quitForUpdate()
    })
  }
}
