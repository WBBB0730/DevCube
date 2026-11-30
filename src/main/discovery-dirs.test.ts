import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { findManifestDirs, parseManifestDirs, unknownDiscoveryDirs } from './discovery-dirs'

describe('parseManifestDirs', () => {
  it('取清单所在的子目录：去重、按名排序，项目根自己不算', () => {
    const stdout = [
      './package.json',
      './apps/web/package.json',
      './apps/web/docker-compose.yml',
      './apps/api/go.mod',
      './tools/gen10/Cargo.toml',
      './tools/gen2/Cargo.toml',
      ''
    ].join('\n')
    expect(parseManifestDirs(stdout)).toEqual(['apps/api', 'apps/web', 'tools/gen2', 'tools/gen10'])
  })

  it('认 Windows 的换行与反斜杠，也认不带 ./ 前缀的输出', () => {
    expect(parseManifestDirs('apps\\web\\package.json\r\npackage.json\r\n')).toEqual(['apps/web'])
  })

  it('一个都没有', () => {
    expect(parseManifestDirs('')).toEqual([])
    expect(parseManifestDirs('./package.json\n')).toEqual([])
  })
})

describe('unknownDiscoveryDirs', () => {
  it('只留要靠重找确认的：项目根、名单里的、记为有清单却没被找到的都不算', () => {
    expect(
      unknownDiscoveryDirs(
        ['', 'apps/web', 'apps/web/dist', 'services/api'],
        ['apps/web'],
        new Set(['apps/web/dist'])
      )
    ).toEqual(['services/api'])
  })

  it('没有记过被忽略的目录时，名单外的都要找', () => {
    expect(unknownDiscoveryDirs(['apps/web', 'tools/gen'], [], undefined)).toEqual([
      'apps/web',
      'tools/gen'
    ])
  })

  it('变化都在项目根与名单里：不用找', () => {
    expect(unknownDiscoveryDirs(['', 'apps/web'], ['apps/web'], undefined)).toEqual([])
  })
})

describe('findManifestDirs（真实 rg）', () => {
  let root: string | null = null
  afterEach(() => {
    if (root !== null) rmSync(root, { recursive: true, force: true })
    root = null
  })

  function write(rel: string, text = '{}'): void {
    const path = join(root!, rel)
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, text)
  }

  it('仓库里：深度不限，跳过被忽略的目录、隐藏目录与 node_modules', async () => {
    root = mkdtempSync(join(tmpdir(), 'devcube-manifest-dirs-'))
    execFileSync('git', ['init', '-q'], { cwd: root })
    write('.gitignore', 'dist\n')
    write('package.json')
    write('apps/web/package.json')
    write('apps/web/dist/package.json')
    write('apps/web/node_modules/dep/package.json')
    write('services/api/cmd/go.mod', 'module api')
    write('tools/Gen/Gen.csproj', '<Project />')
    write('.cache/pkg/package.json')
    write('docs/readme.md', '')
    expect(await findManifestDirs(root)).toEqual(['apps/web', 'services/api/cmd', 'tools/Gen'])
  })

  it('上层不是仓库：各嵌套仓库自己的忽略规则照常生效；不在仓库里的只跳隐藏目录与 node_modules', async () => {
    root = mkdtempSync(join(tmpdir(), 'devcube-manifest-dirs-'))
    mkdirSync(join(root, 'web'))
    execFileSync('git', ['init', '-q'], { cwd: join(root, 'web') })
    write('web/.gitignore', 'out\n')
    write('web/package.json')
    write('web/out/package.json')
    write('plain/Cargo.toml', '')
    write('plain/out/package.json')
    write('plain/node_modules/dep/package.json')
    expect(await findManifestDirs(root)).toEqual(['plain', 'plain/out', 'web'])
  })
})
