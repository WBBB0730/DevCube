import { randomUUID } from 'node:crypto'
import type { DiscoverSource } from '../shared/discover-source'
import type { RunParams } from '../shared/run-params'
import { referencedDir } from '../shared/runnable'
import { configOwnerKey } from '../shared/tree-entry'
import type {
  EditableRunConfig,
  EditableRunConfigInput,
  ReferencedRunConfig,
  RunConfig
} from '../shared/types'
import { isReferenceAlive } from './discovery'
import { deleteRunParams, getConfigs, getProjects, setConfigs, setRunParams } from './store'
import { projectDiscovery } from './wsl-discovery'

// —— 纯核心（供测试） ——

/**
 * 晋升：若 (projectPath, dir, source, scriptName) 尚无引用型配置，则追加一条；否则原样返回。
 * dir 为清单所在的子目录，项目根为空串（落盘时不写这一项，同没有子目录之前的档案）。
 */
export function promote(
  configs: RunConfig[],
  projectPath: string,
  dir: string,
  source: DiscoverSource,
  scriptName: string,
  id: string
): RunConfig[] {
  const exists = configs.some(
    (c) =>
      c.kind === 'referenced' &&
      c.projectPath === projectPath &&
      referencedDir(c) === dir &&
      c.source === source &&
      c.scriptName === scriptName
  )
  if (exists) return configs
  return [
    ...configs,
    { id, kind: 'referenced', projectPath, ...(dir === '' ? {} : { dir }), source, scriptName }
  ]
}

/** 对账：删除所引用的清单脚本 / 约定命令已不在的引用型配置（还在不在由 isAlive 判断）。 */
export function reconcile(
  configs: RunConfig[],
  isAlive: (config: ReferencedRunConfig) => boolean
): RunConfig[] {
  return configs.filter((c) => c.kind !== 'referenced' || isAlive(c))
}

// —— store 包装 ——

/** 运行 / 选中一条探测脚本时调用：若尚未晋升，则创建引用型配置并落盘。 */
export function promoteScript(
  projectPath: string,
  dir: string,
  source: DiscoverSource,
  scriptName: string
): void {
  setConfigs(promote(getConfigs(), projectPath, dir, source, scriptName, randomUUID()))
}

/**
 * 依据各项目当前清单脚本与约定指纹做一次对账；落盘并返回**被删除的配置**（供调用方销毁其会话）。
 * 项目未登记（交由 removeProject）、WSL 项目还没读到过探测结果时不对账（保留引用）。
 */
export function reconcileConfigs(): RunConfig[] {
  const before = getConfigs()
  const discoveryByProject = new Map(
    getProjects().map((p) => [p.path, projectDiscovery(p.path, before)])
  )
  const after = reconcile(before, (c) => {
    const discovery = discoveryByProject.get(c.projectPath)
    return (
      discovery === undefined ||
      discovery === null ||
      isReferenceAlive(discovery, referencedDir(c), c.source, c.scriptName)
    )
  })
  const afterIds = new Set(after.map((c) => c.id))
  const removed = before.filter((c) => !afterIds.has(c.id))
  if (removed.length) setConfigs(after)
  return removed
}

/** 新建一条命令型配置（本机、服务器上或数据源上）。 */
export function createCommandConfig(input: EditableRunConfigInput): void {
  const config: EditableRunConfig = { ...input, id: randomUUID() }
  setConfigs([...getConfigs(), config])
}

/** 覆盖更新一条命令型配置（本机、服务器上或数据源上）。 */
export function updateCommandConfig(config: EditableRunConfig): void {
  setConfigs(getConfigs().map((c) => (c.id === config.id ? config : c)))
}

/**
 * 按 id 删除任意配置（引用型删除即「取消晋升」，script 会重新回到候补区）；命令型配置记住的参数值一并删掉。
 */
export function deleteConfig(id: string): void {
  setConfigs(getConfigs().filter((c) => c.id !== id))
  deleteRunParams([id])
}

/**
 * 记下命令型配置这次运行填的参数值。配置已不在（参数框关掉之前被删掉）或是引用型时不记，免得留下没人用的记录。
 */
export function saveRunParams(configId: string, params: RunParams): void {
  if (getConfigs().some((c) => c.id === configId && c.kind !== 'referenced')) {
    setRunParams(configId, params)
  }
}

/**
 * 重排某左树条目（Project / Server / Data Source）下的配置顺序。其它条目的配置相对顺序不变
 * （树、服务器与数据源列表都按条目过滤，跨条目顺序无关紧要）。
 */
export function reorderConfigs(ownerKey: string, orderedIds: string[]): void {
  const configs = getConfigs()
  const byId = new Map(configs.map((c) => [c.id, c]))
  const reordered = orderedIds
    .map((id) => byId.get(id))
    .filter((c): c is RunConfig => !!c && configOwnerKey(c) === ownerKey)
  const others = configs.filter((c) => configOwnerKey(c) !== ownerKey)
  setConfigs([...others, ...reordered])
}

/**
 * 移除左树条目（Project / Server / Data Source）时删掉它名下的全部配置（记住的参数值一并删掉）；
 * 返回被删的配置（供调用方销毁其会话）。
 */
export function deleteConfigsOf(ownerKey: string): RunConfig[] {
  const configs = getConfigs()
  const removed = configs.filter((c) => configOwnerKey(c) === ownerKey)
  if (removed.length) {
    setConfigs(configs.filter((c) => configOwnerKey(c) !== ownerKey))
    deleteRunParams(removed.map((c) => c.id))
  }
  return removed
}
