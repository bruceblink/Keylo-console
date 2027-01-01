import './organization-directory-table.css'

import { Button } from '@/components/ui/button'
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { cn } from '@/lib/utils'
import { m } from '@/paraglide/messages.js'
import { ChevronLeft, ChevronRight, Inbox, Search, X } from 'lucide-react'
import { useEffect, useId, useRef, useState, type ComponentProps, type ReactNode } from 'react'

/** 管理列表共用卡片。工具栏、表格和分页在同一边框内。 */
export function ListPanel({
  children,
  header,
  fill = false,
  inset = false,
}: {
  children: ReactNode
  header?: ReactNode
  fill?: boolean
  inset?: boolean
}) {
  const panelClass = cn(
    'bg-card text-card-foreground @container/list-panel border-border min-w-0 overflow-hidden rounded-xl border',
    fill && 'flex flex-1 flex-col',
    (header || inset) && 'mx-[var(--content-indent)]',
  )
  if (header) {
    return (
      <section
        data-slot="list-page"
        className={cn('@container/list-panel flex min-w-0 flex-col gap-4', fill && 'flex-1')}
      >
        {header}
        <div data-slot="list-panel" className={panelClass}>
          {children}
        </div>
      </section>
    )
  }
  return (
    <section data-slot="list-panel" className={panelClass}>
      {children}
    </section>
  )
}

export function ListPanelToolbar({ children }: { children: ReactNode }) {
  return (
    <div data-slot="list-panel-toolbar" className="flex min-w-0 flex-wrap items-center gap-3">
      {children}
    </div>
  )
}

/** 筛选控件换行排列；操作区可独立对齐到末端。 */
export function ListFilterBar({
  children,
  actions,
  search,
  wideActions = false,
}: {
  children: ReactNode
  actions?: ReactNode
  search?: ReactNode
  wideActions?: boolean
}) {
  if (search) {
    return (
      <div className="border-border flex min-w-0 flex-wrap items-end gap-2 border-b px-4 py-3 sm:px-5">
        {search}
        <div className="flex min-w-0 flex-1 flex-wrap items-end gap-2 empty:hidden @max-[36rem]/list-panel:basis-full">
          {children}
        </div>
      </div>
    )
  }
  return (
    <div className="border-border flex min-w-0 flex-wrap items-end gap-3 border-b px-4 py-3 sm:px-5 @max-[36rem]/list-panel:grid @max-[36rem]/list-panel:grid-cols-[minmax(0,1fr)_auto]">
      <div className="flex min-w-0 grow basis-full flex-wrap items-end gap-2 @max-[36rem]/list-panel:contents @min-[44rem]/list-panel:basis-0 [&>input[type=search]]:basis-full @max-[36rem]/list-panel:[&>input[type=search]]:col-span-2 @min-[44rem]/list-panel:[&>input[type=search]]:basis-48 @max-[36rem]/list-panel:[&>select]:w-full">
        {children}
      </div>
      {actions && (
        <div
          className={cn(
            'flex max-w-full flex-wrap items-center gap-2',
            wideActions
              ? '@max-[36rem]/list-panel:col-span-2 @max-[36rem]/list-panel:justify-center'
              : '@max-[36rem]/list-panel:col-start-2',
          )}
        >
          {actions}
        </div>
      )}
    </div>
  )
}

/** 搜索框与提交、清除按钮保持同排。附加筛选可在窄容器内另起一行。 */
export function ListFilterSearch({
  children,
  empty,
  onClear,
  clearLabel,
  clearDisabled = false,
}: {
  children: ReactNode
  empty: boolean
  onClear: () => void
  clearLabel: string
  clearDisabled?: boolean
}) {
  return (
    <div className="@container/search-controls flex min-w-0 flex-1 items-center gap-1.5 @max-[36rem]/list-panel:basis-full @min-[36rem]/list-panel:max-w-lg">
      <div className="group/search-field @max-[17rem]/search-controls:[&>input]:focus:placeholder:text-muted-foreground relative min-w-0 flex-1 [&>input]:h-11 [&>input]:w-full [&>input]:px-2 [&>input]:text-sm @max-[17rem]/search-controls:[&>input]:ps-8 @max-[17rem]/search-controls:[&>input]:placeholder:text-transparent @max-[17rem]/search-controls:[&>input]:focus:ps-2 @min-[36rem]/list-panel:[&>input]:h-9 @min-[36rem]/list-panel:pointer-coarse:[&>input]:h-11">
        {children}
        {empty && (
          <span
            aria-hidden="true"
            className="text-muted-foreground pointer-events-none absolute inset-y-0 start-2 hidden items-center group-focus-within/search-field:hidden @max-[17rem]/search-controls:flex"
          >
            <Search className="size-4" />
          </span>
        )}
      </div>
      <Button
        type="submit"
        className="h-11 shrink-0 px-2.5 @min-[36rem]/list-panel:h-9 @min-[36rem]/list-panel:pointer-coarse:h-11"
      >
        {m.keylo_applications_query()}
      </Button>
      <Button
        type="button"
        variant="ghost"
        className="size-11 shrink-0 p-0 @min-[36rem]/list-panel:h-9 @min-[36rem]/list-panel:w-auto @min-[36rem]/list-panel:px-3 @min-[36rem]/list-panel:pointer-coarse:h-11 @min-[36rem]/list-panel:pointer-coarse:min-w-11"
        aria-label={clearLabel}
        title={clearLabel}
        disabled={clearDisabled}
        onClick={onClear}
      >
        <X aria-hidden="true" className="@min-[36rem]/list-panel:hidden" />
        <span className="hidden @min-[36rem]/list-panel:inline">{clearLabel}</span>
      </Button>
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
export function ListTable({
  label,
  children,
  compact,
}: {
  label: string
  children: ReactNode
  compact?: 'accounts'
}) {
  const container = useRef<HTMLDivElement>(null)
  const hintId = useId()
  const [scroll, setScroll] = useState({
    overflow: false,
    left: false,
    right: false,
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
      const next = {
        overflow: max > 1,
        left: position > 1,
        right: max - position > 1,
      }
      setScroll((previous) =>
        previous.overflow === next.overflow &&
        previous.left === next.left &&
        previous.right === next.right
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
        data-compact-table={compact}
        className="group/list-scroll focus-visible:ring-ring relative min-w-0 overflow-x-auto focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset"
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
        isAction && 'w-px',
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
  children,
  ...props
}: ListColumnProps<typeof TableCell>) {
  return (
    <TableCell
      className={cn(
        'border-border h-[52px] px-4 py-2 [&:not(:first-child)]:border-s @max-sm/list-panel:h-11 @max-sm/list-panel:px-2.5',
        isAction && 'text-center whitespace-normal',
        className,
      )}
      data-list-action={isAction ? '' : undefined}
      {...props}
    >
      {children}
    </TableCell>
  )
}

/** 表格行保留统一的悬停状态。 */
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
      data-slot="list-status"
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
