/**
 * 应用内更新编排：检查节奏、身份过滤、下载/便携降级、状态推送。
 * 策略纯函数见 shared/app-update；产品范围见 docs/prd/release-and-update.md。
 */

import { existsSync, readFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { app, autoUpdater as nativeAutoUpdater, BrowserWindow, shell } from 'electron'
import { autoUpdater, type UpdateInfo } from 'electron-updater'
import {
  canAutoDownload,
  GITHUB_REPO_URL,
  githubReleaseUrl,
  installsOnQuit,
  isReleaseOnlyPackaging,
  isUpdateAllowedForEdition,
  resolveUpdatePackaging,
  shouldShowUpdateButton,
  updateButtonAction,
  type AppUpdatePhase,
  type UpdatePackaging
} from '../shared/app-update'
import type {
  AppUpdateDownload,
  AppUpdateState,
  DevUpdatePreview
} from '../shared/app-update-state'
import {
  parseChangelog,
  pickChangelogEntries,
  previewChangelog,
  type ChangelogEntry
} from '../shared/changelog'
import { IPC } from '../shared/ipc'
import { resolveReleaseEdition } from '../shared/release-edition'
import { addSpeedSample, remainingSecondsOf, speedOf, type SpeedSample } from '../shared/task'
import { broadcast } from './app-window'
import { runningConfigIds } from './runner'
import { getRunsToRerun, setRunsToRerun } from './store'

const STARTUP_JITTER_MAX_MS = 30_000
const CHECK_INTERVAL_MS = 4 * 60 * 60 * 1000
/** 检查失败（如发版窗口期内 Atom 指向无资产 tag）后的静默重试间隔。 */
const CHECK_RETRY_MS = 15 * 60 * 1000
/** 进入关于自动检查的冷却（手动「检查更新」可 force 绕过）。 */
const CHECK_COOLDOWN_MS = 5 * 60 * 1000
/** 下载中每隔这么久补一个样本：停住时速度也会回落（同任务登记处）。 */
const DOWNLOAD_TICK_MS = 1000

let packaging: UpdatePackaging = 'dev'
let phase: AppUpdatePhase = 'upToDate'
let availableVersion: string | null = null
let changelog: ChangelogEntry[] = []
let lastError: string | null = null
let started = false
/** 是否接线并跑检查（未包装开发与可更新包装形态为 true）。 */
let checksEnabled = false
/** 这次退出由「立即更新」发起（quitForUpdate）。 */
let quittingForUpdate = false
/** 已交给 electron-updater 安装（退出清理之后）。 */
let installing = false
let startupTimer: ReturnType<typeof setTimeout> | null = null
let intervalTimer: ReturnType<typeof setInterval> | null = null
let retryTimer: ReturnType<typeof setTimeout> | null = null
/** 进行中的检查；并发调用共用同一 Promise，避免早退 snapshot 竞态。 */
let checkPromise: Promise<void> | null = null
/** 最近一次真正开始检查的时间（含后台 jitter / 周期）。 */
let lastCheckStartedAt = 0
/** 下载进度与计速样本；离开下载中即清掉。 */
let download: AppUpdateDownload | null = null
let downloadSamples: SpeedSample[] = []
let downloadTimer: ReturnType<typeof setInterval> | null = null

function edition(): ReturnType<typeof resolveReleaseEdition> {
  return resolveReleaseEdition(app.getVersion())
}

function buildState(): AppUpdateState {
  const ed = edition()
  const showButton = shouldShowUpdateButton(packaging, phase)
  const buttonAction = updateButtonAction(packaging)
  return {
    phase,
    packaging,
    currentVersion: app.getVersion(),
    productName: ed.productName,
    channel: ed.channel,
    availableVersion,
    changelog,
    showButton,
    buttonAction,
    checksEnabled,
    lastError,
    download: phase === 'downloading' ? download : null,
    repoUrl: GITHUB_REPO_URL,
    releaseUrl: availableVersion
      ? githubReleaseUrl(availableVersion)
      : `${GITHUB_REPO_URL}/releases`
  }
}

/** 推给全部窗口：主窗口与 Preview Window 的顶栏 / 设置弹窗共用同一份更新状态。 */
function emit(): void {
  broadcast(IPC.appUpdateState, buildState())
}

function setPhase(next: AppUpdatePhase): void {
  if (next !== phase) {
    resetDownload()
    // 下载一开始即记 0 字节：第一份进度到来时即可算出速度
    if (next === 'downloading') downloadSamples = [{ at: Date.now(), bytes: 0 }]
  }
  phase = next
  emit()
}

/** 记一份下载进度：按已下字节计速，知道总量即有剩余时间。 */
function sampleDownload(doneBytes: number, totalBytes: number): void {
  downloadSamples = addSpeedSample(downloadSamples, { at: Date.now(), bytes: doneBytes })
  const speed = speedOf(downloadSamples)
  download = {
    doneBytes,
    totalBytes,
    speed,
    remainingSeconds: remainingSecondsOf(doneBytes, totalBytes, speed)
  }
}

function resetDownload(): void {
  download = null
  downloadSamples = []
  if (downloadTimer !== null) clearInterval(downloadTimer)
  downloadTimer = null
}

/**
 * 采纳 / 清空候选，版本号与更新日志一起换。日志来自说明单：打包时整份 CHANGELOG.md 写进
 * releaseNotes（ADR-0024），这里挑出当前版本之后、到候选为止的段落。说明单里没有这一项的旧版本，
 * electron-updater 会退回读 Release 正文（HTML），里面没有版本标题，挑出来为空。
 */
function setCandidate(info: UpdateInfo | null): void {
  availableVersion = info?.version ?? null
  changelog =
    info !== null && typeof info.releaseNotes === 'string'
      ? pickChangelogEntries(parseChangelog(info.releaseNotes), app.getVersion(), info.version)
      : []
}

function candidateFromInfo(info: UpdateInfo): { version: string; prerelease: boolean } | null {
  try {
    const ed = resolveReleaseEdition(info.version)
    return { version: info.version, prerelease: ed.prerelease }
  } catch {
    return null
  }
}

function clearRetryTimer(): void {
  if (retryTimer) {
    clearTimeout(retryTimer)
    retryTimer = null
  }
}

/** 已有「可安装 / 仅打开 Release」结果时，复检失败不降级。 */
function shouldPreserveUpdateOffer(): boolean {
  return phase === 'ready' || (phase === 'available' && isReleaseOnlyPackaging(packaging))
}

/** 检查失败：对外当无更新，不展示错误，稍后静默再查。已有可用更新时不降级。 */
function treatCheckFailureAsUpToDate(err: unknown): void {
  const message = err instanceof Error ? err.message : String(err)
  console.warn('[app-updater] check failed; treat as up to date, retry later:', message)
  lastError = null
  if (shouldPreserveUpdateOffer()) {
    emit()
    scheduleCheckRetry()
    return
  }
  setCandidate(null)
  setPhase('upToDate')
  scheduleCheckRetry()
}

function scheduleCheckRetry(): void {
  if (!checksEnabled) return
  clearRetryTimer()
  retryTimer = setTimeout(() => {
    retryTimer = null
    void runCheck()
  }, CHECK_RETRY_MS)
}

async function runCheck(): Promise<void> {
  if (!checksEnabled) return
  // 下载中不打断。
  if (phase === 'downloading') return
  if (checkPromise) {
    await checkPromise
    return
  }

  checkPromise = (async () => {
    lastCheckStartedAt = Date.now()
    clearRetryTimer()
    lastError = null
    // 已有可用更新结果时仍可复检，但不把 UI 打回 checking。
    if (!shouldPreserveUpdateOffer()) setPhase('checking')
    try {
      await autoUpdater.checkForUpdates()
    } catch (err) {
      treatCheckFailureAsUpToDate(err)
    }
  })()

  try {
    await checkPromise
  } finally {
    checkPromise = null
  }
}

function wireUpdater(): void {
  autoUpdater.autoDownload = false
  // 退出安装由清理完成后的 installDownloadedUpdate 显式触发（与退出确认 / 清理编排配合）。
  autoUpdater.autoInstallOnAppQuit = false
  // mac 的 quitAndInstall 忽略 isForceRunAfter，只看此开关；Win/Linux 非静默安装也走它。
  autoUpdater.autoRunAppAfterInstall = true
  autoUpdater.allowPrerelease = edition().channel === 'beta'
  // 官方：未包装测更新 UI 需 forceDevUpdateConfig + 根目录 dev-app-update.yml。
  if (packaging === 'dev') {
    autoUpdater.forceDevUpdateConfig = true
  }

  autoUpdater.on('checking-for-update', () => {
    lastError = null
    if (!shouldPreserveUpdateOffer()) setPhase('checking')
  })

  autoUpdater.on('update-available', (info) => {
    const candidate = candidateFromInfo(info)
    if (!candidate || !isUpdateAllowedForEdition(edition(), candidate)) {
      setCandidate(null)
      // 跨线 / 非法候选：当作没有适用更新，避免误下正式包到 Beta。
      setPhase('upToDate')
      return
    }
    setCandidate(info)
    lastError = null
    if (!canAutoDownload(packaging)) {
      setPhase('available')
      return
    }
    setPhase('downloading')
    void autoUpdater.downloadUpdate().catch((err: unknown) => {
      lastError = err instanceof Error ? err.message : String(err)
      setPhase('error')
    })
  })

  autoUpdater.on('download-progress', (info) => {
    if (phase !== 'downloading') return
    sampleDownload(info.transferred, info.total)
    downloadTimer ??= setInterval(() => {
      if (download === null) return
      sampleDownload(download.doneBytes, download.totalBytes)
      emit()
    }, DOWNLOAD_TICK_MS)
    emit()
  })

  autoUpdater.on('update-not-available', () => {
    if (shouldPreserveUpdateOffer()) return
    setCandidate(null)
    lastError = null
    setPhase('upToDate')
  })

  autoUpdater.on('update-downloaded', (info) => {
    const candidate = candidateFromInfo(info)
    if (!candidate || !isUpdateAllowedForEdition(edition(), candidate)) {
      setCandidate(null)
      setPhase('upToDate')
      return
    }
    setCandidate(info)
    lastError = null
    setPhase('ready')
  })

  autoUpdater.on('error', (err) => {
    // 安装没成（如 deb 更新时取消了管理员授权）：退出清理已经做完，照常退出，下好的更新留到下次。
    if (installing) {
      app.exit(0)
      return
    }
    // 下载失败仍标 error（关于页可提示）；检查失败静默当无更新。
    if (phase === 'downloading') {
      lastError = err instanceof Error ? err.message : String(err)
      setPhase('error')
      return
    }
    if (phase === 'ready') {
      emit()
      return
    }
    treatCheckFailureAsUpToDate(err)
  })
}

/** deb 打包时写进资源目录的安装形态标记（electron-updater 据此选更新器）；别的形态没有这个文件。 */
function readLinuxPackageType(): string | undefined {
  const file = join(process.resourcesPath, 'package-type')
  return existsSync(file) ? readFileSync(file, 'utf8').trim() : undefined
}

/**
 * 应用就绪后启动。
 * 未包装开发：官方 forceDevUpdateConfig，策略同便携（只检查 / 开 Release）。
 * 包装后仍解析为 `dev`（没有更新渠道的形态，如 Linux 的解包目录）：不启用检查。
 */
export function startAppUpdater(): void {
  packaging = resolveUpdatePackaging({
    isPackaged: app.isPackaged,
    platform: process.platform,
    portableExecutableDir: process.env.PORTABLE_EXECUTABLE_DIR,
    linuxPackageType: process.platform === 'linux' ? readLinuxPackageType() : undefined,
    appImagePath: process.env.APPIMAGE
  })

  if (started) {
    emit()
    return
  }
  started = true

  // 包装后的 `dev` 没有更新渠道：此时 electron-updater 的检查直接返回、不发任何事件，接上只会一直停在检查中。
  if (packaging === 'dev' && app.isPackaged) {
    checksEnabled = false
    phase = 'upToDate'
    emit()
    return
  }

  checksEnabled = true
  wireUpdater()
  emit()

  const jitter = Math.floor(Math.random() * STARTUP_JITTER_MAX_MS)
  startupTimer = setTimeout(() => {
    startupTimer = null
    void runCheck()
  }, jitter)

  intervalTimer = setInterval(() => {
    void runCheck()
  }, CHECK_INTERVAL_MS)
}

export function getAppUpdateState(): AppUpdateState {
  return buildState()
}

/**
 * 供关于页调用。
 * - 默认受 5 分钟冷却（进入关于自动查）。
 * - `force: true` 绕过冷却（手动点「检查更新」）。
 * - 已有进行中的检查则等待汇合。
 */
export async function checkAppUpdates(opts?: { force?: boolean }): Promise<AppUpdateState> {
  if (!checksEnabled) return buildState()
  if (checkPromise) {
    await checkPromise
    return buildState()
  }
  const force = opts?.force === true
  if (!force && lastCheckStartedAt > 0 && Date.now() - lastCheckStartedAt < CHECK_COOLDOWN_MS) {
    return buildState()
  }
  await runCheck()
  return buildState()
}

/**
 * 顶栏 / 关于：按形态打开 Release，或经 quitForUpdate 退出、清理后安装。
 * 不可在此处直接 `quitAndInstall`：会被 before-quit 的 preventDefault 吞掉（表现为按钮无反应）。
 */
export function performUpdateButtonAction(): { startedInstall: boolean } {
  const state = buildState()
  if (!state.showButton) return { startedInstall: false }

  if (state.buttonAction === 'openRelease') {
    void shell.openExternal(state.releaseUrl)
    return { startedInstall: false }
  }

  if (phase !== 'ready') return { startedInstall: false }
  quitForUpdate()
  return { startedInstall: true }
}

/**
 * 「重启并更新」：记下运行中的配置（新版本启动后问一次要不要重新运行），再走 `app.quit()` 让 before-quit 清理；有待装
 * 更新时清理后安装，开发版绿色预览钮没有更新可装，就只是退出。调用方须已先过退出确认（取消时什么都不记）。
 */
export function quitForUpdate(): void {
  quittingForUpdate = true
  setRunsToRerun(runningConfigIds())
  app.quit()
}

/** 上次点「立即更新」退出时运行中的配置 id；取一次即清空，新版本启动后只问一次。 */
export function takeRunsToRerun(): string[] {
  const ids = getRunsToRerun()
  if (ids.length > 0) setRunsToRerun([])
  return ids
}

/** 开发版顶栏绿色按钮：读工作区 CHANGELOG.md 做本地预览，不联网（docs/prd/release-and-update.md）。 */
export async function getDevChangelogPreview(): Promise<DevUpdatePreview> {
  const markdown = await readFile(join(app.getAppPath(), 'CHANGELOG.md'), 'utf8')
  return {
    productName: edition().productName,
    currentVersion: app.getVersion(),
    ...previewChangelog(parseChangelog(markdown), app.getVersion())
  }
}

/**
 * 这次退出是否应安装已下载更新（由 before-quit 在清理完成后调用 install）：「立即更新」发起的一律安装，
 * 普通退出按形态（deb 不装，见 installsOnQuit）。
 */
export function canInstallUpdateOnQuit(): boolean {
  if (phase !== 'ready') return false
  return quittingForUpdate ? canAutoDownload(packaging) : installsOnQuit(packaging)
}

/**
 * 安装已下载更新。调用前须已完成退出清理。
 *
 * macOS（Squirrel.Mac）：会拦截退出的 before-quit / window-all-closed / close 监听
 * 必须先卸掉，并在 before-quit-for-update 里 app.exit，否则常出现装完不重开
 *（electron-builder#8997 主流做法）。勿在带 preventDefault 的 before-quit 同步栈里调用。
 */
export function installDownloadedUpdate(): void {
  installing = true
  autoUpdater.autoRunAppAfterInstall = true

  if (process.platform === 'darwin') {
    app.removeAllListeners('before-quit')
    app.removeAllListeners('window-all-closed')
    for (const w of BrowserWindow.getAllWindows()) {
      if (w.isDestroyed()) continue
      w.removeAllListeners('close')
    }
    nativeAutoUpdater.once('before-quit-for-update', () => {
      app.exit(0)
    })
  }

  autoUpdater.quitAndInstall(false, true)
}

export function disposeAppUpdater(): void {
  if (startupTimer) clearTimeout(startupTimer)
  if (intervalTimer) clearInterval(intervalTimer)
  clearRetryTimer()
  startupTimer = null
  intervalTimer = null
}
