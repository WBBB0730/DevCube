import { describe, expect, it } from 'vitest'
import {
  canAutoDownload,
  githubReleaseUrl,
  installsOnQuit,
  isReleaseOnlyPackaging,
  isUpdateAllowedForEdition,
  resolveUpdatePackaging,
  shouldShowUpdateButton,
  updateButtonAction
} from './app-update'
import { resolveReleaseEdition } from './release-edition'

describe('resolveUpdatePackaging', () => {
  it('未包装视为开发形态', () => {
    expect(resolveUpdatePackaging({ isPackaged: false, platform: 'darwin' })).toBe('dev')
  })

  it('mac 包装为 macApp', () => {
    expect(resolveUpdatePackaging({ isPackaged: true, platform: 'darwin' })).toBe('macApp')
  })

  it('Windows 无 portable 环境为 nsis', () => {
    expect(resolveUpdatePackaging({ isPackaged: true, platform: 'win32' })).toBe('nsis')
  })

  it('Windows 有 PORTABLE_EXECUTABLE_DIR 为 portable', () => {
    expect(
      resolveUpdatePackaging({
        isPackaged: true,
        platform: 'win32',
        portableExecutableDir: 'C:\\Apps\\DevCube'
      })
    ).toBe('portable')
  })

  it('Linux 带 deb 标记为 deb', () => {
    expect(
      resolveUpdatePackaging({ isPackaged: true, platform: 'linux', linuxPackageType: 'deb' })
    ).toBe('deb')
  })

  it('Linux 有 APPIMAGE 为 appImage', () => {
    expect(
      resolveUpdatePackaging({
        isPackaged: true,
        platform: 'linux',
        appImagePath: '/home/me/devcube-1.0.0.AppImage'
      })
    ).toBe('appImage')
  })

  it('Linux 其余包装形态没有更新渠道', () => {
    expect(resolveUpdatePackaging({ isPackaged: true, platform: 'linux' })).toBe('dev')
    expect(
      resolveUpdatePackaging({ isPackaged: true, platform: 'linux', linuxPackageType: 'rpm' })
    ).toBe('dev')
  })
})

describe('isUpdateAllowedForEdition', () => {
  const stable = resolveReleaseEdition('1.0.0')
  const beta = resolveReleaseEdition('1.0.0-beta.1')

  it('正式只收非 Pre-release 正式版本', () => {
    expect(isUpdateAllowedForEdition(stable, { version: '1.1.0', prerelease: false })).toBe(true)
    expect(isUpdateAllowedForEdition(stable, { version: '1.1.0-beta.1', prerelease: true })).toBe(
      false
    )
    expect(isUpdateAllowedForEdition(stable, { version: '1.1.0', prerelease: true })).toBe(false)
  })

  it('Beta 只收 Pre-release 的 beta 版本', () => {
    expect(isUpdateAllowedForEdition(beta, { version: '1.1.0-beta.2', prerelease: true })).toBe(
      true
    )
    expect(isUpdateAllowedForEdition(beta, { version: '1.1.0', prerelease: false })).toBe(false)
    expect(isUpdateAllowedForEdition(beta, { version: '1.1.0-beta.2', prerelease: false })).toBe(
      false
    )
  })

  it('拒绝不支持的 prerelease 标识', () => {
    expect(isUpdateAllowedForEdition(beta, { version: '1.1.0-alpha.1', prerelease: true })).toBe(
      false
    )
  })
})

describe('shouldShowUpdateButton / updateButtonAction', () => {
  it('可自动更新形态仅 ready 显示，动作为安装', () => {
    for (const p of ['macApp', 'nsis', 'appImage', 'deb'] as const) {
      expect(shouldShowUpdateButton(p, 'ready')).toBe(true)
      expect(shouldShowUpdateButton(p, 'available')).toBe(false)
      expect(shouldShowUpdateButton(p, 'downloading')).toBe(false)
      expect(updateButtonAction(p)).toBe('quitAndInstall')
      expect(canAutoDownload(p)).toBe(true)
      expect(isReleaseOnlyPackaging(p)).toBe(false)
    }
  })

  it('便携与开发在 available 显示，动作为打开 Release', () => {
    for (const p of ['portable', 'dev'] as const) {
      expect(shouldShowUpdateButton(p, 'available')).toBe(true)
      expect(shouldShowUpdateButton(p, 'ready')).toBe(false)
      expect(updateButtonAction(p)).toBe('openRelease')
      expect(canAutoDownload(p)).toBe(false)
      expect(isReleaseOnlyPackaging(p)).toBe(true)
    }
  })
})

describe('installsOnQuit', () => {
  it('可自动更新形态普通退出时顺带安装，deb 除外', () => {
    expect(installsOnQuit('macApp')).toBe(true)
    expect(installsOnQuit('nsis')).toBe(true)
    expect(installsOnQuit('appImage')).toBe(true)
    expect(installsOnQuit('deb')).toBe(false)
  })

  it('仅打开 Release 的形态不安装', () => {
    expect(installsOnQuit('portable')).toBe(false)
    expect(installsOnQuit('dev')).toBe(false)
  })
})

describe('githubReleaseUrl', () => {
  it('补全 v 前缀', () => {
    expect(githubReleaseUrl('1.0.0')).toBe(
      'https://github.com/WBBB0730/DevCube/releases/tag/v1.0.0'
    )
    expect(githubReleaseUrl('v1.0.0-beta.1')).toBe(
      'https://github.com/WBBB0730/DevCube/releases/tag/v1.0.0-beta.1'
    )
  })
})
