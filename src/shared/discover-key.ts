import type { DiscoverSource } from './discover-source'

/** 目录、来源与名的拼接分隔符（与 runnable scriptKey 段分隔一致，用 NUL）。 */
export const DISCOVER_KEY_SEP = String.fromCharCode(0)

/**
 * 对账 / 晋升去重用的引用键：`dir + NUL + source + NUL + name`。
 * dir 为清单所在的子目录（相对项目根，`/` 分隔），项目根为空串。
 */
export function discoverRefKey(dir: string, source: DiscoverSource, name: string): string {
  return `${dir}${DISCOVER_KEY_SEP}${source}${DISCOVER_KEY_SEP}${name}`
}
