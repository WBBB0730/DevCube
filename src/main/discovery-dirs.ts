// 项目里「有清单的子目录」（docs/prd/discovered-script-subdirs.md，ADR-0067）：Discovered Script 不只看项目根。
// 整个项目、深度不限，跳过隐藏目录、node_modules 与被 git 忽略的目录（同嵌套仓库的找法，见 git-repos）。
// 只记目录、不记内容：
// - 找：rg --files 按清单文件名列一遍（忽略规则交给 rg，与文件名索引同一个工具；WSL 项目在它的发行版里跑）。大项目要
//   零点几秒，所以只在后台做——启动时、新添项目时、监听看到名单可能变了时；同时在跑的不超过两个。
// - 记：名单按项目落盘，下次启动直接按它读，后台那一遍只负责校正。
// - 读：名单里各目录的内容与项目根同一套读法（见 discovery 的 readProjectDiscovery），不落盘。
// 引用型配置还在不在只看它自己那个目录，不看这份名单（见 discovery 的 isReferenceAlive）：找得慢、找失败都不会误删。

import { join } from 'node:path'
import { promises as fs } from 'original-fs'
import pLimit from 'p-limit'
import { compareFileNames } from '../shared/files'
import { referencedDir } from '../shared/runnable'
import type { RunConfig } from '../shared/types'
import { wslToLinuxPath } from '../shared/wsl-path'
import { isManifestName, MANIFEST_GLOBS, type DiscoveryChange } from './discovery'
import { runRg } from './rg'
import { deleteDiscoveryDirs, getDiscoveryDirs, setDiscoveryDirs } from './store'
import { wslReadDir } from './wsl'

/** rg --files 的输出 → 有清单的子目录（相对项目根、`/` 分隔、按名自然排序；项目根自己不在其中）。 */
export function parseManifestDirs(stdout: string): string[] {
  const dirs = new Set<string>()
  for (const line of stdout.split(/\r?\n/)) {
    const rel = line.split('\\').join('/').replace(/^\.\//, '')
    const slash = rel.lastIndexOf('/')
    if (slash > 0) dirs.add(rel.slice(0, slash))
  }
  return [...dirs].sort(compareFileNames)
}

/** 名单的内存副本（store 每次读取都读盘，而建树、监听事件都要用它）：首次用到时整份载入，之后与落盘同步改。 */
let listed: Map<string, string[]> | null = null

/** 项目里有清单的子目录（上次找到的；还没找过为空）。 */
export function listedDiscoveryDirs(projectPath: string): readonly string[] {
  listed ??= new Map(Object.entries(getDiscoveryDirs()))
  return listed.get(projectPath) ?? []
}

function saveListedDirs(projectPath: string, dirs: string[]): void {
  listedDiscoveryDirs(projectPath)
  listed!.set(projectPath, dirs)
  setDiscoveryDirs(projectPath, dirs)
}

/** 要读探测快照的子目录：有清单的，加上引用型配置所在的（后者不依赖找到与否），按名排序。 */
export function discoveryDirsOf(projectPath: string, configs: readonly RunConfig[]): string[] {
  const dirs = new Set(listedDiscoveryDirs(projectPath))
  for (const config of configs) {
    if (config.kind !== 'referenced' || config.projectPath !== projectPath) continue
    const dir = referencedDir(config)
    if (dir !== '') dirs.add(dir)
  }
  return [...dirs].sort(compareFileNames)
}

/** 找一遍；rg 跑不起来、被结束或出错为 null（不等于没有）。 */
export async function findManifestDirs(projectPath: string): Promise<string[] | null> {
  const chunks: Buffer[] = []
  const { code, error } = await runRg(
    projectPath,
    // 隐藏目录 rg 缺省就不进；node_modules 不在仓库里时没有忽略规则可依，显式排除
    [
      '--files',
      '--no-messages',
      ...MANIFEST_GLOBS.flatMap((glob) => ['-g', glob]),
      '-g',
      '!**/node_modules'
    ],
    (chunk) => chunks.push(chunk),
    () => {}
  ).done
  // 0 = 有；1 = 一个都没有；2 = 有读不了的条目，照常用列出来的（同文件名索引）
  if (error !== null || (code !== 0 && code !== 1 && code !== 2)) return null
  return parseManifestDirs(Buffer.concat(chunks).toString('utf8'))
}

/** 目录里现在有没有清单文件（WSL 项目经发行版里的小助手列目录）；读不到按没有算。 */
async function hasManifest(projectPath: string, dir: string): Promise<boolean> {
  const wsl = wslToLinuxPath(projectPath)
  const names = await (
    wsl === null
      ? fs.readdir(join(projectPath, dir))
      : wslReadDir(wsl.distro, `${wsl.path}/${dir}`).then((listed) => listed.names)
  ).catch(() => [])
  return names.some(isManifestName)
}

const limit = pLimit(2)
/** 这次启动以来找过（或正在找）的项目 */
const scanned = new Set<string>()
/** 在途的那一遍（每项目至多一遍） */
const inflight = new Map<string, Promise<void>>()
/** 在途期间又要找：这一遍结束后再找一遍 */
const queued = new Set<string>()
/** 监听报来、还不在名单里的目录：等下一遍的结果，没被找到的记入 rejected */
const candidates = new Map<string, Set<string>>()
/** 有清单却没被找到的目录（被忽略的构建产物等）：它们的变化不再触发重找，直到名单整个重找 */
const rejected = new Map<string, Set<string>>()

let onChange: (projectPath: string) => void = () => {}

/** 名单变了时通知（重读探测结果、对账、推树）。 */
export function onDiscoveryDirsChange(listener: (projectPath: string) => void): void {
  onChange = listener
}

async function scanOnce(projectPath: string): Promise<void> {
  const asked = candidates.get(projectPath)
  candidates.delete(projectPath)
  const found = await limit(() => findManifestDirs(projectPath))
  if (found === null) return
  // 报来的目录没被找到：清单还在的是被忽略了；清单已经删了的不算（以后再出现还要找）
  const ignored: string[] = []
  await Promise.all(
    [...(asked ?? [])]
      .filter((dir) => !found.includes(dir))
      .map(async (dir) => {
        if (await hasManifest(projectPath, dir)) ignored.push(dir)
      })
  )
  // 找的途中项目被移除（forgetDiscoveryDirs 清掉了在途登记）：结果作废
  if (!inflight.has(projectPath)) return
  if (ignored.length > 0) {
    const skipped = rejected.get(projectPath) ?? new Set<string>()
    for (const dir of ignored) skipped.add(dir)
    rejected.set(projectPath, skipped)
  }
  if (found.join('\0') === listedDiscoveryDirs(projectPath).join('\0')) return
  saveListedDirs(projectPath, found)
  onChange(projectPath)
}

/** 在后台把项目里有清单的子目录找一遍（在途时排到它后面再找一遍），名单变了经 onDiscoveryDirsChange 通知。 */
export function scanDiscoveryDirs(projectPath: string): void {
  scanned.add(projectPath)
  if (inflight.has(projectPath)) {
    queued.add(projectPath)
    return
  }
  const run = scanOnce(projectPath)
    // 这一遍没成（如名单写盘失败）：名单保持原样，下次再找
    .catch(() => undefined)
    .finally(() => {
      if (inflight.get(projectPath) !== run) return
      inflight.delete(projectPath)
      if (queued.delete(projectPath)) scanDiscoveryDirs(projectPath)
    })
  inflight.set(projectPath, run)
}

/**
 * 监听报来有变化的目录里，哪些要靠重找才知道算不算数：不是项目根、不在名单里、也没被记为「有清单却没被找到」的。
 * 名单里的目录内容现读，不用找。
 */
export function unknownDiscoveryDirs(
  dirs: readonly string[],
  listedDirs: readonly string[],
  rejectedDirs: ReadonlySet<string> | undefined
): string[] {
  return dirs.filter(
    (dir) => dir !== '' && !listedDirs.includes(dir) && rejectedDirs?.has(dir) !== true
  )
}

/** 这次启动以来还没找过就找一遍（启动时、新添项目时）。 */
export function ensureDiscoveryDirsScanned(projectPath: string): void {
  if (!scanned.has(projectPath)) scanDiscoveryDirs(projectPath)
}

/**
 * 监听报来一轮变化：名单要重找（目录被删或改名、忽略规则变了、事件丢了），或有不在名单里的目录出现了清单时，
 * 后台重找一遍；只是名单里的目录内容变了则不用找（内容现读）。
 */
export function noteDiscoveryChange(projectPath: string, change: DiscoveryChange): void {
  if (change.scan) {
    rejected.delete(projectPath)
    scanDiscoveryDirs(projectPath)
    return
  }
  const fresh = unknownDiscoveryDirs(
    change.dirs,
    listedDiscoveryDirs(projectPath),
    rejected.get(projectPath)
  )
  if (fresh.length === 0) return
  const waiting = candidates.get(projectPath) ?? new Set<string>()
  for (const dir of fresh) waiting.add(dir)
  candidates.set(projectPath, waiting)
  scanDiscoveryDirs(projectPath)
}

/** 项目移除：丢掉它的名单与在途状态。 */
export function forgetDiscoveryDirs(projectPath: string): void {
  scanned.delete(projectPath)
  inflight.delete(projectPath)
  queued.delete(projectPath)
  candidates.delete(projectPath)
  rejected.delete(projectPath)
  listed?.delete(projectPath)
  deleteDiscoveryDirs(projectPath)
}
