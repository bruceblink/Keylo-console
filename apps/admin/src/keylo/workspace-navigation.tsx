import { cn } from '@/lib/utils'
import { m } from '@/paraglide/messages.js'

import {
  accessibleWorkspacePaths,
  workspaceForPath,
  workspaceLinkLabel,
  workspacePageTitle,
} from './console-workspaces'
import { PageLink } from './navigation'
import { useKeylo } from './store'

/** 工作区子页使用真实链接。权限变化后仅保留仍可访问的页面。 */
export function WorkspaceNavigation({ current }: { current: string }) {
  const { bootstrap, session, deniedPaths, transitioning, logoutUncertain, organizationUncertain } =
    useKeylo()
  const workspace = workspaceForPath(current)
  if (!workspace || transitioning || logoutUncertain || organizationUncertain) {
    return null
  }
  const paths = accessibleWorkspacePaths(workspace, bootstrap, session, deniedPaths)
  if (!paths.length || (paths.length === 1 && !('scoped' in workspace))) {
    return null
  }
  return (
    <nav
      aria-label={m.keylo_navigation_subpages()}
      className="border-border flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1 border-b"
    >
      {paths.map((path) => (
        <PageLink
          key={path}
          href={path}
          aria-label={workspacePageTitle(path)}
          aria-current={path === current ? 'page' : undefined}
          className={cn(
            'text-muted-foreground hover:text-foreground focus-visible:ring-ring min-h-9 border-b-2 border-transparent px-0.5 py-1.5 text-sm font-medium focus-visible:ring-2 focus-visible:outline-none',
            path === current && 'border-keylo-navigation-accent text-foreground',
          )}
        >
          {workspaceLinkLabel(path)}
        </PageLink>
      ))}
    </nav>
  )
}
