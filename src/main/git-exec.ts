// git 可执行文件的发现与进程执行包装 —— 数据读取层与动作层唯一的 git 进程入口。
// macOS GUI 应用（Dock/Finder 启动）拿到的 PATH 通常只有 /usr/bin:/bin:/usr/sbin:/sbin，
// Homebrew 的 git / git-lfs 都找不到，所以每个 git 子进程都带上用户登录 shell 解析出的环境
// （shell-env.ts，VS Code 同款）：先在这份环境里找 git，失败再回退固定候选。

import * as cp from 'child_process'
import { randomUUID } from 'crypto'
import { promises as fs } from 'fs'
import { tmpdir } from 'os'
import { isAbsolute, join, normalize, posix, resolve } from 'path'
import { StringDecoder } from 'string_decoder'
import { GIT_NOT_FOUND_MESSAGE } from '../shared/git'
import type { GitProgressSource } from '../shared/git-task'
import { linuxToWslPath, wslToLinuxPath } from '../shared/wsl-path'
import { tailFile } from './file-tail'
import { resolveShellEnvironment } from './shell-env'
import { wslExec } from './wsl'

/** 行分割：兼容 \r\n / \r / \n（与 git-parse 中的常量同义，为避免层间依赖各自持有）。 */
const EOL_REGEX = /\r\n|\r|\n/g

/** 已通过 --version 验证可用的 git 可执行文件。 */
export interface GitExecutable {
  path: string
  /** `git --version` 输出去掉前缀 "git version " 并 trim */
  version: string
}

/** 一次 git 进程执行的完整产物；永不 throw，失败信息在 code / stderr / error 里。 */
export interface GitExecResult {
  /** 退出码；spawn 层失败（如 ENOENT）时为 -1 */
  code: number
  /** 原始字节 —— 读文件内容需要按编码转换，其余场景调用方自行 toString('utf8') */
  stdout: Buffer
  stderr: string
  /** spawn 层错误（可执行文件不存在等）；进程正常退出时为 null */
  error: Error | null
}

/**
 * git 子进程的环境：登录 shell 环境盖在进程自身环境之上（VS Code 扩展宿主同款合并顺序），
 * git 的钩子 / git-lfs / 凭据助手都按用户终端里的 PATH 找。
 * GIT_TERMINAL_PROMPT=0：防止任何命令意外等待终端输入（读取类命令全部离线）。
 * GIT_EDITOR=true：会拉编辑器的命令（rebase/cherry-pick/revert --continue 等）
 * 直接零修改退出、git 用默认信息——应用内 git 永不交互，交互式变基走 Terminal 不经此处。
 * GIT_OPTIONAL_LOCKS=0：不做需要拿锁的顺带操作（如 status 顺手改写 index），免得读状态改动 .git、
 * 被项目监听当成变化再刷新一轮，也不与用户终端里的 git 抢锁；命令本身要做的事不受影响（ADR-0056）。
 */
function gitEnv(shellEnv: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  return {
    ...process.env,
    ...shellEnv,
    GIT_TERMINAL_PROMPT: '0',
    GIT_EDITOR: 'true',
    GIT_OPTIONAL_LOCKS: '0'
  }
}

/**
 * spawn 一个进程并收集输出；永不 reject（结束以 close 事件为准，此时 stdio 已收集完）。
 * input：写进标准输入后关闭（如 `check-ignore --stdin`）；不给则不碰标准输入（与原先一致）。
 */
async function run(
  file: string,
  args: string[],
  cwd?: string,
  input?: Buffer
): Promise<GitExecResult> {
  const shellEnv = await resolveShellEnvironment()
  return new Promise((resolve) => {
    const stdoutChunks: Buffer[] = []
    const stderrChunks: Buffer[] = []
    let error: Error | null = null
    let settled = false
    const finish = (code: number): void => {
      if (settled) return
      settled = true
      resolve({
        code,
        stdout: Buffer.concat(stdoutChunks),
        // 先 concat 再 toString，避免多字节字符被 chunk 边界拆断
        stderr: Buffer.concat(stderrChunks).toString('utf8'),
        error
      })
    }
    let child: cp.ChildProcess
    try {
      child = cp.spawn(file, args, { cwd, env: gitEnv(shellEnv) })
    } catch (e) {
      // spawn 同步抛错（参数非法等）也不外抛，统一走结果对象
      error = e as Error
      finish(-1)
      return
    }
    child.stdout?.on('data', (chunk: Buffer) => stdoutChunks.push(chunk))
    child.stderr?.on('data', (chunk: Buffer) => stderrChunks.push(chunk))
    if (input !== undefined) {
      // 进程提前退出时写标准输入会报 EPIPE：结果以退出码为准，这里不另外收口
      child.stdin?.on('error', () => {})
      child.stdin?.end(input)
    }
    child.on('error', (e) => {
      error = e
      // spawn 失败（pid 拿不到）时 close 事件在部分场景不可靠，这里直接收口；settled 卫兵防双收
      if (child.pid === undefined) finish(-1)
    })
    child.on('close', (code) => finish(code ?? -1))
  })
}

// —— git 发现（模块级缓存） ——

// undefined = 尚未发现过；null = 已发现但确实找不到 git
let cachedGit: GitExecutable | null | undefined
let discovering: Promise<GitExecutable | null> | null = null

/** 验证候选路径确实是 git：跑 --version 并取出版本号。 */
async function verifyGit(path: string): Promise<GitExecutable | null> {
  const result = await run(path, ['--version'])
  if (result.code !== 0) return null
  const stdout = result.stdout.toString('utf8').trim()
  if (!stdout.startsWith('git version')) return null
  return { path, version: stdout.replace(/^git version /, '').trim() }
}

/** 真正的发现流程：登录 shell 环境里的 git → 平台固定候选。 */
async function discoverGit(): Promise<GitExecutable | null> {
  // 1. 登录 shell 环境里的 git（run 已带上用户的 PATH / nvm / Homebrew 等，像用户终端一样）
  const fromPath = await verifyGit('git')
  if (fromPath) return fromPath
  // 2. 固定候选回退
  const candidates: string[] = []
  if (process.platform === 'darwin') {
    candidates.push('/opt/homebrew/bin/git', '/usr/local/bin/git')
    // /usr/bin/git 需要 Command Line Tools 已装，否则 --version 会触发系统安装弹窗
    const clt = await run('xcode-select', ['-p'])
    if (clt.code === 0) candidates.push('/usr/bin/git')
  } else if (process.platform === 'win32') {
    const bases = [
      process.env['ProgramW6432'],
      process.env['ProgramFiles(x86)'],
      process.env['ProgramFiles'],
      process.env['LocalAppData'] ? join(process.env['LocalAppData'], 'Programs') : undefined
    ]
    for (const base of bases) {
      if (base) candidates.push(join(base, 'Git', 'cmd', 'git.exe'))
    }
  }
  for (const candidate of candidates) {
    const git = await verifyGit(candidate)
    if (git) return git
  }
  return null
}

/**
 * 发现并缓存 git 可执行文件；找不到返回 null。并发调用共享同一次发现。
 * 给了目录且它在 WSL 发行版里时，取那个发行版里的 git（版本门槛按它判断）。
 */
export async function findGit(cwd?: string): Promise<GitExecutable | null> {
  const wsl = wslTarget(cwd)
  if (wsl !== null) return findWslGit(wsl.distro)
  if (cachedGit !== undefined) return cachedGit
  if (!discovering) {
    discovering = discoverGit().then((git) => {
      cachedGit = git
      discovering = null
      return git
    })
  }
  return discovering
}

/**
 * 作废「找不到 git」的结论，下次 findGit 重新发现（装好 git 后在 Git Tab 的非仓库页点刷新）。只在用户动手时重查：
 * macOS 没装 Command Line Tools 时，探测 PATH 里的 git 会弹系统的安装提示，自动重查会反复弹。
 * WSL 发行版里的本来就不记「没找到」（见 findWslGit）。
 */
export function forgetMissingGit(): void {
  if (cachedGit === null) cachedGit = undefined
}

/**
 * 执行一条 git 命令；永不 throw。ENOENT（git 被卸载/移动）时重新发现一次并重试。
 * input 写进标准输入（`--stdin` 类命令用）。
 */
export async function execGit(cwd: string, args: string[], input?: Buffer): Promise<GitExecResult> {
  const wsl = wslTarget(cwd)
  if (wsl !== null) return execWslGit(wsl.distro, wsl.path, args, { input })
  const git = await findGit()
  if (!git) {
    return {
      code: -1,
      stdout: Buffer.alloc(0),
      stderr: '',
      error: new Error(GIT_NOT_FOUND_MESSAGE)
    }
  }
  const result = await run(git.path, args, cwd, input)
  if (result.error && (result.error as NodeJS.ErrnoException).code === 'ENOENT') {
    // 缓存的 git 路径已失效：清缓存重新发现，成功则重试一次
    cachedGit = undefined
    const rediscovered = await findGit()
    if (rediscovered) return run(rediscovered.path, args, cwd, input)
  }
  return result
}

/**
 * 读某版本的文件内容，取检出后的样子（`git cat-file --filters`，同 JetBrains）：走检出同款过滤器——
 * LFS 文件由 git-lfs 换成真实内容（本地没有时按需下载）、按属性转换换行等，与磁盘上的文件同口径。
 * spec 为 `<rev>:<path>`，暂存区为 `:0:<path>`。
 */
export function readCheckedOutBlob(cwd: string, spec: string): Promise<GitExecResult> {
  return execGit(cwd, ['cat-file', '--filters', spec])
}

/** 一次流式 git 执行：进程已起，done 在结束时收口（永不 reject），cancel 可中途终止。 */
export interface GitStreamRun {
  /**
   * 取消：结束整棵进程树（ADR-0058）——git 会再起子进程（拉取的下载、推送前的钩子、子模块的克隆），
   * 只结束最外层的 git 它们会照样跑完。posix 上整组收到 SIGTERM，各 git 进程照常做信号清理、删掉中途的产物
   */
  cancel: () => void
  done: Promise<GitExecResult>
}

/**
 * 结束流式执行的整棵进程树：posix 上 git 自成一个进程组（spawn 时 detached），向整组发 SIGTERM；
 * Windows 用系统的 taskkill 结束进程树（结束进程不走信号清理）。已退出的不再动。
 */
function killProcessTree(child: cp.ChildProcess): void {
  if (child.pid === undefined || child.exitCode !== null || child.signalCode !== null) return
  if (process.platform === 'win32') {
    const taskkill = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'taskkill.exe')
    cp.execFile(taskkill, ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true }, () => {})
    return
  }
  try {
    process.kill(-child.pid, 'SIGTERM')
  } catch {
    // 进程组已不在
  }
}

/**
 * 流式执行的选项（docs/prd/task-progress.md）：git-lfs 的输出不接终端时不报进度，要它报得另外打开。
 */
export interface GitStreamOptions {
  /** 跟读 git-lfs 的进度文件（GIT_LFS_PROGRESS）：新写入的内容以 'lfs-progress' 回调，结束后删掉 */
  lfsProgressFile?: boolean
  /** 让 git-lfs 照样打它自己的进度行（GIT_LFS_FORCE_PROGRESS） */
  forceLfsProgress?: boolean
}

/** 本次执行的 LFS 进度文件：交给 git 的路径（仓库在 WSL 里时为发行版里的路径）与本机读写用的路径。 */
function lfsProgressFile(distro: string | null): { gitPath: string; localPath: string } {
  const name = `devcube-lfs-progress-${randomUUID()}`
  if (distro === null) {
    const path = join(tmpdir(), name)
    return { gitPath: path, localPath: path }
  }
  const gitPath = posix.join('/tmp', name)
  return { gitPath, localPath: linuxToWslPath(distro, gitPath) }
}

/**
 * 流式执行一条 git 命令（长任务专用，如 clone）：错误输出与普通输出按块实时回调，
 * 同时照常累积进完整结果。与 execGit 共用 git 发现与环境，但不做 ENOENT 重试
 * ——长任务重来一遍代价太大，直接把失败交给调用方。
 */
export async function execGitStreaming(
  cwd: string,
  args: string[],
  onOutput: (source: GitProgressSource, chunk: string) => void,
  options: GitStreamOptions = {}
): Promise<GitStreamRun> {
  const wsl = wslTarget(cwd)
  const lfsFile = options.lfsProgressFile === true ? lfsProgressFile(wsl?.distro ?? null) : null
  const lfsEnv: Record<string, string> = {}
  if (lfsFile !== null) lfsEnv.GIT_LFS_PROGRESS = lfsFile.gitPath
  if (options.forceLfsProgress === true) lfsEnv.GIT_LFS_FORCE_PROGRESS = '1'
  const run =
    wsl !== null
      ? execWslGitStreaming(wsl.distro, wsl.path, args, onOutput, lfsEnv)
      : await execLocalGitStreaming(cwd, args, onOutput, lfsEnv)
  if (lfsFile === null) return run
  const tail = tailFile(lfsFile.localPath, (text) => onOutput('lfs-progress', text))
  return {
    cancel: run.cancel,
    done: run.done.then(async (result) => {
      await tail.stop()
      // 删不掉（如发行版已停）不影响结果：它在临时目录里
      await fs.rm(lfsFile.localPath, { force: true }).catch(() => {})
      return result
    })
  }
}

async function execLocalGitStreaming(
  cwd: string,
  args: string[],
  onOutput: (source: GitProgressSource, chunk: string) => void,
  extraEnv: Record<string, string>
): Promise<GitStreamRun> {
  const git = await findGit()
  if (!git) {
    return {
      cancel: () => {},
      done: Promise.resolve({
        code: -1,
        stdout: Buffer.alloc(0),
        stderr: '',
        error: new Error(GIT_NOT_FOUND_MESSAGE)
      })
    }
  }
  const shellEnv = await resolveShellEnvironment()
  let child: cp.ChildProcess
  try {
    // posix 上自成一个进程组：取消时整组结束（见 killProcessTree）。Windows 上 detached 会另开控制台，不用
    child = cp.spawn(git.path, args, {
      cwd,
      env: { ...gitEnv(shellEnv), ...extraEnv },
      detached: process.platform !== 'win32'
    })
  } catch (e) {
    return {
      cancel: () => {},
      done: Promise.resolve({ code: -1, stdout: Buffer.alloc(0), stderr: '', error: e as Error })
    }
  }
  const stdoutChunks: Buffer[] = []
  let stderrText = ''
  let error: Error | null = null
  // 流式解码：多字节字符可能被 chunk 边界劈开，StringDecoder 缓存半个字符到下一 chunk
  const stdoutDecoder = new StringDecoder('utf8')
  const stderrDecoder = new StringDecoder('utf8')
  child.stdout?.on('data', (chunk: Buffer) => {
    stdoutChunks.push(chunk)
    const text = stdoutDecoder.write(chunk)
    if (text !== '') onOutput('stdout', text)
  })
  child.stderr?.on('data', (chunk: Buffer) => {
    const text = stderrDecoder.write(chunk)
    if (text === '') return
    stderrText += text
    onOutput('stderr', text)
  })
  const done = new Promise<GitExecResult>((resolve) => {
    let settled = false
    const finish = (code: number): void => {
      if (settled) return
      settled = true
      resolve({ code, stdout: Buffer.concat(stdoutChunks), stderr: stderrText, error })
    }
    child.on('error', (e) => {
      error = e
      if (child.pid === undefined) finish(-1)
    })
    child.on('close', (code) => finish(code ?? -1))
  })
  return { cancel: () => killProcessTree(child), done }
}

/** 从执行结果提炼展示给用户的错误消息：stderr 在前、stdout 在后拼接，无条件丢掉最后一段
 * （与原实现一致——换行结尾时丢的是空串，得到干净消息）。 */
export function getErrorMessage(result: GitExecResult): string {
  const stdout = result.stdout.toString('utf8')
  if (stdout !== '' || result.stderr !== '') {
    const lines = (result.stderr + stdout).split(EOL_REGEX)
    lines.pop()
    return lines.join('\n')
  }
  if (result.error) return result.error.message.split(EOL_REGEX).join('\n')
  return ''
}

// —— WSL 项目（ADR-0055、docs/prd/wsl-project.md）：仓库在 WSL 发行版里时，git 在那里执行 ——

/** 目录在 WSL 发行版里时的发行版名与 Linux 路径；否则（含未给目录）为 null。 */
function wslTarget(cwd: string | undefined): { distro: string; path: string } | null {
  return cwd === undefined ? null : wslToLinuxPath(cwd)
}

/** 交给 git 的绝对路径参数：仓库在 WSL 里时换成发行版里的 Linux 路径（git 在那里执行），其余原样。 */
export function gitPathArg(cwd: string, path: string): string {
  return wslTarget(cwd) !== null ? (wslToLinuxPath(path)?.path ?? path) : path
}

/** git 输出的绝对路径 → 本机路径：仓库在 WSL 里时 Linux 路径换成 `\\wsl.localhost\<发行版>\…`，其余（含相对路径）原样。 */
export function gitOutputToLocal(cwd: string, path: string): string {
  const wsl = wslTarget(cwd)
  return wsl !== null && path.startsWith('/') ? linuxToWslPath(wsl.distro, path) : path
}

/** 发行版里 git 的环境：登录环境由小助手带上，这里只叠加 gitEnv 里的三条（含义见 gitEnv）。 */
const WSL_GIT_ENV = { GIT_TERMINAL_PROMPT: '0', GIT_EDITOR: 'true', GIT_OPTIONAL_LOCKS: '0' }

/** 找不到 git 时换成指明发行版的提示；其余错误原样。 */
function wslGitError(distro: string, error: Error | null): Error | null {
  return (error as NodeJS.ErrnoException | null)?.code === 'ENOENT'
    ? new Error(`${distro} 中未找到 git，请在其中安装`)
    : error
}

async function execWslGit(
  distro: string,
  cwd: string,
  args: string[],
  options: { input?: Buffer }
): Promise<GitExecResult> {
  const result = await wslExec(distro, 'git', args, { cwd, env: WSL_GIT_ENV, input: options.input })
  return {
    code: result.code,
    stdout: result.stdout,
    stderr: result.stderr.toString('utf8'),
    error: wslGitError(distro, result.error)
  }
}

function execWslGitStreaming(
  distro: string,
  cwd: string,
  args: string[],
  onOutput: (source: GitProgressSource, chunk: string) => void,
  extraEnv: Record<string, string>
): GitStreamRun {
  const controller = new AbortController()
  const stdoutChunks: Buffer[] = []
  let stderrText = ''
  const stdoutDecoder = new StringDecoder('utf8')
  const stderrDecoder = new StringDecoder('utf8')
  const done = wslExec(distro, 'git', args, {
    cwd,
    env: { ...WSL_GIT_ENV, ...extraEnv },
    signal: controller.signal,
    onData: (fd, chunk) => {
      if (fd === 'stdout') {
        stdoutChunks.push(chunk)
        const text = stdoutDecoder.write(chunk)
        if (text !== '') onOutput('stdout', text)
        return
      }
      const text = stderrDecoder.write(chunk)
      if (text === '') return
      stderrText += text
      onOutput('stderr', text)
    }
  }).then((result) => ({
    code: result.code,
    stdout: Buffer.concat(stdoutChunks),
    stderr: stderrText,
    error: wslGitError(distro, result.error)
  }))
  // 取消即在发行版里结束 git 的进程组（SIGTERM，git 照常清理中途产物）
  return { cancel: () => controller.abort(), done }
}

/** 发行版键（小写）→ 正在 / 已经发现的 git；没找到不缓存，装上后下次即可用。 */
const wslGits = new Map<string, Promise<GitExecutable | null>>()

function findWslGit(distro: string): Promise<GitExecutable | null> {
  const key = distro.toLowerCase()
  let pending = wslGits.get(key)
  if (!pending) {
    pending = execWslGit(distro, '/', ['--version'], {}).then((result) => {
      const stdout = result.stdout.toString('utf8').trim()
      if (result.code !== 0 || !stdout.startsWith('git version')) return null
      return { path: 'git', version: stdout.replace(/^git version /, '').trim() }
    })
    wslGits.set(key, pending)
    void pending.then((git) => {
      if (git === null) wslGits.delete(key)
    })
  }
  return pending
}

// —— 版本比较 ——

/** 提取 major.minor.patch；缺省补 0。解析不出返回 null。 */
function parseVersion(text: string): { major: number; minor: number; patch: number } | null {
  const match = text.match(/^[0-9]+(\.[0-9]+|)(\.[0-9]+|)/)
  if (!match) return null
  const parts = match[0].split('.')
  return {
    major: parseInt(parts[0], 10),
    minor: parts.length > 1 ? parseInt(parts[1], 10) : 0,
    patch: parts.length > 2 ? parseInt(parts[2], 10) : 0
  }
}

/** 比较 git 版本号（major.minor.patch 逐级）；解析不出时一律视为满足要求（与参考实现一致）。 */
export function isVersionAtLeast(version: string, required: string): boolean {
  const current = parseVersion(version)
  const target = parseVersion(required)
  if (!current || !target) return true
  if (current.major !== target.major) return current.major > target.major
  if (current.minor !== target.minor) return current.minor > target.minor
  return current.patch >= target.patch
}

// —— 仓库根解析（带缓存） ——

// 目录 → 仓库根 的缓存（null = 不在仓库内）；项目移除或需要重验时用 clearRepoRootCache 清理
const repoRootCache = new Map<string, string | null>()

/** 路径统一为 '/' 分隔。 */
function normalizeSep(path: string): string {
  return path.replace(/\\/g, '/')
}

/** realpath 失败（路径不存在等）时视为无别名，原样返回。 */
async function realpathOr(path: string): Promise<string> {
  try {
    return normalizeSep(await fs.realpath(path))
  } catch {
    /* 路径不存在等：视为无符号链接别名 */
    return path
  }
}

/**
 * 无缓存的仓库根查找：rev-parse --show-toplevel + 符号链接回溯（保持用户视角路径）。从嵌套仓库里查得到的
 * 就是离它最近的那个仓库。git 跑不起来（找不到 git、连不上 WSL 发行版）为 undefined：查不了，不等于不在仓库内，不能缓存。
 */
export async function lookupRepoRoot(dir: string): Promise<string | null | undefined> {
  const result = await execGit(dir, ['rev-parse', '--show-toplevel'])
  if (result.error !== null) return undefined
  if (result.code !== 0) return null
  const canonical = normalizeSep(
    normalize(gitOutputToLocal(dir, result.stdout.toString('utf8').trim()))
  )
  // git 返回 canonical 路径；用户路径含符号链接时，逐级向上找与之等价的用户视角路径，
  // 保证 UI 显示与用户登记的项目路径一致；回溯不命中则直接用 git 的结果
  let path = normalizeSep(dir)
  const first = path.indexOf('/')
  for (;;) {
    if (path === canonical || (await realpathOr(path)) === canonical) return path
    const next = path.lastIndexOf('/')
    if (next > -1 && next !== first) path = path.substring(0, next)
    else return canonical
  }
}

/** 解析目录所在仓库的根目录；不在仓库内（含裸仓库）返回 null。结果带模块级缓存。 */
export async function resolveRepoRoot(dir: string): Promise<string | null> {
  const cached = repoRootCache.get(dir)
  if (cached !== undefined) return cached
  const root = await lookupRepoRoot(dir)
  if (root === undefined) return null
  repoRootCache.set(dir, root)
  return root
}

/** 清空仓库根缓存：给 dir 只清该目录（项目移除时用），不给则全清。 */
export function clearRepoRootCache(dir?: string): void {
  if (dir === undefined) repoRootCache.clear()
  else repoRootCache.delete(dir)
}

/** 仓库的两个 gitdir（绝对路径、'/' 分隔）。 */
export interface GitDirs {
  /** 本工作树私有的 gitdir：主工作树即 `<root>/.git`，链接工作树为 `<commonDir>/worktrees/<名>` */
  gitDir: string
  /** 公共 gitdir（refs / objects / worktrees 所在）：主工作树与 gitDir 相同 */
  commonDir: string
}

/**
 * 仓库键：写动作排队与项目监听挂起共用。取公共 gitdir（同仓库各工作树共享 refs，写动作会互相抢锁）；
 * gitdir 解析失败退回仓库根，非仓库（仅 init）为项目路径本身。
 */
export function repoKeyOf(
  projectPath: string,
  repoRoot: string | null,
  gitDirs: GitDirs | null
): string {
  return gitDirs?.commonDir ?? repoRoot ?? projectPath
}

/**
 * 链接工作树的主工作树目录：gitDir ≠ commonDir 且 commonDir 名为 .git 时取其父目录
 * （Zed 同款推导）；主工作树、裸仓库（commonDir 不叫 .git）为 null。输入输出均为 '/' 分隔。
 */
export function mainWorktreePathOf(dirs: GitDirs): string | null {
  if (dirs.gitDir === dirs.commonDir) return null
  if (posix.basename(dirs.commonDir) !== '.git') return null
  return posix.dirname(dirs.commonDir)
}

/**
 * 解析仓库的 gitdir 与公共 gitdir（rev-parse 一次带两个，输出逐行、相对 cwd 或绝对；
 * `--git-common-dir` 需 git ≥ 2.5，低于仓库所有既有 gate）。失败返回 null。
 * 不走缓存：只在对齐项目监听时调用，频率很低。
 */
export async function resolveGitDirs(root: string): Promise<GitDirs | null> {
  const result = await execGit(root, ['rev-parse', '--git-dir', '--git-common-dir'])
  if (result.code !== 0) return null
  const lines = result.stdout
    .toString('utf8')
    .split(EOL_REGEX)
    .filter((line) => line !== '')
  if (lines.length < 2) return null
  const abs = (output: string): string => {
    const p = gitOutputToLocal(root, output)
    return normalizeSep(isAbsolute(p) ? normalize(p) : resolve(root, p))
  }
  return { gitDir: abs(lines[0]), commonDir: abs(lines[1]) }
}

/**
 * 重查仓库根（绕过缓存重新查找并回写）：git init / .git 删除会让缓存失真，重新发现项目的仓库时经此跟进。
 * git 跑不起来为 undefined，缓存维持原样。
 */
export async function refreshRepoRoot(dir: string): Promise<string | null | undefined> {
  const root = await lookupRepoRoot(dir)
  if (root !== undefined) repoRootCache.set(dir, root)
  return root
}
