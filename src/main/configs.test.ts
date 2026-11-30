import { describe, expect, it } from 'vitest'
import { SCRIPT_SOURCE } from '../shared/discover-source'
import type { RunConfig } from '../shared/types'
import { promote, reconcile } from './configs'

describe('promote', () => {
  it('首次运行的 script 被晋升为引用型配置（带来源）', () => {
    const result = promote([], '/p', '', SCRIPT_SOURCE, 'dev', 'id1')
    expect(result).toEqual([
      {
        id: 'id1',
        kind: 'referenced',
        projectPath: '/p',
        source: SCRIPT_SOURCE,
        scriptName: 'dev'
      }
    ])
  })

  it('已晋升过的同来源同名不重复追加', () => {
    const existing: RunConfig[] = [
      {
        id: 'id1',
        kind: 'referenced',
        projectPath: '/p',
        source: SCRIPT_SOURCE,
        scriptName: 'dev'
      }
    ]
    expect(promote(existing, '/p', '', SCRIPT_SOURCE, 'dev', 'id2')).toBe(existing)
  })

  it('不同来源的同名各自晋升', () => {
    const existing: RunConfig[] = [
      {
        id: 'id1',
        kind: 'referenced',
        projectPath: '/p',
        source: SCRIPT_SOURCE,
        scriptName: 'test'
      }
    ]
    const result = promote(existing, '/p', '', 'go', 'test', 'id2')
    expect(result).toHaveLength(2)
  })

  it('子目录里的 script 晋升时带上目录；与项目根、别的子目录的同名项各自晋升', () => {
    const root = promote([], '/p', '', SCRIPT_SOURCE, 'dev', 'id1')
    const web = promote(root, '/p', 'apps/web', SCRIPT_SOURCE, 'dev', 'id2')
    expect(web[1]).toEqual({
      id: 'id2',
      kind: 'referenced',
      projectPath: '/p',
      dir: 'apps/web',
      source: SCRIPT_SOURCE,
      scriptName: 'dev'
    })
    const api = promote(web, '/p', 'apps/api', SCRIPT_SOURCE, 'dev', 'id3')
    expect(api).toHaveLength(3)
    expect(promote(api, '/p', 'apps/web', SCRIPT_SOURCE, 'dev', 'id4')).toBe(api)
  })

  it('不同项目的同名 script 各自晋升', () => {
    const existing: RunConfig[] = [
      {
        id: 'id1',
        kind: 'referenced',
        projectPath: '/p',
        source: SCRIPT_SOURCE,
        scriptName: 'dev'
      }
    ]
    const result = promote(existing, '/other', '', SCRIPT_SOURCE, 'dev', 'id2')
    expect(result).toHaveLength(2)
  })
})

describe('reconcile', () => {
  it('所引用的清单脚本 / 约定命令已不在的引用型配置被删除', () => {
    const configs: RunConfig[] = [
      { id: '1', kind: 'referenced', projectPath: '/p', source: SCRIPT_SOURCE, scriptName: 'dev' },
      { id: '2', kind: 'referenced', projectPath: '/p', source: SCRIPT_SOURCE, scriptName: 'gone' },
      { id: '3', kind: 'referenced', projectPath: '/p', source: 'go', scriptName: 'test' }
    ]
    expect(reconcile(configs, (c) => c.scriptName !== 'gone').map((c) => c.id)).toEqual(['1', '3'])
  })

  it('命令型、服务器上与数据源上的配置不参与对账', () => {
    const configs: RunConfig[] = [
      { id: '1', kind: 'command', projectPath: '/p', name: 'x', command: 'anything' },
      { id: '2', kind: 'remote', serverId: 's1', name: 'logs', command: 'ls' },
      { id: '3', kind: 'dataSource', dataSourceId: 'd1', name: 'clean', script: 'select 1' }
    ]
    expect(reconcile(configs, () => false)).toEqual(configs)
  })
})
