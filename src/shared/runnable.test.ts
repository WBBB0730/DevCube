import { describe, expect, it } from 'vitest'
import { SCRIPT_SOURCE } from './discover-source'
import {
  configKey,
  configLabel,
  filesTabKey,
  isFilesTabKey,
  isResidentDataSourceTabKey,
  isResidentTabKey,
  newDataSourceTabKey,
  plainRunnableName,
  residentDataSourceTabKey,
  scriptKey
} from './runnable'
import type { RunConfig } from './types'

const SEP = String.fromCharCode(0)

describe('runnable keys', () => {
  it('引用型配置与同目录同源同名探测脚本共享 key（保证晋升后单实例连续）', () => {
    const cfg: RunConfig = {
      id: '1',
      kind: 'referenced',
      projectPath: '/p',
      source: SCRIPT_SOURCE,
      scriptName: 'dev'
    }
    expect(configKey(cfg)).toBe(scriptKey('/p', '', SCRIPT_SOURCE, 'dev'))
    expect(configKey({ ...cfg, dir: 'apps/web' })).toBe(
      scriptKey('/p', 'apps/web', SCRIPT_SOURCE, 'dev')
    )
  })

  it('不同来源同名 key 不同', () => {
    expect(scriptKey('/p', '', SCRIPT_SOURCE, 'test')).not.toBe(scriptKey('/p', '', 'go', 'test'))
  })

  it('不同目录同名 key 不同；子目录的 key 不与「把那个子目录登记成项目」的 key 相撞', () => {
    expect(scriptKey('/p', 'apps/web', SCRIPT_SOURCE, 'dev')).not.toBe(
      scriptKey('/p', 'apps/api', SCRIPT_SOURCE, 'dev')
    )
    expect(scriptKey('/p', 'web', SCRIPT_SOURCE, 'dev')).not.toBe(
      scriptKey('/p/web', '', SCRIPT_SOURCE, 'dev')
    )
  })

  it('显示名：引用型为脚本名加所在的子目录，命令型只有名字；写成一段文字时子目录放括号里', () => {
    const referenced: RunConfig = {
      id: '1',
      kind: 'referenced',
      projectPath: '/p',
      dir: 'apps/web',
      source: SCRIPT_SOURCE,
      scriptName: 'dev'
    }
    expect(configLabel(referenced)).toEqual({ name: 'dev', dir: 'apps/web' })
    expect(configLabel({ ...referenced, dir: undefined })).toEqual({ name: 'dev', dir: '' })
    expect(
      configLabel({ id: '2', kind: 'command', projectPath: '/p', name: 'api', command: 'x' })
    ).toEqual({ name: 'api', dir: '' })
    expect(plainRunnableName('dev', 'apps/web')).toBe('dev (apps/web)')
    expect(plainRunnableName('dev', '')).toBe('dev')
  })

  it('命令型配置按 id 生成独立 key', () => {
    const cfg: RunConfig = {
      id: 'abc',
      kind: 'command',
      projectPath: '/p',
      name: 'x',
      command: 'ls'
    }
    expect(configKey(cfg)).toBe(`cmd${SEP}abc`)
  })

  it('数据源上的配置同命令型，按 id 生成 key', () => {
    const cfg: RunConfig = {
      id: 'd-1',
      kind: 'dataSource',
      dataSourceId: 'd1',
      name: 'clean',
      script: 'delete from sessions'
    }
    expect(configKey(cfg)).toBe(`cmd${SEP}d-1`)
  })

  it('Files Tab 键与常驻判定', () => {
    expect(filesTabKey('/p')).toBe('files:/p')
    expect(isFilesTabKey('files:/p')).toBe(true)
    expect(isResidentTabKey('files:/p')).toBe(true)
    expect(isResidentTabKey('git:/p')).toBe(true)
    expect(isResidentTabKey('terminal:1')).toBe(false)
  })

  it('另开的 Data Source Tab 键每次不同，且不算常驻', () => {
    const key = newDataSourceTabKey()
    expect(key).toMatch(/^db-tab:/)
    expect(newDataSourceTabKey()).not.toBe(key)
    expect(isResidentDataSourceTabKey(key)).toBe(false)
    expect(isResidentTabKey(key)).toBe(false)
    expect(isResidentTabKey(residentDataSourceTabKey('datasource:d1'))).toBe(true)
  })
})
