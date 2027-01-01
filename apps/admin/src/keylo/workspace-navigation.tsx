import { cn } from '@/lib/utils'
import { m } from '@/paraglide/messages.js'
import { useEffect, useRef } from 'react'

import {
  accessibleWorkspacePaths,
  workspaceForPath,
  workspaceLinkLabel,
  workspacePageTitle,
} from './console-workspaces'
import { PageLink } from './navigation'
import { useKeylo } from './store'
import { observeNavigationItem, revealNavigationItem } from './workspace-navigation-scroll'

/** 工作区子页使用真实链接。权限变化后仅保留仍可访问的页面。 */
export function WorkspaceNavigation({ current }: { current: string }) {
  const { bootstrap, session, deniedPaths, transitioning, logoutUncertain, organizationUncertain } =
    useKeylo()
  const workspace = workspaceForPath(current)
  const navigation = useRef<HTMLElement>(null)
  useEffect(() => {
    const container = navigation.current
    const item = container?.querySelector<HTMLElement>('[aria-current="page"]')
    if (container && item) {
      return observeNavigationItem(container, item)
    }
  }, [
    current,
    workspace,
    bootstrap,
    session,
    deniedPaths,
    transitioning,
    logoutUncertain,
    organizationUncertain,
  ])
  if (!workspace || transitioning || logoutUncertain || organizationUncertain) {
    return null
  }
  const paths = accessibleWorkspacePaths(workspace, bootstrap, session, deniedPaths)
  if (!paths.length || (paths.length === 1 && !('scoped' in workspace))) {
    return null
  }
  return (
    <nav
      ref={navigation}
      aria-label={m.keylo_navigation_subpages()}
      className="border-border flex min-w-0 [scrollbar-width:none] items-center gap-4 overflow-x-auto border-b px-1"
      onFocus={(event) => revealNavigationItem(event.currentTarget, event.target)}
    >
      {paths.map((path) => (
        <PageLink
          key={path}
          href={path}
          aria-label={workspacePageTitle(path)}
          aria-current={path === current ? 'page' : undefined}
          className={cn(
            'text-muted-foreground hover:text-foreground focus-visible:ring-ring flex min-h-10 shrink-0 items-center border-b-2 border-transparent px-0.5 text-sm font-medium whitespace-nowrap focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset',
            path === current && 'border-keylo-navigation-accent text-foreground',
          )}
        >
          {workspaceLinkLabel(path)}
        </PageLink>
      ))}
    </nav>
  )
}
