// 项目的探测结果从哪儿来（docs/prd/wsl-project.md）：本机项目现读；WSL 项目经发行版里的小助手读取并缓存，
// 建树、对账与运行只读缓存——建树时不能访问 `\\wsl.localhost\…`（访问本身就会唤醒发行版）。从未连上的项目没有结果。
// 两者读的目录相同：项目根，加上有清单的与引用型配置所在的子目录（见 discovery-dirs）。
import type { RunConfig } from '../shared/types'
import { wslDistroOf, wslToLinuxPath } from '../shared/wsl-path'
import {
  readProjectDiscovery,
  snapshotFromFiles,
  type DiscoverySnapshot,
  type ProjectDiscovery
} from './discovery'
import { discoveryDirsOf } from './discovery-dirs'
import { getConfigs } from './store'
import { connectWsl, wslReadDir, wslReadFile } from './wsl'

const cache = new Map<string, ProjectDiscovery>()

/**
 * 项目的探测结果；WSL 项目从未连上过（还没读到过）时为 null。configs 为当前全部配置（引用型配置所在的子目录
 * 也要读），由调用方取一次传进来。
 */
export function projectDiscovery(
  projectPath: string,
  configs: readonly RunConfig[]
): ProjectDiscovery | null {
  if (wslDistroOf(projectPath) === null) {
    return readProjectDiscovery(projectPath, discoveryDirsOf(projectPath, configs))
  }
  return cache.get(projectPath) ?? null
}

/**
 * 读发行版里一个目录的探测快照，口径同本机读取。目录不在时：missingAsEmpty（子目录）按空目录算，否则（项目根）
 * 按读不到算。
 */
async function readWslSnapshot(
  distro: string,
  dirPath: string,
  missingAsEmpty: boolean
): Promise<{ snapshot: DiscoverySnapshot; missing: boolean }> {
  const listed = await wslReadDir(distro, dirPath)
  const names = listed.notFound ? (missingAsEmpty ? [] : null) : listed.names
  const file = async (name: string): Promise<string | null | undefined> => {
    if (names === null || !names.includes(name)) return null
    try {
      return (await wslReadFile(distro, `${dirPath}/${name}`))?.toString('utf8') ?? null
    } catch {
      return undefined
    }
  }
  return {
    snapshot: snapshotFromFiles({
      names,
      packageJson: await file('package.json'),
      pubspec: await file('pubspec.yaml')
    }),
    missing: listed.notFound
  }
}

/** 重读一个 WSL 项目的探测结果（需其发行版已连上）；连接断了等读不到时保留旧结果。 */
export async function refreshWslDiscovery(projectPath: string): Promise<void> {
  const wsl = wslToLinuxPath(projectPath)
  if (wsl === null) return
  try {
    const root = await readWslSnapshot(wsl.distro, wsl.path, false)
    const discovery = new Map([['', root.snapshot]])
    // 项目根在、子目录却不在了，按空目录算；项目根都不在时子目录不读（没有快照，对账时保留引用）
    if (!root.missing) {
      for (const dir of discoveryDirsOf(projectPath, getConfigs())) {
        const { snapshot } = await readWslSnapshot(wsl.distro, `${wsl.path}/${dir}`, true)
        discovery.set(dir, snapshot)
      }
    }
    cache.set(projectPath, discovery)
  } catch {
    // 连接断了等：保留旧结果
  }
}

/** WSL 项目还没有探测结果时先连上读一次（运行引用型配置、探测脚本前要知道命令）；连不上则作罢。 */
export async function ensureWslDiscovery(projectPath: string): Promise<void> {
  const distro = wslDistroOf(projectPath)
  if (distro === null || cache.has(projectPath)) return
  try {
    await connectWsl(distro)
  } catch {
    return
  }
  await refreshWslDiscovery(projectPath)
}

/** 项目移除：丢掉它的探测结果。 */
export function forgetWslDiscovery(projectPath: string): void {
  cache.delete(projectPath)
}
