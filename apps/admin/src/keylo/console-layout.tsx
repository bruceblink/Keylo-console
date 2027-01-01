import { Logo } from '@/assets/logo'
import { LocaleSwitch } from '@/components/locale-switch'
import { SkipToMain } from '@/components/skip-to-main'
import { ThemeSwitch } from '@/components/theme-switch'
import { Button } from '@/components/ui/button'
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarRail,
  useSidebar,
} from '@/components/ui/sidebar'
import { TooltipProvider } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'
import { m } from '@/paraglide/messages.js'
import {
  ChevronDown,
  ChevronRight,
  LayoutDashboard,
  PanelLeft,
  UserRound,
  X,
  type LucideIcon,
} from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'

import { consoleRoutes, getConsoleAccess, isConsolePath, type ConsoleGroup } from './console-routes'
import { consolePageTitle, ConsoleTabs } from './console-tabs'
import {
  accessibleWorkspacePaths,
  navigationWorkspaces,
  workspaceForPath,
} from './console-workspaces'
import { PageLink, useLocation } from './navigation'
import { ConsoleSourceFooter } from './source-links'
import { useKeylo } from './store'
import { WorkspaceNavigation } from './workspace-navigation'

const groups = [
  { id: 'organization', title: m.keylo_nav_organization },
  { id: 'system', title: m.nav_group_system },
  { id: 'security', title: m.nav_group_security },
  { id: 'platform', title: m.keylo_nav_platform },
] as const satisfies readonly { id: ConsoleGroup; title: () => string }[]

function NavigationLink({
  path,
  current,
  icon: Icon,
  label,
}: {
  path: string
  current: string
  icon: LucideIcon
  label: string
}) {
  const { setOpenMobile, isMobile, state } = useSidebar()
  const iconOnly = !isMobile && state === 'collapsed'
  const active = current === path
  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        isActive={active}
        tooltip={label}
        className={cn(
          'data-active:border-keylo-navigation-accent/25 data-active:bg-keylo-navigation-selected data-active:text-keylo-navigation-accent data-active:[&>svg:first-child]:text-keylo-navigation-accent data-active:hover:bg-keylo-navigation-selected data-active:hover:text-keylo-navigation-accent border border-transparent md:h-8',
          iconOnly && 'justify-center gap-0 px-0',
        )}
        render={
          <PageLink
            href={path}
            aria-current={active ? 'page' : undefined}
            aria-label={label}
            onClick={() => setOpenMobile(false)}
          />
        }
      >
        <Icon aria-hidden="true" />
        <span className={cn('min-w-0 text-wrap', iconOnly && 'sr-only')}>{label}</span>
      </SidebarMenuButton>
    </SidebarMenuItem>
  )
}

function NavigationGroup({
  id,
  title,
  children,
}: {
  id: string
  title: string
  children: ReactNode
}) {
  const [expanded, setExpanded] = useState(true)
  const { isMobile, state } = useSidebar()
  const iconOnly = !isMobile && state === 'collapsed'
  const visible = iconOnly || expanded
  return (
    <SidebarGroup className="py-0.5">
      {!iconOnly && (
        <button
          type="button"
          aria-label={m.nav_group_toggle_named({ title })}
          aria-expanded={expanded}
          aria-controls={`keylo-nav-${id}`}
          className="text-sidebar-foreground/70 hover:text-sidebar-foreground focus-visible:ring-sidebar-ring flex min-h-7 items-center justify-between gap-2 rounded-md px-2.5 text-start text-xs font-medium focus-visible:ring-2"
          onClick={() => setExpanded((value) => !value)}
        >
          <span className="min-w-0 wrap-anywhere">{title}</span>
          <ChevronDown
            aria-hidden="true"
            className={cn('size-3.5 shrink-0', !expanded && '-rotate-90 rtl:rotate-90')}
          />
        </button>
      )}
      <SidebarMenu
        id={`keylo-nav-${id}`}
        hidden={!visible}
        className={cn(!iconOnly && 'border-sidebar-border/70 border-s ps-3', !visible && 'hidden')}
      >
        {children}
      </SidebarMenu>
    </SidebarGroup>
  )
}

function NavigationAccount({
  name,
  organization,
  active,
  iconOnly,
  closeNavigation,
}: {
  name: string
  organization: string
  active: boolean
  iconOnly: boolean
  closeNavigation: () => void
}) {
  return (
    <SidebarFooter
      className={cn('border-sidebar-border shrink-0 border-t', iconOnly ? 'p-1' : 'p-2')}
    >
      <PageLink
        href="/setup/account"
        aria-label={m.keylo_account()}
        aria-description={[name, organization].filter(Boolean).join(' · ')}
        aria-current={active ? 'page' : undefined}
        title={[name, organization].filter(Boolean).join(' · ')}
        onClick={closeNavigation}
        className={cn(
          'hover:bg-sidebar-accent focus-visible:ring-sidebar-ring flex min-w-0 items-center gap-2.5 rounded-lg border border-transparent p-2 focus-visible:ring-2 focus-visible:outline-none',
          iconOnly && 'justify-center gap-0 p-0.5',
          active &&
            'bg-keylo-navigation-selected border-keylo-navigation-accent/25 text-keylo-navigation-accent',
        )}
      >
        <span
          className={cn(
            'bg-sidebar-primary/10 text-sidebar-primary flex shrink-0 items-center justify-center rounded-lg',
            iconOnly ? 'size-8' : 'size-9',
          )}
        >
          <UserRound aria-hidden="true" className="size-5" />
        </span>
        {!iconOnly && (
          <span className="grid min-w-0 flex-1 leading-tight">
            <span className="truncate text-sm font-medium">{name}</span>
            {organization && (
              <span className="text-muted-foreground truncate text-xs" title={organization}>
                {organization}
              </span>
            )}
          </span>
        )}
      </PageLink>
    </SidebarFooter>
  )
}

function NavigationEntries({ current }: { current: string }) {
  const { bootstrap, session, transitioning, logoutUncertain, organizationUncertain, deniedPaths } =
    useKeylo()
  const safe = !transitioning && !logoutUncertain && !organizationUncertain
  function renderEntries(section: ConsoleGroup | 'workspace') {
    if (!safe) {
      return null
    }
    return navigationWorkspaces(section).map((entry) => {
      const workspace = workspaceForPath(entry.paths[0])
      const paths = workspace
        ? accessibleWorkspacePaths(workspace, bootstrap, session, deniedPaths)
        : entry.paths.filter(
            (path) =>
              !deniedPaths.includes(path) &&
              isConsolePath(path) &&
              getConsoleAccess(bootstrap, session, path) === 'allowed',
          )
      if (!paths.length) {
        return null
      }
      const path = paths.find((item) => item === current) ?? paths[0]
      return (
        <NavigationLink
          key={entry.paths[0]}
          path={path}
          current={current}
          icon={entry.icon}
          label={entry.title()}
        />
      )
    })
  }

  return (
    <SidebarContent className="group-data-[collapsible=icon]:overflow-y-auto">
      <NavigationGroup id="workspace" title={m.keylo_nav_workspace()}>
        <NavigationLink
          path="/dashboard"
          current={current}
          icon={LayoutDashboard}
          label={m.keylo_admin()}
        />
        {renderEntries('workspace')}
      </NavigationGroup>
      {groups.map(({ id, title }) => {
        const entries = renderEntries(id)
        if (!entries?.some(Boolean)) {
          return null
        }
        return (
          <NavigationGroup key={id} id={id} title={title()}>
            {entries}
          </NavigationGroup>
        )
      })}
    </SidebarContent>
  )
}

function NavigationIdentity({ current }: { current: string }) {
  const { session, transitioning, logoutUncertain, organizationUncertain } = useKeylo()
  const { isMobile, state, setOpenMobile } = useSidebar()
  const iconOnly = !isMobile && state === 'collapsed'
  const safe = !transitioning && !logoutUncertain && !organizationUncertain
  if (!session) {
    return null
  }
  return (
    <NavigationAccount
      name={
        safe
          ? (session.user.display_name ?? session.user.name)
          : transitioning
            ? m.keylo_session_transition()
            : m.keylo_session_unknown()
      }
      organization={
        safe
          ? (session.organizations.find((org) => org.id === session.active_organization_id)?.name ??
            m.keylo_choose_org())
          : ''
      }
      active={current === '/setup/account'}
      iconOnly={iconOnly}
      closeNavigation={() => setOpenMobile(false)}
    />
  )
}

function ConsoleNavigation({ siteName, current }: { siteName: string; current: string }) {
  const { isMobile, state, setOpenMobile } = useSidebar()
  // 浏览器前进、后退和页面链接都会发送 popstate。移动端导航随路由关闭。
  useEffect(() => {
    if (!isMobile) {
      return
    }
    const closeNavigation = () => setOpenMobile(false)
    window.addEventListener('popstate', closeNavigation)
    return () => window.removeEventListener('popstate', closeNavigation)
  }, [isMobile, setOpenMobile])
  const iconOnly = !isMobile && state === 'collapsed'
  return (
    <Sidebar variant="inset" collapsible="icon">
      <SidebarHeader className="border-sidebar-border min-h-16 justify-center border-b px-3">
        <div className="flex min-w-0 items-center gap-2 px-1.5">
          <PageLink
            href="/dashboard"
            aria-label={siteName}
            className="focus-visible:ring-sidebar-ring flex min-w-0 flex-1 items-center gap-3 rounded-lg focus-visible:ring-2 focus-visible:outline-none"
            onClick={() => setOpenMobile(false)}
          >
            <Logo className="size-9 shrink-0" />
            {!iconOnly && (
              <span className="grid min-w-0 leading-tight">
                <span className="truncate text-sm font-semibold tracking-tight" title={siteName}>
                  {siteName}
                </span>
                <span className="text-muted-foreground truncate text-xs">{m.app_tagline()}</span>
              </span>
            )}
          </PageLink>
          {isMobile && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={m.keylo_close_menu()}
              onClick={() => setOpenMobile(false)}
            >
              <X aria-hidden="true" />
            </Button>
          )}
        </div>
      </SidebarHeader>
      <nav
        id="keylo-console-navigation"
        aria-label={m.keylo_navigation()}
        className="flex min-h-0 flex-1 flex-col"
      >
        <NavigationEntries current={current} />
        <NavigationIdentity current={current} />
      </nav>
      <SidebarRail />
    </Sidebar>
  )
}

function HeaderBreadcrumb({ current }: { current: string }) {
  const route = isConsolePath(current) ? consoleRoutes[current] : undefined
  const section = workspaceForPath(current)?.section ?? route?.group
  const group = groups.find(({ id }) => id === section)?.title()
  const title = consolePageTitle(current)
  return (
    <nav aria-label={m.ui_breadcrumb()} className="min-w-0">
      <ol className="text-muted-foreground flex min-w-0 items-center gap-1.5 text-sm">
        <li className="hidden shrink-0 sm:block">{group ?? m.keylo_nav_workspace()}</li>
        <li className="text-foreground flex min-w-0 items-center gap-1.5 font-medium">
          <ChevronRight
            aria-hidden="true"
            className="text-muted-foreground hidden size-3.5 shrink-0 sm:block rtl:rotate-180"
          />
          <span aria-current="page" className="min-w-0 truncate" title={title}>
            {title}
          </span>
        </li>
      </ol>
    </nav>
  )
}

function ConsoleHeader({ current }: { current: string }) {
  const { isMobile, openMobile, open, toggleSidebar } = useSidebar()
  const expanded = isMobile ? openMobile : open
  return (
    <header className="border-header-border bg-header text-header-foreground sticky top-0 z-30 flex min-h-16 items-center justify-between gap-2 border-b px-3 py-1.5 sm:px-4">
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="icon-sm"
          className="shrink-0"
          aria-label={expanded ? m.keylo_close_menu() : m.keylo_menu()}
          aria-expanded={expanded}
          aria-controls="keylo-console-navigation"
          onClick={toggleSidebar}
        >
          <PanelLeft aria-hidden="true" />
        </Button>
        <HeaderBreadcrumb current={current} />
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        <div className="flex items-center gap-0.5 [&_button]:size-8">
          <ThemeSwitch />
          <LocaleSwitch />
        </div>
      </div>
    </header>
  )
}

export function ConsoleLayout({ children }: { children: ReactNode }) {
  const { bootstrap, logoutUncertain, organizationUncertain } = useKeylo()
  const current = useLocation().split('?')[0]
  const siteName =
    !bootstrap || bootstrap.site_name === 'Keylo' ? 'Keylo Console' : bootstrap.site_name
  return (
    <TooltipProvider>
      <SidebarProvider className="bg-sidebar text-foreground">
        <SkipToMain />
        <ConsoleNavigation siteName={siteName} current={current} />
        <div className="bg-background @container/content flex min-w-0 flex-1 flex-col md:m-2 md:ms-0 md:overflow-clip md:rounded-xl md:border md:shadow-sm">
          <ConsoleHeader current={current} />
          <ConsoleTabs current={current} />
          <main
            id="content"
            tabIndex={-1}
            className="flex min-w-0 flex-1 flex-col p-3 outline-none sm:p-4"
          >
            <div className="flex w-full min-w-0 flex-1 flex-col gap-4">
              {(logoutUncertain || organizationUncertain) && (
                <p role="status" className="border-border bg-muted rounded-lg border p-3 text-sm">
                  {logoutUncertain ? m.keylo_logout_unknown() : m.keylo_session_unknown()}
                </p>
              )}
              <WorkspaceNavigation current={current} />
              {children}
            </div>
          </main>
          <ConsoleSourceFooter />
        </div>
      </SidebarProvider>
    </TooltipProvider>
  )
}
