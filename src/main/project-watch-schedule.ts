// 项目监听的通知调度（纯函数，供 project-watchers 与单测）：discovery / files / git 三个通道
// 共用一轮待发——尾沿防抖 + 最长等待；git 通道按仓库攒待 check-ignore 的工作区路径。
// 仓库忙时挂起、转闲补发由 project-watchers 负责（依赖写动作队列的运行期状态）。

import type { WatchEventClass } from './project-watch-classify'

/** 尾沿防抖：本轮最后一个事件后安静这么久才发出。 */
export const WATCH_DEBOUNCE_MS = 750
/** 最长等待：从本轮首个事件起最多这么久必发一次（持续有事件也不无限推迟）。 */
export const WATCH_MAX_WAIT_MS = 2000
/** 一轮内待 check-ignore 的工作区路径（discovery 通道为有变化的目录）上限；超过则本轮直接强制刷新。 */
export const PENDING_PATHS_MAX = 200

/** 一个仓库的 git 通道：强制刷新（元数据 / 需重扫），或待 check-ignore 的工作区相对路径。 */
export type GitPending = { mode: 'force' } | { mode: 'paths'; paths: Set<string> }

/**
 * discovery 通道：清单 / lockfile / 约定指纹有变化的目录（相对项目根，项目根为空串），与子目录名单是否要重找
 * （目录数超过上限时也直接重找）。
 */
export interface DiscoveryPending {
  dirs: Set<string>
  scan: boolean
}

/** 一轮待发的通知：各通道是否有变化。 */
export interface PendingChanges {
  discovery: DiscoveryPending
  files: boolean
  /** 各仓库的 git 通道（键为 WatchRepo.path）；没有的仓库即无变化 */
  git: Map<string, GitPending>
  /** 仓库清单可能变了：重新发现 */
  probe: boolean
  /** 监听报事件已丢：全部仓库强制刷新 */
  rescan: boolean
}

export function emptyPending(): PendingChanges {
  return {
    discovery: { dirs: new Set(), scan: false },
    files: false,
    git: new Map(),
    probe: false,
    rescan: false
  }
}

export function hasDiscoveryPending(discovery: DiscoveryPending): boolean {
  return discovery.scan || discovery.dirs.size > 0
}

export function hasPending(pending: PendingChanges): boolean {
  return (
    hasDiscoveryPending(pending.discovery) ||
    pending.files ||
    pending.git.size > 0 ||
    pending.probe ||
    pending.rescan
  )
}

function addGitPath(pending: PendingChanges, repo: string, relPath: string): void {
  const git = pending.git.get(repo)
  if (git === undefined) {
    pending.git.set(repo, { mode: 'paths', paths: new Set([relPath]) })
  } else if (git.mode === 'paths') {
    if (git.paths.size >= PENDING_PATHS_MAX) pending.git.set(repo, { mode: 'force' })
    else git.paths.add(relPath)
  }
}

/** 把一条已分类的事件并入本轮待发（原地更新）。 */
export function addWatchChange(pending: PendingChanges, cls: WatchEventClass): void {
  switch (cls.kind) {
    case 'discovery':
      if (pending.discovery.dirs.size >= PENDING_PATHS_MAX) pending.discovery.scan = true
      else pending.discovery.dirs.add(cls.dir)
      return
    case 'discovery-scan':
      pending.discovery.scan = true
      return
    case 'files':
      pending.files = true
      return
    case 'git-meta':
      pending.git.set(cls.repo, { mode: 'force' })
      return
    case 'git-probe':
      pending.probe = true
      return
    case 'git-worktree':
      addGitPath(pending, cls.repo, cls.relPath)
      return
  }
}

/** 监听报「事件已丢、需重扫」：这批不可信，各通道都强制刷新，仓库清单也重新发现。 */
export function markRescan(pending: PendingChanges): void {
  pending.discovery.scan = true
  pending.files = true
  pending.probe = true
  pending.rescan = true
}

/** 距发出的延迟：尾沿防抖，但不超过本轮首个事件起的最长等待。 */
export function watchFlushDelay(firstEventAt: number, now: number): number {
  return Math.max(0, Math.min(WATCH_DEBOUNCE_MS, firstEventAt + WATCH_MAX_WAIT_MS - now))
}
