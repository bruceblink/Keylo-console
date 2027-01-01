import { TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { cn } from '@/lib/utils'
import { m } from '@/paraglide/messages.js'
import { ChevronLeft, ChevronRight, Inbox } from 'lucide-react'
import { useEffect, useId, useRef, useState, type ComponentProps, type ReactNode } from 'react'

/** 管理列表共用卡片。工具栏、表格和分页在同一边框内。 */
export function ListPanel({ children, fill = false }: { children: ReactNode; fill?: boolean }) {
  return (
    <section
      className={cn(
        'bg-card text-card-foreground @container/list-panel border-border min-w-0 overflow-hidden rounded-xl border',
        fill && 'flex flex-1 flex-col',
      )}
    >
      {children}
    </section>
  )
}

export function ListPanelToolbar({ children }: { children: ReactNode }) {
  return (
    <div className="border-border flex min-w-0 flex-wrap items-center gap-3 border-b px-4 py-4 sm:px-5">
      {children}
    </div>
  )
}

/** 筛选控件换行排列；操作区可独立对齐到末端。 */
export function ListFilterBar({ children, actions }: { children: ReactNode; actions?: ReactNode }) {
  return (
    <div className="border-border flex min-w-0 flex-wrap items-end gap-3 border-b px-4 py-3 sm:px-5">
      <div className="flex min-w-0 grow basis-full flex-wrap items-end gap-2 @min-[44rem]/list-panel:basis-0 [&>input[type=search]]:basis-full @min-[44rem]/list-panel:[&>input[type=search]]:basis-48">
        {children}
      </div>
      {actions && <div className="flex max-w-full flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}

/** 筛选下拉框与搜索框保持相同高度，并保留键盘焦点。 */
export function ListFilterSelect({ className, ...props }: ComponentProps<'select'>) {
  return (
    <select
      className={cn(
        'border-input bg-background text-foreground focus-visible:ring-ring h-9 min-w-0 rounded-md border px-3 text-sm outline-none focus-visible:ring-2 pointer-coarse:h-11',
        className,
      )}
      {...props}
    />
  )
}

export function ListPanelFooter({ children }: { children: ReactNode }) {
  return (
    <div className="border-border bg-muted/20 mt-auto border-t px-4 py-2.5 sm:px-5">{children}</div>
  )
}

/** 空结果在可用列表区域居中，并保留文字说明。 */
export function ListEmptyState({
  icon = <Inbox />,
  children,
  description,
  action,
}: {
  icon?: ReactNode
  children?: ReactNode
  description?: ReactNode
  action?: ReactNode
}) {
  return (
    <div className="flex min-h-48 flex-1 flex-col items-center justify-center gap-3 px-4 py-8 text-center">
      <span
        aria-hidden="true"
        className="bg-muted/60 text-muted-foreground grid size-11 place-items-center rounded-xl border [&_svg]:size-5"
      >
        {icon}
      </span>
      <div className="grid max-w-sm gap-1">
        <p className="text-foreground text-sm font-medium">{children ?? m.list_empty_title()}</p>
        {description && <p className="text-muted-foreground text-sm">{description}</p>}
      </div>
      {action && <div className="mt-1">{action}</div>}
    </div>
  )
}

/** 表格本身可横向滚动，键盘用户可以聚焦滚动区域。 */
export function ListTable({ label, children }: { label: string; children: ReactNode }) {
  const container = useRef<HTMLDivElement>(null)
  const hintId = useId()
  const [scroll, setScroll] = useState({
    overflow: false,
    left: false,
    right: false,
    pinActions: false,
  })
  useEffect(() => {
    const element = container.current
    if (!element) {
      return
    }
    function update() {
      if (!element) {
        return
      }
      const max = element.scrollWidth - element.clientWidth
      const position = Math.abs(element.scrollLeft)
      const action = element.querySelector<HTMLElement>('thead th:last-child[data-list-action]')
      // 操作列过宽时不固定，避免遮住可读数据。
      const next = {
        overflow: max > 1,
        left: position > 1,
        right: max - position > 1,
        pinActions: max > 1 && Boolean(action && action.offsetWidth <= element.clientWidth * 0.45),
      }
      setScroll((previous) =>
        previous.overflow === next.overflow &&
        previous.left === next.left &&
        previous.right === next.right &&
        previous.pinActions === next.pinActions
          ? previous
          : next,
      )
    }
    // 容器或表格宽度变化时重新检查；滚动事件只更新方向提示。
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(update)
    observer?.observe(element)
    if (element.firstElementChild) {
      observer?.observe(element.firstElementChild)
    }
    element.addEventListener('scroll', update, { passive: true })
    window.addEventListener('resize', update)
    update()
    return () => {
      observer?.disconnect()
      element.removeEventListener('scroll', update)
      window.removeEventListener('resize', update)
    }
  }, [])
  return (
    <div className="min-w-0">
      <div
        ref={container}
        role="region"
        aria-label={label}
        tabIndex={0}
        aria-describedby={scroll.overflow ? hintId : undefined}
        data-pin-actions={scroll.pinActions ? '' : undefined}
        className="group/list-scroll focus-visible:ring-ring min-w-0 overflow-x-auto focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset"
      >
        <table className="text-foreground w-full text-left text-sm">{children}</table>
      </div>
      {scroll.overflow && (
        <p
          id={hintId}
          className="border-border text-muted-foreground flex items-center justify-end gap-1 border-t px-4 py-1.5 text-xs sm:px-5"
        >
          {scroll.left && <ChevronLeft aria-hidden="true" className="size-3.5" />}
          <span>{m.list_scroll_hint()}</span>
          {scroll.right && <ChevronRight aria-hidden="true" className="size-3.5" />}
        </p>
      )}
    </div>
  )
}

type ListColumnProps<T extends React.ElementType> = ComponentProps<T> & {
  readonly isAction?: boolean
}

export function ListHead({
  className,
  isAction = false,
  ...props
}: ListColumnProps<typeof TableHead>) {
  return (
    <TableHead
      className={cn(
        'border-border bg-muted/50 text-muted-foreground static h-11 px-4 text-sm font-medium backdrop-blur-none [&:not(:first-child)]:border-s @max-sm/list-panel:h-10 @max-sm/list-panel:px-2.5',
        isAction &&
          'w-px @max-md/list-panel:group-data-[pin-actions]/list-scroll:last:sticky @max-md/list-panel:group-data-[pin-actions]/list-scroll:last:end-0 @max-md/list-panel:group-data-[pin-actions]/list-scroll:last:z-20',
        className,
      )}
      data-list-action={isAction ? '' : undefined}
      {...props}
    />
  )
}

export function ListCell({
  className,
  isAction = false,
  ...props
}: ListColumnProps<typeof TableCell>) {
  return (
    <TableCell
      className={cn(
        'border-border h-[52px] px-4 py-2 [&:not(:first-child)]:border-s @max-sm/list-panel:h-11 @max-sm/list-panel:px-2.5',
        isAction && 'text-center whitespace-normal',
        isAction &&
          '@max-md/list-panel:group-data-[pin-actions]/list-scroll:last:sticky @max-md/list-panel:group-data-[pin-actions]/list-scroll:last:end-0 @max-md/list-panel:group-data-[pin-actions]/list-scroll:last:z-10 @max-md/list-panel:group-data-[pin-actions]/list-scroll:last:bg-card @max-md/list-panel:group-data-[pin-actions]/list-scroll:last:group-hover/list-row:bg-muted',
        className,
      )}
      data-list-action={isAction ? '' : undefined}
      {...props}
    />
  )
}

/** 末列为操作时保持可见，并让固定单元格与行悬停状态一致。 */
export function ListRow({ className, ...props }: ComponentProps<typeof TableRow>) {
  return <TableRow className={cn('group/list-row hover:bg-muted/65', className)} {...props} />
}

export function ListStatus({
  children,
  tone = 'neutral',
}: {
  children: ReactNode
  tone?: 'success' | 'warning' | 'destructive' | 'neutral'
}) {
  const colors = {
    success: 'border-success/25 bg-success/10 text-success',
    warning: 'border-warning/25 bg-warning/10 text-warning',
    destructive: 'border-destructive/25 bg-destructive/10 text-destructive',
    neutral: 'border-border bg-muted/50 text-muted-foreground',
  }
  return (
    <span
      className={cn(
        'inline-flex w-max max-w-56 items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium',
        colors[tone],
      )}
    >
      <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-current" />
      <span className="min-w-0 wrap-anywhere whitespace-normal">{children}</span>
    </span>
  )
}

export { TableBody as ListBody, TableHeader as ListHeader }
