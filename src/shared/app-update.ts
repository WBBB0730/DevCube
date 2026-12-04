/** 应用内更新策略（形态 / 身份过滤 / 顶栏按钮）。实现细节见 docs/prd/release-and-update.md、ADR-0008。 */

import { resolveReleaseEdition, type ReleaseEdition } from './release-edition'

/** 包装形态：决定能否静默下载安装。 */
export type UpdatePackaging = 'dev' | 'macApp' | 'nsis' | 'portable' | 'appImage' | 'deb'

/** 更新流水线对外可观察阶段（供关于页与顶栏）。 */
/** upToDate = 已检查且无适用更新（含启动后尚未完成首次检查前的占位）。 */
export type AppUpdatePhase =
  'checking' | 'upToDate' | 'available' | 'downloading' | 'ready' | 'error'

export type UpdateCandidate = {
  version: string
  /** GitHub Release 是否标为 Pre-release */
  prerelease: boolean
}

export type UpdateButtonAction = 'quitAndInstall' | 'openRelease'

export const GITHUB_REPO_URL = 'https://github.com/WBBB0730/DevCube'

/** 指向某一版 GitHub Release 页（tag 带或不带 v 前缀均可）。 */
export function githubReleaseUrl(version: string): string {
  const tag = version.startsWith('v') ? version : `v${version}`
  return `${GITHUB_REPO_URL}/releases/tag/${tag}`
}

/**
 * 解析当前包装形态。
 * Windows Portable 由 electron-builder 注入的 PORTABLE_EXECUTABLE_DIR 判别。
 * Linux 与 electron-updater 选更新器的顺序一致：先看 deb 打包时写进资源目录的安装形态标记，再看 AppImage 运行时
 * 注入的 APPIMAGE；两者都没有（如解包目录）即没有更新渠道，归为 `dev`。
 */
export function resolveUpdatePackaging(input: {
  isPackaged: boolean
  platform: NodeJS.Platform
  portableExecutableDir?: string | undefined
  linuxPackageType?: string | undefined
  appImagePath?: string | undefined
}): UpdatePackaging {
  if (!input.isPackaged) return 'dev'
  if (input.platform === 'win32') {
    return input.portableExecutableDir ? 'portable' : 'nsis'
  }
  if (input.platform === 'darwin') return 'macApp'
  if (input.platform === 'linux') {
    if (input.linuxPackageType === 'deb') return 'deb'
    if (input.appImagePath) return 'appImage'
  }
  return 'dev'
}

/** 该形态是否走静默下载 + quitAndInstall。 */
export function canAutoDownload(packaging: UpdatePackaging): boolean {
  return !isReleaseOnlyPackaging(packaging)
}

/**
 * 已下好的更新是否在普通退出时顺带装上。deb 的安装要管理员授权，授权框只该在用户点「立即更新」时出现，
 * 普通退出不装。
 */
export function installsOnQuit(packaging: UpdatePackaging): boolean {
  return canAutoDownload(packaging) && packaging !== 'deb'
}

/** 只检查并打开 GitHub Release，不静默下载安装（便携 + 未包装开发）。 */
export function isReleaseOnlyPackaging(packaging: UpdatePackaging): boolean {
  return packaging === 'portable' || packaging === 'dev'
}

/**
 * 候选是否属于当前 Release Edition（身份封闭）。
 * 正式：非 Pre-release 且版本解析为正式；Beta：Pre-release 且版本解析为 beta。
 */
export function isUpdateAllowedForEdition(
  edition: ReleaseEdition,
  candidate: UpdateCandidate
): boolean {
  if (edition.channel === 'stable') {
    if (candidate.prerelease) return false
  } else if (!candidate.prerelease) {
    return false
  }

  try {
    return resolveReleaseEdition(candidate.version).channel === edition.channel
  } catch {
    return false
  }
}

/** 顶栏更新按钮是否显示。 */
export function shouldShowUpdateButton(packaging: UpdatePackaging, phase: AppUpdatePhase): boolean {
  if (isReleaseOnlyPackaging(packaging)) return phase === 'available'
  return phase === 'ready'
}

/** 顶栏更新按钮点击语义。 */
export function updateButtonAction(packaging: UpdatePackaging): UpdateButtonAction {
  return isReleaseOnlyPackaging(packaging) ? 'openRelease' : 'quitAndInstall'
}
