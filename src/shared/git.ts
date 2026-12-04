// Git 图谱（Git Graph）—— main / preload / renderer 三端共享的域模型与 IPC 契约。
// 移植自 vscode-git-graph：数据由主进程直接跑 git CLI 产出，渲染端只消费结构化结果。
// 术语见 GLOSSARY.md（Git Tab / Commit Graph / Ref / Commit Details / Diff 面板）。

import { childPathPrefix, lastPathSegment, normalizePath } from './files-path'

/** 「未提交更改」虚拟提交的 hash 常量（与参考实现一致，真实 hash 不可能是它）。 */

export const UNCOMMITTED = '*'

/** 本机找不到 git 时的提示（执行失败的错误与 Git Tab 的非仓库页共用）。 */
export const GIT_NOT_FOUND_MESSAGE = '未找到 git，请安装或将其加入 PATH'

/**
 * 「暂存区（index）」diff 端点哨兵。diff 端点共三类：提交 hash / UNCOMMITTED（'*'，工作区）/
 * GIT_INDEX（'::index'，暂存区）。两段口径：已暂存 = HEAD→'::index'，未暂存 = '::index'→'*'。
 */
export const GIT_INDEX = '::index'

// —— 提交与 refs ——

export interface GitCommitTag {
  name: string
  /** 是否注释标签（annotated）；轻量标签为 false */
  annotated: boolean
}

export interface GitCommitRemote {
  /** 形如 "origin/main" */
  name: string
  /** 所属 remote 名；找不到（remote 已被删除等）为 null，此时禁用 push/pull 类操作 */
  remote: string | null
}

export interface GitCommitStash {
  /** 形如 "refs/stash@{0}"；UI 展示时去掉前缀 "refs/" */
  selector: string
  /** 做 stash 时所在的提交 */
  baseHash: string
  /** 带未跟踪文件的 stash 的第三个父提交；无则 null */
  untrackedFilesHash: string | null
}

/** 图谱中的一个提交行（含合成的「未提交更改」行与 stash 伪提交行）。 */
export interface GitCommit {
  hash: string
  parents: string[]
  author: string
  email: string
  /** Unix 秒 */
  date: number
  message: string
  /** 指向此提交的本地分支名 */
  heads: string[]
  tags: GitCommitTag[]
  remotes: GitCommitRemote[]
  /** 非 null 表示这是一条 stash 伪提交行 */
  stash: GitCommitStash | null
}

// —— 加载 ——

export interface GitLoadOptions {
  /** 本次加载的提交窗口大小（初始 300，「加载更多」+100 后整表重拉） */
  maxCommits: number
  /** 分支筛选：null = 显示全部；元素为分支名（可含 remotes/ 前缀）或 --glob= 模式 */
  branches: string[] | null
}

/**
 * 仓库当前进行中的多步操作（冲突中断等，gitdir 状态文件探测）。多个状态并存
 * （变基途中拣选冲突等嵌套）时按外层优先：rebase > cherry-pick > revert > merge。
 */
export type GitOpInProgress = 'rebase' | 'merge' | 'cherry-pick' | 'revert'

/**
 * 项目里的一个仓库（Git Tab 仓库下拉的一项；术语见 GLOSSARY.md「Repository」）：项目自己所在的仓库，
 * 或项目里的嵌套仓库、子模块。
 */
export interface GitRepo {
  /**
   * 在哪个目录里跑 git：项目自己所在的仓库为项目路径（项目可能是仓库的子目录），嵌套仓库为它的根目录。
   * 也是渲染端状态桶、每仓库设置与 git:changed 的键
   */
  path: string
  /** 仓库根目录（`/` 分隔）：git 给出的文件路径都相对它 */
  root: string
  /** 下拉里的名字：项目自己的仓库为仓库根的目录名，嵌套仓库为相对项目根的路径（`/` 分隔） */
  name: string
  /** 是项目自己所在的仓库（有则排第一个） */
  own: boolean
}

/** 重新发现项目仓库的范围（见 GitAPI.gitRevalidate）。 */
export type GitRevalidateScope = 'all' | 'own'

/** 每项目 Git Tab 的界面状态（持久化于 electron-store，同 Files 的 filesUi）。 */
export interface GitUiState {
  /** 上次选中的仓库（GitRepo.path）；null = 没选过 */
  selectedRepo: string | null
}

export const DEFAULT_GIT_UI: GitUiState = { selectedRepo: null }

/** 选中哪个仓库：记住的还在就用它，否则项目自己的仓库（排第一个），再否则第一个嵌套仓库；一个都没有为 null。 */
export function pickSelectedRepo(
  repos: readonly GitRepo[],
  remembered: string | null
): string | null {
  if (remembered !== null && repos.some((r) => r.path === remembered)) return remembered
  return repos[0]?.path ?? null
}

/** Git Tab 要不要显示仓库下拉：项目里只有它自己所在的那一个仓库时不显示。 */
export function showsRepoPicker(repos: readonly GitRepo[]): boolean {
  return repos.length > 1 || (repos.length === 1 && !repos[0].own)
}

/** 路径所在的最内层仓库（与仓库根都按逻辑路径比，两种分隔符都认）；不在任何仓库里为 null。 */
export function innermostRepo<T extends GitRepo>(repos: readonly T[], path: string): T | null {
  const target = normalizePath(path)
  let best: T | null = null
  let bestLength = -1
  for (const repo of repos) {
    const root = normalizePath(repo.root)
    const inside = target === root || target.startsWith(childPathPrefix(root))
    if (inside && root.length > bestLength) {
      best = repo
      bestLength = root.length
    }
  }
  return best
}

/** 同一仓库的一份检出（`git worktree list --porcelain` 的一条记录）；术语见 GLOSSARY.md（Worktree）。 */
export interface GitWorktree {
  /** 工作树目录（git 记录的绝对路径，主进程已转为本平台分隔符） */
  path: string
  /** HEAD 提交 hash；裸仓库条目为 null */
  head: string | null
  /** 检出的本地分支名（已去掉 refs/heads/）；detached HEAD 为 null */
  branch: string | null
  /** 主工作树（列表首条且非裸仓库） */
  isMain: boolean
  /** 裸仓库条目（无工作目录，不能登记为项目） */
  bare: boolean
  /** git 标为可清理（目录已不存在等），不能前往 */
  prunable: boolean
  /** 就是本项目所在的工作树 */
  isCurrent: boolean
}

/** 分支被哪个「其他」工作树检出（本项目自身与裸仓库条目不算）；未被占用返回 null。 */
export function worktreeHoldingBranch(
  worktrees: readonly GitWorktree[],
  branch: string
): GitWorktree | null {
  return worktrees.find((w) => !w.isCurrent && !w.bare && w.branch === branch) ?? null
}

/** 可列出的工作树：裸仓库条目无工作目录、不能登记为项目，不进列表（工具栏据此决定整段显隐）。 */
export function listedWorktrees(worktrees: readonly GitWorktree[]): GitWorktree[] {
  return worktrees.filter((w) => !w.bare)
}

/** 新工作树的默认名（目录名）：分支名把 `/` 换成 `-`（`feat/x` → `feat-x`）。 */
export function worktreeNameFromBranch(branch: string): string {
  return branch.replace(/\//g, '-')
}

/** 工作树名是否非法：空、含路径分隔符、或为 . / ..（名称即目录名，只允许单层）。 */
export function isWorktreeNameInvalid(name: string): boolean {
  const trimmed = name.trim()
  return trimmed === '' || trimmed === '.' || trimmed === '..' || /[/\\]/.test(trimmed)
}

/**
 * 新工作树目录的锚点：主工作树目录（`../<名>.worktrees` 相对它算）；裸仓库没有主工作树时
 * 退回本项目所在的工作树，再退回 fallback（项目路径）。
 */
export function worktreeAnchorPath(worktrees: readonly GitWorktree[], fallback: string): string {
  return (
    worktrees.find((w) => w.isMain)?.path ?? worktrees.find((w) => w.isCurrent)?.path ?? fallback
  )
}

/** 工作树目录设置为空时的默认值：`../<锚点目录名>.worktrees`（VS Code / GitLens 同形态）。 */
export function defaultWorktreeDirectory(anchorPath: string): string {
  return `../${lastPathSegment(anchorPath)}.worktrees`
}

const WINDOWS_DRIVE = /^[A-Za-z]:$/
const UNC_ROOT = /^[/\\]{2}([^/\\]+)[/\\]+([^/\\]+)/

/**
 * 新工作树的完整路径 = 存放目录 + 名称。目录设置为 null / 空即默认 `../<主项目名>.worktrees`；
 * 相对路径相对锚点（主工作树）解析，也可填绝对路径。渲染端无 path 模块：分隔符跟随锚点
 * （含反斜杠即 Windows，登记项目时与其它入口口径一致），自行归一 `.` 与 `..`，根不可越过。
 */
export function resolveWorktreePath(
  anchorPath: string,
  directorySetting: string | null,
  name: string
): string {
  const sep = anchorPath.includes('\\') ? '\\' : '/'
  const directory = (directorySetting ?? '').trim() || defaultWorktreeDirectory(anchorPath)
  const isAbsolute = /^[/\\]/.test(directory) || WINDOWS_DRIVE.test(directory.slice(0, 2))
  const raw = isAbsolute
    ? splitPath(directory, sep)
    : [...splitPath(anchorPath, sep), ...splitPath(directory, sep)]
  const out: string[] = []
  for (const seg of raw) {
    if (seg === '.') continue
    if (seg === '..') {
      const isRoot =
        out.length === 1 && (out[0] === '' || WINDOWS_DRIVE.test(out[0]) || UNC_ROOT.test(out[0]))
      if (out.length > 0 && !isRoot) out.pop()
      continue
    }
    out.push(seg)
  }
  out.push(name.trim())
  return out.join(sep)
}

/**
 * 按两种分隔符切段，丢掉空段（重复 / 末尾分隔符）；首段是根标记：POSIX 根为空串，
 * UNC 根（`\\主机\共享`）整段按 sep 写成一段。
 */
function splitPath(path: string, sep: string): string[] {
  const unc = UNC_ROOT.exec(path)
  if (unc) {
    const rest = path
      .slice(unc[0].length)
      .split(/[/\\]/)
      .filter((seg) => seg !== '')
    return [`${sep}${sep}${unc[1]}${sep}${unc[2]}`, ...rest]
  }
  return path.split(/[/\\]/).filter((seg, i) => i === 0 || seg !== '')
}

/** 可在新工作树里检出的本地分支：去掉远程分支，再去掉已被任一工作树（含本项目）检出的。 */
export function branchesFreeForWorktree(
  branches: readonly string[],
  worktrees: readonly GitWorktree[]
): string[] {
  const held = new Set(worktrees.filter((w) => !w.bare && w.branch !== null).map((w) => w.branch))
  return branches.filter((b) => !b.startsWith('remotes/') && !held.has(b))
}

/** 工作树展示名：主工作树固定「主工作树」，其余取目录名（兼容两种分隔符；渲染端无 path 模块）。 */
export function worktreeDisplayName(worktree: GitWorktree): string {
  return worktree.isMain ? '主工作树' : lastPathSegment(worktree.path)
}

/** 一次完整加载的结果：仓库概要 + 提交列表 + refs，主进程内部串联产出。 */
export interface GitLoadResult {
  /** 项目根目录是否在 git 仓库内（false 时其余字段皆为空值） */
  isRepo: boolean
  /** 是仓库但还没有任何提交 */
  isEmptyRepo: boolean
  /** 分支名列表（当前分支排第 0；远程分支带 remotes/ 前缀），供分支筛选下拉 */
  branches: string[]
  /**
   * 全量远程分支（带 remotes/ 前缀），不受「显示远程分支」开关与 hideRemotes 过滤——
   * 拉取/推送对话框的分支选项用；branches 是展示口径，被过滤时拉取会变成死路
   */
  remoteBranches: string[]
  /** 当前分支名；detached HEAD 为 null */
  currentBranch: string | null
  /** remote 名列表 */
  remotes: string[]
  commits: GitCommit[]
  /** HEAD 指向的提交 hash（detached 也有值）；空仓库为 null */
  headHash: string | null
  /** 全部 tag 名（去重），供对话框重名校验 */
  tags: string[]
  moreCommitsAvailable: boolean
  /** 进行中的多步操作（状态条 / 防误触依据）；无（或探测失败）为 null */
  opInProgress: GitOpInProgress | null
  /** 同仓库的全部工作树（含本项目所在）；取不到（旧版 git / 命令失败）为空数组 */
  worktrees: GitWorktree[]
  error: string | null
}

// —— 提交详情与文件变更 ——

/**
 * 文件变更状态。'!' 为冲突（unmerged）：只由未提交明细的 conflicted 桶产出，
 * 不来自 diff 输出（diff 恒 --diff-filter=AMDRT，冲突记录天然缺席）。
 */
export type GitFileStatus = 'A' | 'M' | 'D' | 'R' | 'U' | '!'

export interface GitFileChange {
  /** R 时为旧路径；其余等于 newFilePath。路径相对仓库根、'/' 分隔 */
  oldFilePath: string
  newFilePath: string
  type: GitFileStatus
  /** null：无数据（U / 合成的 D）或二进制文件 */
  additions: number | null
  deletions: number | null
}

export interface GitCommitDetails {
  hash: string
  parents: string[]
  author: string
  authorEmail: string
  /** Unix 秒；未提交详情（hash='*'）时为 0 */
  authorDate: number
  committer: string
  committerEmail: string
  committerDate: number
  /** 完整提交信息（主题 + 正文，已去尾部空行） */
  body: string
  fileChanges: GitFileChange[]
}

export type GitDetailsRequest =
  | { kind: 'commit'; hash: string; hasParents: boolean }
  | { kind: 'uncommitted' }
  | { kind: 'stash'; hash: string; stash: GitCommitStash }
  /** 比较两提交：from 为较老一方；to 可为 UNCOMMITTED（'*'，与工作区比较） */
  | { kind: 'compare'; fromHash: string; toHash: string }

/**
 * 未提交更改的两段文件列表（提交面板数据源）：已暂存 = HEAD↔index 快照差异；
 * 未暂存 = index↔工作区 + 未跟踪。同一文件可同时出现在两段（暂存后又改）。
 */
export interface GitUncommittedDetails {
  staged: GitFileChange[]
  unstaged: GitFileChange[]
  /**
   * 冲突（unmerged）文件（type 恒 '!'，additions/deletions 恒 null——unmerged 无正经
   * numstat）。展示上并入未暂存段；勾选（git add）= 标记已解决后流入 staged
   */
  conflicted: GitFileChange[]
}

export interface GitDetailsResult {
  /**
   * compare 请求时为 null（比较没有单提交元信息）；'uncommitted' 请求现在也恒为 null
   * （提交面板不需要伪提交元信息，两段文件列表在 uncommitted 字段里）
   */
  details: GitCommitDetails | null
  /** compare 请求时的文件变更列表；其余请求（含 'uncommitted'）为 null（在 details.fileChanges 里） */
  fileChanges: GitFileChange[] | null
  /** 'uncommitted' 请求的两段文件列表；其余请求为 null */
  uncommitted: GitUncommittedDetails | null
  error: string | null
}

// —— 单文件 diff（内置 diff 面板的数据源：原始 unified diff 文本 + 二进制判定） ——

export interface GitDiffRequest {
  /** 比较基（较老一方）。提交自身变更场景：fromHash === toHash（根提交 / stash 第三父） */
  fromHash: string
  /** UNCOMMITTED（'*'）表示与工作区比较 */
  toHash: string
  oldFilePath: string
  newFilePath: string
  type: GitFileStatus
}

export interface DiffFileData {
  oldFilePath: string
  newFilePath: string
  type: GitFileStatus
  /** 二进制文件（含 LFS 文件）：git 输出 "Binary files … differ"、无 diff 正文，raw 恒为 '' */
  binary: boolean
  /** git 原始 unified diff 文本（含 header 与全部 hunk），透传给渲染层的 diff 组件 */
  raw: string
  /**
   * true：工作区里未跟踪的、指向文件夹的符号链接——`git diff --no-index` 顺着它当文件夹读、对比不了，
   * 没有差异可看（ADR-0043）；raw 恒为 ''。
   */
  symlinkDir?: boolean
}

export interface GitDiffResult {
  diff: DiffFileData | null
  error: string | null
}

// —— 二进制文件的新旧两侧（diff 面板显示体积，图片另给预览） ——

/** 浏览器可直接渲染的图片扩展名 → MIME（svg 为文本 diff、不在此列）。 */
const IMAGE_MIME: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  bmp: 'image/bmp',
  ico: 'image/x-icon',
  avif: 'image/avif'
}

/** 路径若是可预览的图片文件则返回其 MIME，否则 null（判定供主进程与渲染端共用）。 */
export function imageMimeOf(path: string): string | null {
  const dot = path.lastIndexOf('.')
  if (dot < 0) return null
  return IMAGE_MIME[path.slice(dot + 1).toLowerCase()] ?? null
}

/** 二进制文件一侧：按检出后的样子计（LFS 文件取真实内容）。 */
export interface GitBinarySide {
  /** 字节数 */
  size: number
  /** 图片预览：不是可预览的图片、超限或读取失败为 null */
  image: GitBinaryImage | null
}

export interface GitBinaryImage {
  dataUrl: string
  /** 显示宽高（已按 EXIF 方向转正）；文件头读不出时缺省 */
  width?: number
  height?: number
}

export interface GitBinaryResult {
  /** 旧 / 新两侧；该侧不存在（新增无旧、删除无新）或读取失败为 null */
  oldSide: GitBinarySide | null
  newSide: GitBinarySide | null
  error: string | null
}

// —— 标签详情（annotated tag 的消息） ——

export interface GitTagDetails {
  /** tag 对象自身的 hash（不是指向的提交） */
  hash: string
  taggerName: string
  taggerEmail: string
  taggerDate: number
  message: string
  /** 是否 GPG 签名（v1 不做签名校验，仅展示有无） */
  signed: boolean
}

export interface GitTagDetailsResult {
  details: GitTagDetails | null
  error: string | null
}

// —— 仓库 git 配置（仓库设置面板与 pull/push 对话框默认值用，内存态不落盘） ——

export interface GitRepoConfig {
  /**
   * local 配置中的 branch.<name>.remote / .pushremote / .merge / .rebase。
   * merge 为原始 ref 全名（如 refs/heads/main）、rebase 为原始字符串值（true/false/merges…），
   * 如何解释（拉取对话框的上游分支与整合方式默认值）由渲染端决定
   */
  branches: Record<
    string,
    {
      remote: string | null
      pushRemote: string | null
      merge: string | null
      rebase: string | null
    }
  >
  pushDefault: string | null
  /** 合并视图的 pull.rebase 原始值；未配置为 null（拉取对话框整合方式默认值的回退层） */
  pullRebase: string | null
  remotes: { name: string; url: string | null; pushUrl: string | null }[]
  user: {
    name: { local: string | null; global: string | null }
    email: { local: string | null; global: string | null }
  }
}

export interface GitRepoConfigResult {
  config: GitRepoConfig | null
  error: string | null
}

// —— 每项目 git 设置（持久化于 electron-store）与视图偏好 ——

/** 三态开关：default 回退到应用级默认值（见 GIT_DEFAULTS） */
export type BooleanOverride = 'default' | 'enabled' | 'disabled'

export type GitCommitOrdering = 'date' | 'author-date' | 'topo'

export interface GitRepoSettings {
  showRemoteBranches: BooleanOverride
  showStashes: BooleanOverride
  showTags: BooleanOverride
  includeCommitsMentionedByReflogs: BooleanOverride
  onlyFollowFirstParent: BooleanOverride
  /** 'default' 回退 GIT_DEFAULTS.commitOrdering */
  commitOrdering: 'default' | GitCommitOrdering
  /** 隐藏的 remote 名列表（不拉其分支、不在图上标注） */
  hideRemotes: string[]
  /**
   * 新工作树的存放目录：相对主工作树，或绝对路径；null = 默认 `../<主工作树名>.worktrees`
   * （与 VS Code / GitLens 同形态）。只影响 DevCube 自己新建的工作树
   */
  worktreeDirectory: string | null
  /** 拉取对话框「整合方式」的记忆值；null = 从未选过（回退仓库 git 配置，再回退合并） */
  pullIntegrationMode: GitPullMode | null
  /** 拉取对话框勾选过「不再显示此窗口」（= 仓库设置里的「拉取时不显示窗口」）后为 true：工具栏拉取钮直接按默认值执行（拿不准仍弹对话框） */
  pullSkipDialog: boolean
  /** 推送对话框勾选过「不再显示此窗口」（= 仓库设置里的「推送时不显示窗口」）后为 true：工具栏推送钮直接按默认值执行（拿不准仍弹对话框） */
  pushSkipDialog: boolean
}

/** 跨项目的视图偏好（查找选项、「不再提示」标记等） */
export interface GitViewPrefs {
  findIsCaseSensitive: boolean
  findIsRegex: boolean
  findOpenCommitDetailsView: boolean
  /** 「检出提交」确认框勾选过「总是允许」后为 true，此后直接执行 */
  alwaysAcceptCheckoutCommit: boolean
  /** push tag「提交不在远程」警告勾选过「总是继续」后为 true，跳过预检 */
  pushTagSkipRemoteCheck: boolean
  /** diff 面板视图模式：false = 统一（unified），true = 左右对比（side-by-side）；跨会话记忆 */
  diffSplitView: boolean
  /** diff 面板长行自动换行（两种视图共用）：false = 不换行、横向滚动；跨会话记忆 */
  diffWrapLines: boolean
}

/** BooleanOverride 为 'default' 时的应用级默认值与其它全局常量。 */
export const GIT_DEFAULTS = {
  showRemoteBranches: true,
  showStashes: true,
  showTags: true,
  includeCommitsMentionedByReflogs: false,
  onlyFollowFirstParent: false,
  commitOrdering: 'date' as GitCommitOrdering,
  initialLoadCommits: 300,
  loadMoreCommits: 100,
  /** 自动获取的定时间隔（与 VS Code git.autofetchPeriod 默认 180 秒一致） */
  autoFetchIntervalMs: 180_000
} as const

export const DEFAULT_GIT_REPO_SETTINGS: GitRepoSettings = {
  showRemoteBranches: 'default',
  showStashes: 'default',
  showTags: 'default',
  includeCommitsMentionedByReflogs: 'default',
  onlyFollowFirstParent: 'default',
  commitOrdering: 'default',
  hideRemotes: [],
  worktreeDirectory: null,
  pullIntegrationMode: null,
  pullSkipDialog: false,
  pushSkipDialog: false
}

export const DEFAULT_GIT_VIEW_PREFS: GitViewPrefs = {
  findIsCaseSensitive: false,
  findIsRegex: false,
  findOpenCommitDetailsView: false,
  alwaysAcceptCheckoutCommit: false,
  pushTagSkipRemoteCheck: false,
  diffSplitView: true,
  diffWrapLines: false
}

/** 解一个三态开关的有效值。 */
export function resolveOverride(value: BooleanOverride, def: boolean): boolean {
  return value === 'default' ? def : value === 'enabled'
}

/** 把每项目设置解析成读取层直接可用的有效值（主进程 gitLoad 前调用；纯函数可测）。 */
export function resolveRepoSettings(s: GitRepoSettings): GitEffectiveSettings {
  return {
    showRemoteBranches: resolveOverride(s.showRemoteBranches, GIT_DEFAULTS.showRemoteBranches),
    showStashes: resolveOverride(s.showStashes, GIT_DEFAULTS.showStashes),
    showTags: resolveOverride(s.showTags, GIT_DEFAULTS.showTags),
    includeCommitsMentionedByReflogs: resolveOverride(
      s.includeCommitsMentionedByReflogs,
      GIT_DEFAULTS.includeCommitsMentionedByReflogs
    ),
    onlyFollowFirstParent: resolveOverride(
      s.onlyFollowFirstParent,
      GIT_DEFAULTS.onlyFollowFirstParent
    ),
    commitOrdering: s.commitOrdering === 'default' ? GIT_DEFAULTS.commitOrdering : s.commitOrdering,
    hideRemotes: s.hideRemotes
  }
}

/** 读取层直接可用的有效设置（BooleanOverride 已解析）。 */
export interface GitEffectiveSettings {
  showRemoteBranches: boolean
  showStashes: boolean
  showTags: boolean
  includeCommitsMentionedByReflogs: boolean
  onlyFollowFirstParent: boolean
  commitOrdering: GitCommitOrdering
  hideRemotes: string[]
}

// —— 动作（写操作）：单通道判别联合 ——

export type GitResetMode = 'soft' | 'mixed' | 'hard'
export type GitPushMode = 'normal' | 'force' | 'force-with-lease'
/** pull 的整合方式：合并 / 变基 / 压缩提交 */
export type GitPullMode = 'merge' | 'rebase' | 'squash'
/** 整合方式的中文名（拉取对话框、仓库设置、工具栏拉取钮的 title 共用） */
export const GIT_PULL_MODE_LABEL: Record<GitPullMode, string> = {
  merge: '合并',
  rebase: '变基',
  squash: '压缩提交'
}
/** merge 的对象类型；也用于生成 squash 提交消息 */
export type GitMergeOn = 'branch' | 'remote-tracking' | 'commit'
export type GitRebaseOn = 'branch' | 'commit'

/**
 * 所有改动仓库状态的动作。每个变体的字段与参考实现的 git 参数一一对应；
 * 交互式 rebase 不在此列（渲染端映射到 Terminal 里执行）。
 */
/** 新工作树检出什么：自起点新建分支 / 检出已有的空闲本地分支 / 分离 HEAD 停在起点。 */
export type GitWorktreeCheckout =
  | { kind: 'new-branch'; name: string; startPoint: string }
  | { kind: 'existing-branch'; name: string }
  | { kind: 'detached'; startPoint: string }

export type GitAction =
  // 初始化（唯一合法作用于非仓库的动作；branchName null = 裸 git init，remoteUrl 非 null 时
  // 串联 remote add origin + fetch origin，fetch 失败不算 init 失败）
  | { kind: 'init'; branchName: string | null; remoteUrl: string | null }
  // 分支
  | { kind: 'checkout-branch'; branch: string; remoteBranch: string | null }
  | { kind: 'create-branch'; hash: string; name: string; checkout: boolean; force: boolean }
  | { kind: 'delete-branch'; name: string; force: boolean; deleteOnRemotes: string[] }
  | { kind: 'delete-remote-branch'; branch: string; remote: string }
  | { kind: 'rename-branch'; oldName: string; newName: string }
  // merge / rebase
  | {
      kind: 'merge'
      obj: string
      on: GitMergeOn
      noFastForward: boolean
      squash: boolean
      noCommit: boolean
    }
  | { kind: 'rebase'; obj: string; on: GitRebaseOn; ignoreDate: boolean }
  | { kind: 'drop-commit'; hash: string }
  // 操作进行中（冲突）：继续 / 跳过 / 中止。merge 无 --continue/--skip（解决冲突后在
  // 提交面板正常提交收口）；--skip 对 cherry-pick/revert 需 git ≥ 2.23（运行时 gate）
  | { kind: 'op-continue'; op: 'rebase' | 'cherry-pick' | 'revert' }
  | { kind: 'op-skip'; op: 'rebase' | 'cherry-pick' | 'revert' }
  | { kind: 'op-abort'; op: GitOpInProgress }
  // 提交
  | { kind: 'checkout-commit'; hash: string }
  | {
      kind: 'cherrypick'
      hash: string
      parentIndex: number
      recordOrigin: boolean
      noCommit: boolean
    }
  | { kind: 'revert'; hash: string; parentIndex: number }
  | { kind: 'reset'; hash: string; mode: GitResetMode }
  | { kind: 'reset-file'; hash: string; filePath: string }
  | { kind: 'clean-untracked'; directories: boolean }
  // 暂存与提交（提交面板）
  | { kind: 'stage-paths'; paths: string[] } // 暂存；paths 为空数组 = 全部（git add -A）
  | { kind: 'unstage-paths'; paths: string[] } // 取消暂存；空数组 = 全部（git reset -q）
  | { kind: 'discard-file'; paths: string[] } // 撤销文件的未暂存更改（工作区恢复为 index）
  | { kind: 'delete-untracked-file'; paths: string[] } // 从磁盘删除未跟踪文件
  // noVerify = --no-verify：绕过 pre-commit / commit-msg 钩子（SourceTree / GitHub Desktop 的「Bypass commit hooks」）
  | { kind: 'commit'; message: string; amend: boolean; noVerify: boolean }
  // 远程同步
  | { kind: 'fetch'; remote: string | null; prune: boolean; pruneTags: boolean }
  | {
      kind: 'push-branch'
      remote: string
      localBranch: string
      /** 目标远程分支名；与 localBranch 异名时以 refspec <local>:<target> 推送 */
      targetBranch: string
      setUpstream: boolean
      /** 同时推送该分支历史上的全部标签（运行时枚举后以 refs/tags/ 全名并入同一条 push） */
      pushTags: boolean
      mode: GitPushMode
    }
  | {
      kind: 'fetch-into-local'
      remote: string
      remoteBranch: string
      localBranch: string
      force: boolean
    }
  | {
      kind: 'pull-branch'
      remote: string
      branch: string
      /** 整合方式；squash 的自动提交链在运行时串联 */
      mode: GitPullMode
      /** 仅 merge 模式有意义：即使可以快进也创建合并提交 */
      noFastForward: boolean
    }
  // 标签
  | {
      kind: 'add-tag'
      hash: string
      name: string
      type: 'annotated' | 'lightweight'
      message: string
      force: boolean
      /** 创建后立即推送到的 remote；null = 不推送 */
      pushToRemote: string | null
      /** 推送阶段是否跳过「提交不在远程」预检（透传用户已保存的「总是继续」偏好） */
      skipRemoteCheck: boolean
    }
  | { kind: 'delete-tag'; name: string; deleteOnRemote: string | null }
  | {
      kind: 'push-tag'
      name: string
      remotes: string[]
      commitHash: string
      skipRemoteCheck: boolean
    }
  // 贮藏
  | { kind: 'stash-push'; message: string; includeUntracked: boolean }
  | { kind: 'stash-apply'; selector: string; reinstateIndex: boolean }
  | { kind: 'stash-pop'; selector: string; reinstateIndex: boolean }
  | { kind: 'stash-drop'; selector: string }
  | { kind: 'stash-branch'; selector: string; branchName: string }
  // 工作树（git worktree；术语见 GLOSSARY.md「Worktree」）
  | { kind: 'worktree-add'; path: string; checkout: GitWorktreeCheckout }
  | { kind: 'worktree-remove'; path: string; force: boolean }
  | { kind: 'worktree-prune' }
  // remote 管理（仓库设置面板）
  | { kind: 'add-remote'; name: string; url: string; pushUrl: string | null; fetchAfter: boolean }
  | { kind: 'delete-remote'; name: string }
  | {
      kind: 'edit-remote'
      nameOld: string
      nameNew: string
      urlOld: string | null
      urlNew: string | null
      pushUrlOld: string | null
      pushUrlNew: string | null
    }
  | { kind: 'prune-remote'; name: string }
  // git 配置（用户信息编辑）
  | {
      kind: 'set-config'
      key: 'user.name' | 'user.email'
      value: string
      location: 'local' | 'global'
    }
  | { kind: 'unset-config'; key: 'user.name' | 'user.email'; location: 'local' | 'global' }

/**
 * 动作结果。push-tag 的「提交不在远程」预检失败以结构化状态返回
 * （参考实现用字符串前缀传递，移植改为判别联合），由渲染端弹确认框后带
 * skipRemoteCheck 重发。
 */
export type GitActionResult =
  | { status: 'ok' }
  | { status: 'error'; errors: string[] }
  /** 联网动作（Task）被用户取消：不是失败，不报错 */
  | { status: 'canceled' }
  | { status: 'push-tag-not-on-remote'; remotes: string[] }
  /** worktree remove 撞上未提交改动（git 要求 --force）：由渲染端追问后带 force 重发 */
  | { status: 'worktree-remove-needs-force' }

// —— preload 暴露的 Git API（并入 RunAPI） ——

export interface GitAPI {
  /**
   * 项目里的仓库（项目自己所在的仓库排第一个，其后是嵌套仓库与子模块，按名字排）：有缓存直接给，
   * 没有就先发现一遍。Files Tab 的 Git 标记也按它取（根为预览窗口的目录时同样适用）
   */
  gitRepos(projectPath: string): Promise<GitRepo[]>
  /** 项目的仓库清单变了（新建 / 删除仓库、项目根初始化）：渲染端应重新 gitRepos 该项目 */
  onGitReposChanged(cb: (projectPath: string) => void): () => void
  /**
   * 重新发现项目的仓库（绕过缓存），变化时主进程对齐 watcher 并推 git:repos-changed；返回是否变了。
   * scope 'all'：整个项目重新发现（非仓库页点刷新、选中的仓库不在了）；'own'：只重查项目自己所在的仓库，
   * 变了才整个重新发现（Git Tab 到前台时的兜底，便宜）
   */
  gitRevalidate(projectPath: string, scope: GitRevalidateScope): Promise<boolean>
  /**
   * 找不找得到 git（项目在 WSL 发行版里时找那个发行版里的）。recheck：先作废「找不到」的结论再找一遍
   * （装好 git 后在非仓库页点刷新）
   */
  gitFound(projectPath: string, recheck?: boolean): Promise<boolean>
  /** 读 / 写每项目 Git Tab 的界面状态（选中的仓库；写返回更新后的权威快照） */
  gitGetUi(projectPath: string): Promise<GitUiState>
  gitSetUi(projectPath: string, patch: Partial<GitUiState>): Promise<GitUiState>
  // 以下按仓库（GitRepo.path）执行
  /** 加载某仓库的完整图谱数据（仓库概要 + 提交 + refs，主进程内部串联） */
  gitLoad(repoPath: string, options: GitLoadOptions): Promise<GitLoadResult>
  /** 提交 / 未提交 / stash 详情，或两提交比较的文件变更列表 */
  gitDetails(repoPath: string, request: GitDetailsRequest): Promise<GitDetailsResult>
  /** 单文件 diff（原始 unified diff 文本 + 二进制判定，内置 diff 面板数据源） */
  gitFileDiff(repoPath: string, request: GitDiffRequest): Promise<GitDiffResult>
  /** 二进制文件的新旧两侧（diff 面板显示体积，图片另给预览）；端点语义同 gitFileDiff */
  gitFileBinary(repoPath: string, request: GitDiffRequest): Promise<GitBinaryResult>
  /** annotated tag 的详情（tagger / 消息） */
  gitTagDetails(repoPath: string, tagName: string): Promise<GitTagDetailsResult>
  /** 仓库 git 配置（remotes / user / pushDefault），仓库设置面板用 */
  gitRepoConfig(repoPath: string): Promise<GitRepoConfigResult>
  /**
   * 执行一个写动作；默认完成后主进程推 git:changed 触发刷新。init 的 repoPath 为项目路径。
   * opts.silent=true 时不推 git:changed——供渲染端自刷新的静默动作（暂存/提交/撤销）用，
   * 避免与调用方自己的软刷新构成并发 load 竞态（提交面板乐观勾选闪现的根因）。
   */
  gitAction(
    repoPath: string,
    action: GitAction,
    opts?: { silent?: boolean }
  ): Promise<GitActionResult>
  /** 读 / 写每仓库 git 设置（写返回更新后的权威快照） */
  gitGetSettings(repoPath: string): Promise<GitRepoSettings>
  gitSetSettings(repoPath: string, patch: Partial<GitRepoSettings>): Promise<GitRepoSettings>
  /** 读 / 写跨项目视图偏好 */
  gitGetViewPrefs(): Promise<GitViewPrefs>
  gitSetViewPrefs(patch: Partial<GitViewPrefs>): Promise<GitViewPrefs>
  /** 仓库内容变化（.git 变动 / 动作完成）：渲染端应重新 gitLoad 该仓库 */
  onGitChanged(cb: (repoPath: string) => void): () => void
  /**
   * 作废仓库的工作区快照（ADR-0040）：主动刷新（手动、切回、自己的文件操作之后）先调它，
   * 随后的读取重新取；跟随 git:changed 的刷新不必调（主进程推送前已作废）。
   */
  gitInvalidateWorkingTree(repoPath: string): Promise<void>
  /** 当前生效的 init.defaultBranch（未配置回落 'main'），初始化对话框预填用 */
  gitDefaultBranch(projectPath: string): Promise<string>
  /** 远程的仓库网页地址（工具栏「在浏览器中打开」）；地址不对应网页（本地路径等）或读不到为 null */
  gitRemoteWebUrl(repoPath: string, remote: string): Promise<string | null>
}
