import { readdirSync, readFileSync } from 'fs'
import { join } from 'path'
import { discoverRefKey } from '../shared/discover-key'
import { SCRIPT_SOURCE, type DiscoverSource } from '../shared/discover-source'
import { referencedDir } from '../shared/runnable'
import type {
  DiscoveredScript,
  PackageManager,
  ReferencedRunConfig,
  RunConfig
} from '../shared/types'

// lockfile → 包管理器，按优先级排列。
const LOCKFILES: ReadonlyArray<readonly [string, PackageManager]> = [
  ['pnpm-lock.yaml', 'pnpm'],
  ['yarn.lock', 'yarn'],
  ['bun.lockb', 'bun'],
  ['bun.lock', 'bun'],
  ['package-lock.json', 'npm']
]

export const LOCKFILE_NAMES: readonly string[] = LOCKFILES.map(([f]) => f)

/** 约定指纹用的固定文件名（.NET 工程文件另按扩展名枚举）。 */
export const CONVENTION_WATCH_FILES: readonly string[] = [
  'go.mod',
  'Cargo.toml',
  'pubspec.yaml',
  'compose.yaml',
  'compose.yml',
  'docker-compose.yaml',
  'docker-compose.yml'
]

/**
 * 找「有清单的子目录」时要列的文件（rg 的 glob，只按文件名）：清单脚本的 `package.json` 与各约定的指纹文件。
 * lockfile 不算：只有它没有清单的目录没有可检测的东西。
 */
export const MANIFEST_GLOBS: readonly string[] = [
  'package.json',
  ...CONVENTION_WATCH_FILES,
  '*.csproj',
  '*.sln'
]

const COMPOSE_FILES = new Set([
  'compose.yaml',
  'compose.yml',
  'docker-compose.yaml',
  'docker-compose.yml'
])

/** 一个目录（项目根或有清单的子目录）的指纹事实（纯函数输入；由 IO 层采集）。 */
export interface ProjectFingerprints {
  hasGoMod: boolean
  hasCargoToml: boolean
  isFlutter: boolean
  hasDotnet: boolean
  hasCompose: boolean
}

type ConventionEntry = readonly [name: string, command: string]

const CONVENTIONS: ReadonlyArray<{
  source: Exclude<DiscoverSource, 'scripts'>
  when: (fp: ProjectFingerprints) => boolean
  entries: readonly ConventionEntry[]
}> = [
  {
    source: 'go',
    when: (fp) => fp.hasGoMod,
    entries: [
      ['run', 'go run .'],
      ['test', 'go test ./...'],
      ['build', 'go build']
    ]
  },
  {
    source: 'cargo',
    when: (fp) => fp.hasCargoToml,
    entries: [
      ['run', 'cargo run'],
      ['test', 'cargo test'],
      ['build', 'cargo build'],
      ['check', 'cargo check']
    ]
  },
  {
    source: 'flutter',
    when: (fp) => fp.isFlutter,
    entries: [
      ['run', 'flutter run'],
      ['test', 'flutter test'],
      ['analyze', 'flutter analyze']
    ]
  },
  {
    source: 'dotnet',
    when: (fp) => fp.hasDotnet,
    entries: [
      ['run', 'dotnet run'],
      ['test', 'dotnet test'],
      ['build', 'dotnet build']
    ]
  },
  {
    source: 'compose',
    when: (fp) => fp.hasCompose,
    entries: [
      ['up', 'docker compose up'],
      ['up -d', 'docker compose up -d']
    ]
  }
]

/** 纯函数：给定项目根现存的文件名集合，按优先级选出包管理器。 */
export function pickPackageManager(presentFiles: readonly string[]): PackageManager | null {
  for (const [file, pm] of LOCKFILES) {
    if (presentFiles.includes(file)) return pm
  }
  return null
}

/** 纯函数：解析 package.json 文本，取出 string 类型的 scripts；损坏/缺失则空。 */
export function parseScripts(jsonText: string): Record<string, string> {
  try {
    const pkg = JSON.parse(jsonText) as { scripts?: unknown }
    const scripts = pkg?.scripts
    if (!scripts || typeof scripts !== 'object') return {}
    const out: Record<string, string> = {}
    for (const [name, cmd] of Object.entries(scripts as Record<string, unknown>)) {
      if (typeof cmd === 'string') out[name] = cmd
    }
    return out
  } catch {
    return {}
  }
}

/** 纯函数：pubspec 是否声明 flutter SDK 依赖（`sdk: flutter`）。 */
export function isFlutterPubspec(text: string): boolean {
  return /^\s*sdk:\s*flutter\s*$/m.test(text)
}

/** 纯函数：根目录文件名是否表示 .NET 工程。 */
export function isDotnetProjectFile(fileName: string): boolean {
  return fileName.endsWith('.csproj') || fileName.endsWith('.sln')
}

/** 纯函数：根目录文件名是否表示 Compose 清单。 */
export function isComposeFile(fileName: string): boolean {
  return COMPOSE_FILES.has(fileName)
}

/** 纯函数：文件名是否为清单（清单脚本的 `package.json` 或某个约定的指纹文件；与 MANIFEST_GLOBS 同一范围）。 */
export function isManifestName(fileName: string): boolean {
  return (
    fileName === 'package.json' ||
    CONVENTION_WATCH_FILES.includes(fileName) ||
    isDotnetProjectFile(fileName)
  )
}

/** 纯函数：从指纹派生约定命令条目（尚未过滤晋升）。 */
export function conventionEntries(
  fingerprints: ProjectFingerprints
): ReadonlyArray<{ source: DiscoverSource; name: string; command: string }> {
  const out: Array<{ source: DiscoverSource; name: string; command: string }> = []
  for (const group of CONVENTIONS) {
    if (!group.when(fingerprints)) continue
    for (const [name, command] of group.entries) {
      out.push({ source: group.source, name, command })
    }
  }
  return out
}

/** 约定命令：按来源 + 名查固定命令行；未命中返回 null。 */
export function conventionCommand(
  source: DiscoverSource,
  name: string,
  fingerprints: ProjectFingerprints
): string | null {
  if (source === SCRIPT_SOURCE) return null
  const hit = conventionEntries(fingerprints).find((e) => e.source === source && e.name === name)
  return hit?.command ?? null
}

/** 一个目录的探测快照：包管理器、清单脚本与约定指纹；读不到的为 null（对账时保留引用，展示时按空）。 */
export interface DiscoverySnapshot {
  packageManager: PackageManager | null
  scripts: Record<string, string> | null
  fingerprints: ProjectFingerprints | null
}

/**
 * 一个项目的探测结果：各目录的快照，键为相对项目根、`/` 分隔的目录，项目根为空串（排第一个，其后按目录名）。
 * 子目录只有「有清单的」与「引用型配置所在的」两种（见 discovery-dirs）。
 */
export type ProjectDiscovery = ReadonlyMap<string, DiscoverySnapshot>

/** 监听报来的一轮变化：dirs 为清单 / lockfile / 约定指纹有变化的目录（项目根为空串），scan 为子目录名单要重找。 */
export interface DiscoveryChange {
  dirs: string[]
  scan: boolean
}

/** 上一级目录（`/` 分隔的相对目录）；顶层目录的上一级是项目根（空串）。 */
function parentDir(dir: string): string {
  const slash = dir.lastIndexOf('/')
  return slash < 0 ? '' : dir.slice(0, slash)
}

/**
 * 某目录里的清单脚本用哪个包管理器跑：从它往上（到项目根为止）最近的 lockfile。workspace 的 lockfile 在
 * workspace 根，子包目录里没有。都没有为 null（运行时回退 npm）。
 */
export function packageManagerFor(discovery: ProjectDiscovery, dir: string): PackageManager | null {
  for (let at = dir; ; at = parentDir(at)) {
    const pm = discovery.get(at)?.packageManager ?? null
    if (pm !== null || at === '') return pm
  }
}

/**
 * 纯函数：派生 Discovered Script —— 各目录的清单脚本 + 约定命令，去掉已晋升的 (目录, 来源, 名)。
 */
export function discoverScripts(
  projectPath: string,
  discovery: ProjectDiscovery,
  configs: RunConfig[]
): DiscoveredScript[] {
  const promoted = new Set(
    configs
      .filter(
        (c): c is ReferencedRunConfig => c.kind === 'referenced' && c.projectPath === projectPath
      )
      .map((c) => discoverRefKey(referencedDir(c), c.source, c.scriptName))
  )
  const out: DiscoveredScript[] = []
  for (const [dir, snapshot] of discovery) {
    const entries = [
      ...Object.entries(snapshot.scripts ?? {}).map(([name, command]) => ({
        source: SCRIPT_SOURCE,
        name,
        command
      })),
      ...conventionEntries(snapshot.fingerprints ?? NO_FINGERPRINTS)
    ]
    for (const { source, name, command } of entries) {
      if (promoted.has(discoverRefKey(dir, source, name))) continue
      out.push({ projectPath, dir, source, name, command })
    }
  }
  return out
}

/**
 * 引用 (目录, 来源, 名) 所指的清单脚本或约定命令是否还在。只看它自己那个目录的快照，不看找到了哪些子目录；
 * 没有快照、或快照里对应的那一半读不到时按还在算——对账时保留引用，避免读盘失败或原子写的瞬间误删。
 */
export function isReferenceAlive(
  discovery: ProjectDiscovery,
  dir: string,
  source: DiscoverSource,
  name: string
): boolean {
  const snapshot = discovery.get(dir)
  if (snapshot === undefined) return true
  if (source === SCRIPT_SOURCE)
    return snapshot.scripts === null || Object.hasOwn(snapshot.scripts, name)
  return (
    snapshot.fingerprints === null ||
    conventionEntries(snapshot.fingerprints).some((e) => e.source === source && e.name === name)
  )
}

/** 没有任何指纹（读不到时展示用）。 */
export const NO_FINGERPRINTS: ProjectFingerprints = {
  hasGoMod: false,
  hasCargoToml: false,
  isFlutter: false,
  hasDotnet: false,
  hasCompose: false
}

/**
 * 由一个目录的条目名与两份清单原文得出探测快照（纯函数；WSL 项目由发行版里的小助手读取，见 wsl-discovery）。
 * names 为 null 即目录读不到；packageJson / pubspec 为 null 即没有这个文件，undefined 即有但读失败。
 * 口径同下面的本机读取（对账专用的那组）。
 */
export function snapshotFromFiles(input: {
  names: readonly string[] | null
  packageJson: string | null | undefined
  pubspec: string | null | undefined
}): DiscoverySnapshot {
  const { names, packageJson, pubspec } = input
  if (names === null) return { packageManager: null, scripts: null, fingerprints: null }
  const scripts =
    packageJson === undefined ? null : packageJson === null ? {} : parseScripts(packageJson)
  const pubspecUnreadable = names.includes('pubspec.yaml') && pubspec === undefined
  return {
    packageManager: pickPackageManager(LOCKFILE_NAMES.filter((f) => names.includes(f))),
    scripts,
    fingerprints: pubspecUnreadable
      ? null
      : {
          hasGoMod: names.includes('go.mod'),
          hasCargoToml: names.includes('Cargo.toml'),
          isFlutter: typeof pubspec === 'string' && isFlutterPubspec(pubspec),
          hasDotnet: names.some(isDotnetProjectFile),
          hasCompose: names.some(isComposeFile)
        }
  }
}

// —— IO 包装（依赖 fs，不依赖 electron，便于测试其纯函数） ——

/** 列目录：读不到为 null；missing 为目录不存在（区别于没权限等读失败）。 */
function readNames(dirPath: string): { names: string[] | null; missing: boolean } {
  try {
    return { names: readdirSync(dirPath), missing: false }
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code
    return { names: null, missing: code === 'ENOENT' || code === 'ENOTDIR' }
  }
}

/**
 * 一个目录的探测快照：按条目名再按需读两份清单，交给 snapshotFromFiles（与 WSL 项目同一套口径）。
 * 名单里有、读却失败（编辑器原子写 unlink→rename 的瞬间）记为读失败，对账时保留引用而不是全删。
 */
function snapshotOfDir(dirPath: string, names: string[] | null): DiscoverySnapshot {
  if (names === null) return snapshotFromFiles({ names: null, packageJson: null, pubspec: null })
  const read = (name: string): string | null | undefined => {
    if (!names.includes(name)) return null
    try {
      return readFileSync(join(dirPath, name), 'utf8')
    } catch {
      return undefined
    }
  }
  return snapshotFromFiles({
    names,
    packageJson: read('package.json'),
    pubspec: read('pubspec.yaml')
  })
}

/**
 * 本机项目的探测结果：项目根加上给定的子目录，每个目录列一次、现读。
 * 项目根读得到、子目录却不在了，按空目录算（它里面的引用随之删除，同项目根的清单被删）；
 * 项目根都读不到时（如所在的盘没挂上）子目录一概按读不到算，对账时保留引用。
 */
export function readProjectDiscovery(
  projectPath: string,
  dirs: readonly string[]
): ProjectDiscovery {
  const root = readNames(projectPath)
  const discovery = new Map([['', snapshotOfDir(projectPath, root.names)]])
  for (const dir of dirs) {
    const dirPath = join(projectPath, dir)
    const listed = root.names === null ? { names: null, missing: false } : readNames(dirPath)
    discovery.set(dir, snapshotOfDir(dirPath, listed.missing ? [] : listed.names))
  }
  return discovery
}
