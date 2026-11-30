import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { SCRIPT_SOURCE } from '../shared/discover-source'
import type { RunConfig } from '../shared/types'
import {
  conventionEntries,
  discoverScripts,
  isFlutterPubspec,
  isManifestName,
  isReferenceAlive,
  packageManagerFor,
  parseScripts,
  pickPackageManager,
  readProjectDiscovery,
  type DiscoverySnapshot,
  type ProjectFingerprints,
  NO_FINGERPRINTS,
  snapshotFromFiles
} from './discovery'

const none: ProjectFingerprints = {
  hasGoMod: false,
  hasCargoToml: false,
  isFlutter: false,
  hasDotnet: false,
  hasCompose: false
}

/** 一个目录的快照：给了什么算什么，其余为空。 */
function snap(
  scripts: Record<string, string> | null = {},
  fingerprints: ProjectFingerprints | null = none,
  packageManager: DiscoverySnapshot['packageManager'] = null
): DiscoverySnapshot {
  return { packageManager, scripts, fingerprints }
}

/** 只有项目根的探测结果。 */
function rootOnly(
  scripts: Record<string, string> | null = {},
  fingerprints: ProjectFingerprints | null = none
): Map<string, DiscoverySnapshot> {
  return new Map([['', snap(scripts, fingerprints)]])
}

describe('pickPackageManager', () => {
  it('按 pnpm > yarn > bun > npm 的优先级选取', () => {
    expect(pickPackageManager(['pnpm-lock.yaml', 'package-lock.json'])).toBe('pnpm')
    expect(pickPackageManager(['yarn.lock', 'package-lock.json'])).toBe('yarn')
    expect(pickPackageManager(['bun.lockb'])).toBe('bun')
    expect(pickPackageManager(['package-lock.json'])).toBe('npm')
  })

  it('没有任何 lockfile 时返回 null', () => {
    expect(pickPackageManager([])).toBeNull()
    expect(pickPackageManager(['README.md'])).toBeNull()
  })
})

describe('parseScripts', () => {
  it('取出 string 类型的 scripts', () => {
    expect(parseScripts('{"scripts":{"dev":"vite","build":"vite build"}}')).toEqual({
      dev: 'vite',
      build: 'vite build'
    })
  })

  it('忽略非 string 的 script 值', () => {
    expect(parseScripts('{"scripts":{"dev":"vite","x":123}}')).toEqual({ dev: 'vite' })
  })

  it('缺 scripts 或 JSON 损坏时返回空对象', () => {
    expect(parseScripts('{}')).toEqual({})
    expect(parseScripts('not json')).toEqual({})
    expect(parseScripts('{"scripts":null}')).toEqual({})
  })
})

describe('isFlutterPubspec', () => {
  it('识别 sdk: flutter', () => {
    expect(isFlutterPubspec('dependencies:\n  flutter:\n    sdk: flutter\n')).toBe(true)
  })

  it('纯 Dart pubspec 不命中', () => {
    expect(isFlutterPubspec('name: x\ndependencies:\n  http: any\n')).toBe(false)
  })
})

describe('conventionEntries', () => {
  it('未命中指纹时为空', () => {
    expect(conventionEntries(none)).toEqual([])
  })

  it('Go 指纹给出约定目录', () => {
    expect(conventionEntries({ ...none, hasGoMod: true })).toEqual([
      { source: 'go', name: 'run', command: 'go run .' },
      { source: 'go', name: 'test', command: 'go test ./...' },
      { source: 'go', name: 'build', command: 'go build' }
    ])
  })

  it('多指纹并存全部给出', () => {
    const entries = conventionEntries({ ...none, hasGoMod: true, hasCompose: true })
    expect(entries.map((e) => e.source)).toEqual(['go', 'go', 'go', 'compose', 'compose'])
  })

  it('Flutter / .NET / Compose / Cargo 约定目录', () => {
    expect(conventionEntries({ ...none, isFlutter: true }).map((e) => e.name)).toEqual([
      'run',
      'test',
      'analyze'
    ])
    expect(conventionEntries({ ...none, hasDotnet: true }).map((e) => e.command)).toEqual([
      'dotnet run',
      'dotnet test',
      'dotnet build'
    ])
    expect(conventionEntries({ ...none, hasCompose: true }).map((e) => e.name)).toEqual([
      'up',
      'up -d'
    ])
    expect(conventionEntries({ ...none, hasCargoToml: true })).toHaveLength(4)
  })
})

describe('discoverScripts', () => {
  const scripts = { dev: 'vite', build: 'vite build', test: 'vitest' }

  it('无配置时清单脚本全部是候补，并带 scripts 来源', () => {
    const result = discoverScripts('/p', rootOnly(scripts), [])
    expect(result.map((s) => s.name)).toEqual(['dev', 'build', 'test'])
    expect(result[0]).toEqual({
      projectPath: '/p',
      dir: '',
      source: SCRIPT_SOURCE,
      name: 'dev',
      command: 'vite'
    })
  })

  it('剔除已晋升的同来源同名项', () => {
    const configs: RunConfig[] = [
      {
        id: '1',
        kind: 'referenced',
        projectPath: '/p',
        source: SCRIPT_SOURCE,
        scriptName: 'dev'
      }
    ]
    expect(discoverScripts('/p', rootOnly(scripts), configs).map((s) => s.name)).toEqual([
      'build',
      'test'
    ])
  })

  it('跨来源同名不互相剔除', () => {
    const configs: RunConfig[] = [
      {
        id: '1',
        kind: 'referenced',
        projectPath: '/p',
        source: SCRIPT_SOURCE,
        scriptName: 'test'
      }
    ]
    const result = discoverScripts('/p', rootOnly(scripts, { ...none, hasGoMod: true }), configs)
    expect(result.some((s) => s.source === 'go' && s.name === 'test')).toBe(true)
    expect(result.some((s) => s.source === SCRIPT_SOURCE && s.name === 'test')).toBe(false)
  })

  it('只按同项目去重，不误伤其它项目的同名 script', () => {
    const configs: RunConfig[] = [
      {
        id: '1',
        kind: 'referenced',
        projectPath: '/other',
        source: SCRIPT_SOURCE,
        scriptName: 'dev'
      }
    ]
    expect(discoverScripts('/p', rootOnly(scripts), configs).map((s) => s.name)).toContain('dev')
  })

  it('命令型配置不影响候补去重', () => {
    const configs: RunConfig[] = [
      { id: '1', kind: 'command', projectPath: '/p', name: 'dev', command: 'echo hi' }
    ]
    expect(discoverScripts('/p', rootOnly(scripts), configs).map((s) => s.name)).toContain('dev')
  })

  it('约定命令接在清单脚本之后', () => {
    const result = discoverScripts('/p', rootOnly({ dev: 'vite' }, { ...none, hasGoMod: true }), [])
    expect(result.map((s) => `${s.source}:${s.name}`)).toEqual([
      'scripts:dev',
      'go:run',
      'go:test',
      'go:build'
    ])
  })

  it('子目录的清单脚本与约定命令各带目录，按探测结果的目录顺序排在项目根之后', () => {
    const discovery = new Map([
      ['', snap({ lint: 'eslint' })],
      ['apps/api', snap({}, { ...none, hasGoMod: true })],
      ['apps/web', snap({ dev: 'vite' })]
    ])
    expect(
      discoverScripts('/p', discovery, []).map((s) => `${s.dir}|${s.source}:${s.name}`)
    ).toEqual([
      '|scripts:lint',
      'apps/api|go:run',
      'apps/api|go:test',
      'apps/api|go:build',
      'apps/web|scripts:dev'
    ])
  })

  it('晋升只剔除同目录的那一条：别的目录与项目根的同名项仍是候补', () => {
    const discovery = new Map([
      ['', snap({ dev: 'turbo dev' })],
      ['apps/api', snap({ dev: 'tsx watch' })],
      ['apps/web', snap({ dev: 'vite' })]
    ])
    const configs: RunConfig[] = [
      {
        id: '1',
        kind: 'referenced',
        projectPath: '/p',
        dir: 'apps/web',
        source: SCRIPT_SOURCE,
        scriptName: 'dev'
      }
    ]
    expect(discoverScripts('/p', discovery, configs).map((s) => s.dir)).toEqual(['', 'apps/api'])
  })

  it('读不到的目录不出候补', () => {
    const discovery = new Map([
      ['', snap({ dev: 'vite' })],
      ['apps/web', snap(null, null)]
    ])
    expect(discoverScripts('/p', discovery, []).map((s) => s.dir)).toEqual([''])
  })
})

describe('isReferenceAlive', () => {
  const discovery = new Map([
    ['', snap({ dev: 'x' }, { ...none, hasGoMod: true })],
    ['apps/web', snap({ build: 'y' })]
  ])

  it('清单脚本看所在目录的 scripts，约定命令看所在目录的指纹', () => {
    expect(isReferenceAlive(discovery, '', SCRIPT_SOURCE, 'dev')).toBe(true)
    expect(isReferenceAlive(discovery, '', 'go', 'test')).toBe(true)
    expect(isReferenceAlive(discovery, '', SCRIPT_SOURCE, 'gone')).toBe(false)
    expect(isReferenceAlive(discovery, '', 'cargo', 'test')).toBe(false)
    expect(isReferenceAlive(discovery, 'apps/web', SCRIPT_SOURCE, 'build')).toBe(true)
  })

  it('只看自己那个目录：项目根有同名的不算', () => {
    expect(isReferenceAlive(discovery, 'apps/web', SCRIPT_SOURCE, 'dev')).toBe(false)
    expect(isReferenceAlive(discovery, 'apps/web', 'go', 'test')).toBe(false)
  })

  it('没有快照、或对应的那一半读不到时按还在算', () => {
    expect(isReferenceAlive(discovery, 'apps/api', SCRIPT_SOURCE, 'dev')).toBe(true)
    const unread = new Map([['', snap(null, none)]])
    expect(isReferenceAlive(unread, '', SCRIPT_SOURCE, 'dev')).toBe(true)
    expect(isReferenceAlive(unread, '', 'go', 'test')).toBe(false)
    expect(isReferenceAlive(new Map([['', snap({}, null)]]), '', 'go', 'test')).toBe(true)
  })
})

describe('packageManagerFor', () => {
  it('取从该目录往上最近的 lockfile；都没有为 null', () => {
    const discovery = new Map([
      ['', snap({}, none, 'pnpm')],
      ['apps/web', snap()],
      ['legacy', snap({}, none, 'yarn')],
      ['legacy/admin', snap()]
    ])
    expect(packageManagerFor(discovery, '')).toBe('pnpm')
    expect(packageManagerFor(discovery, 'apps/web')).toBe('pnpm')
    expect(packageManagerFor(discovery, 'legacy/admin')).toBe('yarn')
    expect(packageManagerFor(new Map([['', snap()]]), 'apps/web')).toBeNull()
  })
})

describe('isManifestName', () => {
  it('清单与约定指纹算，lockfile 与其它文件不算', () => {
    expect(isManifestName('package.json')).toBe(true)
    expect(isManifestName('go.mod')).toBe(true)
    expect(isManifestName('docker-compose.yml')).toBe(true)
    expect(isManifestName('App.csproj')).toBe(true)
    expect(isManifestName('pnpm-lock.yaml')).toBe(false)
    expect(isManifestName('tsconfig.json')).toBe(false)
  })
})

describe('readProjectDiscovery', () => {
  let root: string | null = null
  afterEach(() => {
    if (root !== null) rmSync(root, { recursive: true, force: true })
    root = null
  })

  it('项目根与各子目录各读一份；子目录不在了按空目录算', () => {
    root = mkdtempSync(join(tmpdir(), 'devcube-discovery-'))
    writeFileSync(join(root, 'package.json'), JSON.stringify({ scripts: { lint: 'eslint' } }))
    writeFileSync(join(root, 'pnpm-lock.yaml'), '')
    mkdirSync(join(root, 'apps', 'api'), { recursive: true })
    writeFileSync(join(root, 'apps', 'api', 'go.mod'), 'module api')
    const discovery = readProjectDiscovery(root, ['apps/api', 'apps/gone'])
    expect([...discovery.keys()]).toEqual(['', 'apps/api', 'apps/gone'])
    expect(discovery.get('')).toMatchObject({ packageManager: 'pnpm', scripts: { lint: 'eslint' } })
    expect(discovery.get('apps/api')?.fingerprints?.hasGoMod).toBe(true)
    expect(discovery.get('apps/gone')).toEqual({
      packageManager: null,
      scripts: {},
      fingerprints: NO_FINGERPRINTS
    })
  })

  it('项目根都读不到时子目录一概按读不到算', () => {
    root = mkdtempSync(join(tmpdir(), 'devcube-discovery-'))
    const discovery = readProjectDiscovery(join(root, 'missing'), ['apps/api'])
    const unread = { packageManager: null, scripts: null, fingerprints: null }
    expect(discovery.get('')).toEqual(unread)
    expect(discovery.get('apps/api')).toEqual(unread)
  })
})

describe('snapshotFromFiles', () => {
  it('由根目录条目与清单原文得出包管理器、脚本与指纹', () => {
    expect(
      snapshotFromFiles({
        names: ['package.json', 'pnpm-lock.yaml', 'go.mod', 'compose.yaml', 'app.csproj'],
        packageJson: '{"scripts":{"dev":"vite"}}',
        pubspec: null
      })
    ).toEqual({
      packageManager: 'pnpm',
      scripts: { dev: 'vite' },
      fingerprints: { ...NO_FINGERPRINTS, hasGoMod: true, hasCompose: true, hasDotnet: true }
    })
  })

  it('没有 package.json 为空脚本；读失败为 null（对账时保留引用）；解析失败同本机读取按空', () => {
    expect(snapshotFromFiles({ names: [], packageJson: null, pubspec: null }).scripts).toEqual({})
    expect(
      snapshotFromFiles({ names: ['package.json'], packageJson: undefined, pubspec: null }).scripts
    ).toBeNull()
    expect(
      snapshotFromFiles({ names: ['package.json'], packageJson: '{oops', pubspec: null }).scripts
    ).toEqual({})
  })

  it('pubspec.yaml 决定 Flutter；它在但读失败时指纹整份不可用', () => {
    const flutter = 'dependencies:\n  flutter:\n    sdk: flutter\n'
    expect(
      snapshotFromFiles({ names: ['pubspec.yaml'], packageJson: null, pubspec: flutter })
        .fingerprints?.isFlutter
    ).toBe(true)
    expect(
      snapshotFromFiles({ names: ['pubspec.yaml'], packageJson: null, pubspec: undefined })
        .fingerprints
    ).toBeNull()
  })

  it('根目录读不到：三项都不可用', () => {
    expect(snapshotFromFiles({ names: null, packageJson: null, pubspec: null })).toEqual({
      packageManager: null,
      scripts: null,
      fingerprints: null
    })
  })
})
