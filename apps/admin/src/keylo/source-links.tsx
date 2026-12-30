import { cn } from '@/lib/utils'
import { m } from '@/paraglide/messages.js'

import { version } from '../../package.json'

const tag = `v${version}`
const sourceRevision = import.meta.env.VITE_KEYLO_CONSOLE_PREVIEW_SOURCE_SHA || tag
const repository = 'https://github.com/bruceblink/Keylo-console'
const linkClass =
  'hover:text-foreground focus-visible:outline-ring rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2'

/** 链接指向当前构建版本的源码和许可。 */
export function ConsoleSourceLinks({ className }: { className?: string }) {
  return (
    <nav
      aria-label={m.keylo_source_links()}
      className={cn(
        'text-muted-foreground flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs',
        className,
      )}
    >
      <a
        href={`${repository}/tree/${sourceRevision}`}
        target="_blank"
        rel="noreferrer"
        className={linkClass}
      >
        {m.keylo_source_code()} · {tag}
      </a>
      <a
        href={`${repository}/blob/${sourceRevision}/LICENSE`}
        target="_blank"
        rel="noreferrer"
        className={linkClass}
      >
        {m.keylo_source_license()} · AGPL-3.0
      </a>
    </nav>
  )
}
