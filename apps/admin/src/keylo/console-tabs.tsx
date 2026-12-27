import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { m } from '@/paraglide/messages.js'
import { Bell, LayoutDashboard, Megaphone, Pin, RefreshCw, UserRound, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

import { resourcesEnabled } from './business-access'
import { consoleRoutes, getConsoleAccess, isConsolePath } from './console-routes'
import { ErrorNotice, useFeedback } from './feedback'
import { navigate, PageLink } from './navigation'
import { refreshSession } from './session-actions'
import { keyloQueries, useKeylo } from './store'

export function consolePageTitle(path: string) {
  if (isConsolePath(path)) {
    return consoleRoutes[path].title()
  }
  if (path === '/setup/account') {
    return m.keylo_account()
  }
  if (path === '/inbox') {
    return m.keylo_inbox_title()
  }
  return path === '/announcements' ? m.keylo_published_page() : m.keylo_admin()
}

function pageIcon(path: string) {
  if (isConsolePath(path)) {
    return consoleRoutes[path].icon
  }
  if (path === '/setup/account') {
    return UserRound
  }
  if (path === '/inbox') {
    return Bell
  }
  return path === '/announcements' ? Megaphone : LayoutDashboard
}

function useCanOpenPage() {
  const { bootstrap, session, transitioning, logoutUncertain, organizationUncertain, deniedPaths } =
    useKeylo()
  return (path: string) => {
    if (transitioning || logoutUncertain || organizationUncertain || deniedPaths.includes(path)) {
      return false
    }
    if (path === '/setup/admin' || path === '/setup/account') {
      return Boolean(session)
    }
    if (path === '/announcements' || path === '/inbox') {
      return resourcesEnabled(bootstrap)
    }
    return isConsolePath(path) && getConsoleAccess(bootstrap, session, path) === 'allowed'
  }
}

/** 页签仅在当前会话内保存路径。会话范围或权限变化时清空旧页签。 */
export function ConsoleTabs({ current }: { current: string }) {
  const { scopeVersion } = useKeylo()
  return <PageTabs key={scopeVersion} current={current} />
}

function PageTabs({ current }: { current: string }) {
  const canOpen = useCanOpenPage()
  const feedback = useFeedback()
  const [visited, setVisited] = useState<string[]>(['/setup/admin'])
  const activeTab = useRef<HTMLLIElement>(null)
  const allowed = visited.filter(canOpen)
  const currentAllowed = canOpen(current)
  const pages = currentAllowed && !allowed.includes(current) ? [...allowed, current] : allowed

  useEffect(() => {
    if (currentAllowed) {
      setVisited((previous) => (previous.includes(current) ? previous : [...previous, current]))
    }
    // 路由和会话范围变化时记录当前页。范围变化会重新挂载组件。
  }, [current, currentAllowed])
  useEffect(() => {
    activeTab.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [current])

  function close(path: string) {
    const remaining = pages.filter((page) => page !== path)
    setVisited(remaining)
    if (current === path) {
      navigate(remaining.at(-1) ?? '/setup/admin')
    }
  }

  if (!pages.length) {
    return null
  }
  return (
    <div className="border-border border-b px-2 sm:px-4">
      <nav aria-label={m.keylo_open_pages()} className="flex min-h-10 items-center gap-2">
        <ul className="flex min-w-0 flex-1 [scrollbar-width:none] items-end gap-1 overflow-x-auto pt-1.5">
          {pages.map((path) => {
            const Icon = pageIcon(path)
            return (
              <li
                key={path}
                ref={current === path ? activeTab : undefined}
                className={cn(
                  'text-muted-foreground flex h-8 shrink-0 items-center rounded-t-lg border border-transparent',
                  current === path &&
                    'border-border bg-background text-foreground -mb-px border-b-background',
                )}
              >
                <PageLink
                  href={path}
                  aria-label={m.keylo_switch_page({ title: consolePageTitle(path) })}
                  aria-current={current === path ? 'page' : undefined}
                  className="hover:text-foreground focus-visible:ring-ring flex items-center gap-1.5 rounded-md px-2.5 py-1 text-sm focus-visible:ring-2 focus-visible:outline-none"
                >
                  <Icon aria-hidden="true" className="size-3.5 shrink-0" />
                  {consolePageTitle(path)}
                </PageLink>
                {path === '/setup/admin' ? (
                  <Pin aria-hidden="true" className="text-muted-foreground me-2 size-3" />
                ) : (
                  <button
                    type="button"
                    aria-label={m.keylo_close_page({ title: consolePageTitle(path) })}
                    className="hover:bg-accent focus-visible:ring-ring me-1 rounded p-1 focus-visible:ring-2 focus-visible:outline-none"
                    onClick={() => close(path)}
                  >
                    <X aria-hidden="true" className="size-3.5" />
                  </button>
                )}
              </li>
            )
          })}
        </ul>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className="shrink-0"
          aria-label={m.keylo_refresh_page()}
          title={m.keylo_refresh_page()}
          disabled={feedback.busy || Boolean(feedback.seconds)}
          onClick={() =>
            void feedback.run(async () => {
              await refreshSession(true)
              await keyloQueries.invalidateQueries({ queryKey: ['keylo'] })
            })
          }
        >
          <RefreshCw aria-hidden="true" />
        </Button>
      </nav>
      {Boolean(feedback.error) && <ErrorNotice error={feedback.error} seconds={feedback.seconds} />}
    </div>
  )
}
