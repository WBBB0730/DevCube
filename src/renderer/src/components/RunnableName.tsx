import { cn } from '@renderer/lib/utils'

/**
 * 运行配置的名字；清单在子目录里的引用型配置另带灰字的子目录（相对项目根）。左树的配置行与运行会话 Tab 共用这一处
 * 写法：缺省写成一行，子目录跟在名字后面，宽度不够时先缩子目录；stacked 时分两行，子目录在名字下面（两行合计
 * 36px，所在的行要放到 46px 高；没有子目录的仍是一行）。两行时整体上移 1px：名字那行字上方的行内空白比子目录那行字
 * 下方的多，不上移的话看起来底部留白偏少。
 */
export function RunnableName({
  name,
  dir,
  stacked = false,
  title,
  className
}: {
  name: string
  /** 清单所在的子目录；项目根（及命令型配置）为空串，不显示 */
  dir: string
  /** 分两行：子目录放到名字下面 */
  stacked?: boolean
  /** 悬停说明（外层没有自己的说明时给，如左树的配置行：子目录被截断时靠它看全） */
  title?: string
  className?: string
}): React.JSX.Element {
  const twoLines = stacked && dir !== ''
  return (
    <span
      title={title}
      className={cn(
        'flex min-w-0',
        stacked ? 'flex-col gap-0.5' : 'items-baseline gap-1.5',
        twoLines && 'pb-0.5',
        className
      )}
    >
      <span className={cn('min-w-0 truncate', twoLines && 'leading-5')}>{name}</span>
      {dir !== '' && (
        <span
          className={cn(
            'min-w-0 truncate text-[11px] text-muted-foreground',
            stacked ? 'leading-[14px]' : 'shrink-[9999]'
          )}
        >
          {dir}
        </span>
      )}
    </span>
  )
}
