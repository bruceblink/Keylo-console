import { TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { cn } from '@/lib/utils'
import type { ComponentProps, ReactNode } from 'react'

/** 管理列表共用卡片。工具栏、表格和分页在同一边框内。 */
export function ListPanel({ children, fill = false }: { children: ReactNode; fill?: boolean }) {
  return (
    <section
      className={cn(
        'bg-card text-card-foreground @container/list-panel border-border min-w-0 overflow-hidden rounded-xl border shadow-xs',
        fill && 'flex flex-1 flex-col',
      )}
    >
      {children}
    </section>
  )
}

export function ListPanelToolbar({ children }: { children: ReactNode }) {
  return (
    <div className="border-border flex flex-wrap items-center gap-2 border-b px-4 py-4 sm:px-5">
      {children}
    </div>
  )
}

export function ListPanelFooter({ children }: { children: ReactNode }) {
  return (
    <div className="border-border bg-muted/20 mt-auto border-t px-4 py-2.5 sm:px-5">{children}</div>
  )
}

/** 空结果在可用列表区域居中，并保留文字说明。 */
export function ListEmptyState({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <div className="flex min-h-48 flex-1 flex-col items-center justify-center gap-3 px-4 py-8 text-center">
      <span
        aria-hidden="true"
        className="bg-muted text-muted-foreground grid size-10 place-items-center rounded-xl border [&_svg]:size-5"
      >
        {icon}
      </span>
      <p className="text-muted-foreground text-sm">{children}</p>
    </div>
  )
}

/** 表格本身可横向滚动，键盘用户可以聚焦滚动区域。 */
export function ListTable({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div
      role="region"
      aria-label={label}
      tabIndex={0}
      className="focus-visible:ring-ring min-w-0 overflow-x-auto focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset"
    >
      <table className="text-foreground w-full text-left text-sm">{children}</table>
    </div>
  )
}

export function ListHead({ className, ...props }: ComponentProps<typeof TableHead>) {
  return (
    <TableHead
      className={cn(
        'border-border bg-muted/50 text-muted-foreground static h-11 min-w-20 px-4 text-sm font-medium backdrop-blur-none [&:not(:first-child)]:border-s @max-sm/list-panel:h-10 @max-sm/list-panel:px-2.5',
        className,
      )}
      {...props}
    />
  )
}

export function ListCell({ className, ...props }: ComponentProps<typeof TableCell>) {
  return (
    <TableCell
      className={cn(
        'border-border h-[52px] min-w-20 px-4 py-2 [&:not(:first-child)]:border-s @max-sm/list-panel:h-11 @max-sm/list-panel:px-2.5',
        className,
      )}
      {...props}
    />
  )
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
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium',
        colors[tone],
      )}
    >
      <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-current" />
      {children}
    </span>
  )
}

export { TableBody as ListBody, TableHeader as ListHeader, TableRow as ListRow }
