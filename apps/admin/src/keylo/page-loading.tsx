import { cn } from '@/lib/utils'
import { m } from '@/paraglide/messages.js'
import { LoaderCircle } from 'lucide-react'

/** 在页面可用内容区显示加载状态。父容器使用纵向弹性布局。 */
export function PageLoading({ compact = false }: { compact?: boolean }) {
  return (
    <div
      role="status"
      data-slot="page-loading"
      className={cn(
        'text-muted-foreground grid flex-1 content-center justify-items-center gap-2 p-6 text-center text-sm',
        compact ? 'min-h-24' : 'min-h-48',
      )}
    >
      <span aria-hidden="true" className="grid size-5 place-items-center">
        <LoaderCircle className="text-primary size-5 motion-safe:animate-spin" />
      </span>
      <span>{m.keylo_loading()}</span>
    </div>
  )
}
