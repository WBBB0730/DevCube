/** 主进程 → 渲染层的更新状态快照（IPC 载荷）。 */

import type { AppUpdatePhase, UpdateButtonAction, UpdatePackaging } from './app-update'
import type { ChangelogEntry, ChangelogPreview } from './changelog'

/** 下载中的进度（关于页显示，docs/prd/task-progress.md）：速度与剩余时间同 Task 的计速。 */
export type AppUpdateDownload = {
  doneBytes: number
  totalBytes: number
  speed: number | null
  remainingSeconds: number | null
}

export type AppUpdateState = {
  phase: AppUpdatePhase
  packaging: UpdatePackaging
  /** 当前应用版本（app.getVersion） */
  currentVersion: string
  /** 显示名（DevCube / DevCube Beta） */
  productName: string
  /** 正式 / beta */
  channel: 'stable' | 'beta'
  /** 候选 / 已下载版本；无则为 null */
  availableVersion: string | null
  /** 当前版本之后、到候选版本为止的更新日志段落（新→旧）；无候选或都没写为空 */
  changelog: ChangelogEntry[]
  /** 顶栏是否显示更新按钮 */
  showButton: boolean
  /** 顶栏按钮点击语义；无按钮时仍给出默认，便于关于页分支 */
  buttonAction: UpdateButtonAction
  /** 是否启用检查（未包装开发 / 便携 / 可自动更新为 true；没有更新渠道的包装形态为 false，如 Linux 的解包目录） */
  checksEnabled: boolean
  /** 最近一次检查/下载错误文案；无则为 null */
  lastError: string | null
  /** 下载中的进度；不在下载中、或还没收到第一份进度时为 null */
  download: AppUpdateDownload | null
  /** 关于页仓库链接 */
  repoUrl: string
  /** 关于页 / 便携按钮用的 Release URL；无候选则为仓库 releases 页 */
  releaseUrl: string
}

/** 开发版顶栏绿色按钮：读工作区 CHANGELOG.md 生成的本地预览（更新弹窗所需的全部内容）。 */
export type DevUpdatePreview = ChangelogPreview & {
  productName: string
  currentVersion: string
}
