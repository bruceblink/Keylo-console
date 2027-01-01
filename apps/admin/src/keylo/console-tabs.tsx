import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { m } from '@/paraglide/messages.js'
import { useQuery } from '@tanstack/react-query'
import {
  Bell,
  LayoutDashboard,
  Megaphone,
  Pin,
  PinOff,
  RefreshCw,
  UserRound,
  X,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

import { resourcesEnabled } from './business-access'
import { BusinessWriteNotice, useBusinessWrite } from './business-write'
import { keyloClient } from './client'
import { consoleRoutes, getConsoleAccess, isConsolePath } from './console-routes'
import { workspacePageTitle } from './console-workspaces'
import { ErrorNotice, useFeedback, useRetrySeconds } from './feedback'
import { navigate, PageLink } from './navigation'
import { refreshSession } from './session-actions'
import { keyloQueries, useKeylo } from './store'
import { observeNavigationItem, revealNavigationItem } from './workspace-navigation-scroll'
import {
  homeTab,
  workspaceTabLimit,
  type WorkspaceTabsVersion,
  type WorkspaceTab,
} from './workspace-tabs-contracts'
import {
  closeWorkspaceTab,
  mergeWorkspaceTabs,
  pinWorkspaceTab,
  sameWorkspaceTabs,
  visibleWorkspaceTabs,
  visitWorkspaceTab,
} from './workspace-tabs-state'

export function consolePageTitle(path: string) {
  return workspacePageTitle(path)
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
  return path === '/inbox/announcements' ? Megaphone : LayoutDashboard
}

function useCanOpenPage() {
  const { bootstrap, session, transitioning, logoutUncertain, organizationUncertain, deniedPaths } =
    useKeylo()
  return (path: string) => {
    if (transitioning || logoutUncertain || organizationUncertain || deniedPaths.includes(path)) {
      return false
    }
    if (path === homeTab || path === '/setup/account') {
      return Boolean(session)
    }
    if (path === '/inbox/announcements' || path === '/inbox') {
      return Boolean(session) && resourcesEnabled(bootstrap)
    }
    return isConsolePath(path) && getConsoleAccess(bootstrap, session, path) === 'allowed'
  }
}

/** 会话范围变化时重新读取个人页签，并按当前权限恢复。 */
export function ConsoleTabs({ current }: { current: string }) {
  const { session, scopeVersion, transitioning, logoutUncertain, organizationUncertain } =
    useKeylo()
  const userId = session?.user.id
  if (!userId || transitioning || logoutUncertain || organizationUncertain) {
    return null
  }
  return (
    <WorkspaceTabs
      key={scopeVersion}
      current={current}
      userId={userId}
      scopeVersion={scopeVersion}
    />
  )
}

function WorkspaceTabs({
  current,
  userId,
  scopeVersion,
}: {
  current: string
  userId: string
  scopeVersion: number
}) {
  const query = useQuery({
    queryKey: ['keylo', 'workspace-tabs', userId, scopeVersion],
    queryFn: ({ signal }) => keyloClient.getWorkspaceTabs(signal),
    retry: false,
    staleTime: Infinity,
    gcTime: 0,
  })
  const seconds = useRetrySeconds(query.error, query.errorUpdatedAt)
  if (query.isError) {
    return (
      <div className="border-border flex flex-wrap items-center gap-2 border-b px-4 py-2">
        <ErrorNotice error={query.error} seconds={seconds} />
        <Button variant="outline" disabled={Boolean(seconds)} onClick={() => void query.refetch()}>
          {m.keylo_retry()}
        </Button>
      </div>
    )
  }
  if (!query.data) {
    return null
  }
  return <PageTabs current={current} userId={userId} initial={query.data} />
}

function PageTabs({
  current,
  userId,
  initial,
}: {
  current: string
  userId: string
  initial: WorkspaceTabsVersion
}) {
  const { feedback, writer, tabs, setTabs, activeTab, stale, writing, reload, refresh, close } =
    useWorkspaceTabs(current, userId, initial)
  return (
    <div className="border-border bg-muted/25 relative border-b px-2 sm:px-4">
      <WorkspaceTabBar
        tabs={tabs}
        current={current}
        activeTab={activeTab}
        onPin={(path) => setTabs((previous) => pinWorkspaceTab(previous, path))}
        onClose={close}
        refreshDisabled={feedback.busy || Boolean(feedback.seconds)}
        onRefresh={refresh}
      />
      {writer.inFlight && (
        <div
          role="status"
          aria-label={m.keylo_workspace_saving()}
          className="pointer-events-none absolute inset-x-0 bottom-0 h-0.5 overflow-hidden"
        >
          <span className="sr-only">{m.keylo_workspace_saving()}</span>
          <span
            aria-hidden="true"
            className="bg-ring block h-full w-1/3 motion-safe:animate-[workspace-save_1.3s_ease-in-out_infinite_alternate] motion-reduce:w-full"
          />
        </div>
      )}

      {(stale ||
        writer.feedback.error ||
        feedback.error ||
        (writer.blocked && !writing && Boolean(writer.notice)) ||
        (writer.notice?.result.status !== undefined &&
          writer.notice.result.status !== 'written')) && (
        <div className="grid gap-2 pb-2">
          <BusinessWriteNotice writer={writer} />
          {stale && (
            <Button variant="outline" disabled={feedback.busy || writer.blocked} onClick={reload}>
              {m.keylo_workspace_reload()}
            </Button>
          )}
          <ErrorNotice error={feedback.error} seconds={feedback.seconds} />
        </div>
      )}
    </div>
  )
}

function WorkspaceTabBar({
  tabs,
  current,
  activeTab,
  onPin,
  onClose,
  onRefresh,
  refreshDisabled,
}: {
  tabs: WorkspaceTab[]
  current: string
  activeTab: React.RefObject<HTMLLIElement | null>
  onPin: (path: string) => void
  onClose: (path: string) => void
  onRefresh: () => void
  refreshDisabled: boolean
}) {
  const pages = [{ path: homeTab, pinned: true }, ...tabs]
  return (
    <nav aria-label={m.keylo_open_pages()} className="flex min-h-10 items-center gap-2">
      <ul
        className="flex min-w-0 flex-1 [scrollbar-width:none] items-center gap-1.5 overflow-x-auto px-0.5 py-2"
        onFocus={(event) => {
          const tab = event.target.closest('li')
          if (tab) {
            revealNavigationItem(event.currentTarget, tab)
          }
        }}
      >
        {pages.map(({ path, pinned }) => {
          const Icon = pageIcon(path)
          return (
            <li
              key={path}
              ref={current === path ? activeTab : undefined}
              className={cn(
                'text-muted-foreground bg-background/70 border-keylo-navigation-border/55 hover:bg-muted relative flex h-9 max-w-[min(18rem,calc(100%_-_0.25rem))] shrink-0 items-center rounded-lg border',
                current === path &&
                  'border-keylo-navigation-accent/55 bg-keylo-navigation-selected text-foreground after:border-keylo-navigation-accent after:absolute after:inset-x-3 after:bottom-0 after:border-b-2',
              )}
            >
              <PageLink
                href={path}
                aria-label={m.keylo_switch_page({ title: consolePageTitle(path) })}
                aria-current={current === path ? 'page' : undefined}
                title={consolePageTitle(path)}
                className="hover:text-foreground focus-visible:ring-ring flex min-w-0 items-center gap-1.5 rounded-md px-2.5 py-1 text-sm focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset"
              >
                <Icon
                  aria-hidden="true"
                  className={cn(
                    'size-3.5 shrink-0',
                    current === path && 'text-keylo-navigation-accent',
                  )}
                />
                <span className="truncate">{consolePageTitle(path)}</span>
              </PageLink>
              {path === homeTab ? (
                <Pin aria-hidden="true" className="text-muted-foreground me-2 size-3" />
              ) : (
                <>
                  <button
                    type="button"
                    aria-label={
                      pinned
                        ? m.keylo_unpin_page({ title: consolePageTitle(path) })
                        : m.keylo_pin_page({ title: consolePageTitle(path) })
                    }
                    className="hover:bg-accent focus-visible:ring-ring shrink-0 rounded p-1 focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset"
                    onClick={() => onPin(path)}
                  >
                    {pinned ? (
                      <Pin aria-hidden="true" className="size-3.5" />
                    ) : (
                      <PinOff aria-hidden="true" className="size-3.5" />
                    )}
                  </button>
                  {!pinned && (
                    <button
                      type="button"
                      aria-label={m.keylo_close_page({ title: consolePageTitle(path) })}
                      className="hover:bg-accent focus-visible:ring-ring me-1 shrink-0 rounded p-1 focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset"
                      onClick={() => onClose(path)}
                    >
                      <X aria-hidden="true" className="size-3.5" />
                    </button>
                  )}
                </>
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
        disabled={refreshDisabled}
        onClick={onRefresh}
      >
        <RefreshCw aria-hidden="true" />
      </Button>
    </nav>
  )
}

function useWorkspaceTabs(current: string, userId: string, initial: WorkspaceTabsVersion) {
  const canOpen = useCanOpenPage()
  const feedback = useFeedback()
  const writer = useBusinessWrite({ type: 'personal', userId }, 'workspace')
  const [base, setBase] = useState(() => ({ tabs: initial.data.tabs, etag: initial.etag }))
  const [tabs, setTabs] = useState<WorkspaceTab[]>(() =>
    visibleWorkspaceTabs(initial.data.tabs, canOpen),
  )
  const visibleBase = visibleWorkspaceTabs(base.tabs, canOpen)
  const limit = workspaceTabLimit - (base.tabs.length - visibleBase.length)
  const [writing, setWriting] = useState(false)
  const [stale, setStale] = useState(false)
  const submitted = useRef<WorkspaceTabsVersion | undefined>(undefined)
  const mounted = useRef(true)
  const currentAllowed = canOpen(current)
  const activeTab = useWorkspaceTabNavigation(current, currentAllowed, limit, tabs, setTabs)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  useEffect(() => {
    if (
      !writer.feedback.busy &&
      (writer.feedback.error || writer.notice?.result.status === 'failed')
    ) {
      setStale(true)
      setWriting(false)
    }
  }, [writer.feedback.busy, writer.feedback.error, writer.notice])

  function complete(version: WorkspaceTabsVersion) {
    setBase({ tabs: version.data.tabs, etag: version.etag })
    setWriting(false)
  }

  function saved() {
    if (submitted.current) {
      complete(submitted.current)
      return
    }
    // 回执恢复只证明写入完成。重新读取服务端版本后才继续保存。
    void feedback.run(async () => {
      try {
        const latest = await keyloClient.getWorkspaceTabs()
        if (mounted.current) {
          complete(latest)
        }
      } catch (error) {
        if (mounted.current) {
          setStale(true)
          setWriting(false)
        }
        throw error
      }
    })
  }

  useSaveWorkspaceTabs({
    tabs,
    base,
    visibleBase,
    canOpen,
    writing,
    stale,
    writer,
    feedback,
    submitted,
    setWriting,
    setStale,
    saved,
  })
  async function loadLatest() {
    const latest = await keyloClient.getWorkspaceTabs()
    if (!mounted.current) {
      return
    }
    const visible = visibleWorkspaceTabs(latest.data.tabs, canOpen)
    setBase({ tabs: latest.data.tabs, etag: latest.etag })
    const available = workspaceTabLimit - (latest.data.tabs.length - visible.length)
    setTabs(currentAllowed ? visitWorkspaceTab(visible, current, available) : visible)
    setStale(false)
    setWriting(false)
    writer.clear()
  }

  function reload() {
    void feedback.run(loadLatest)
  }

  const refresh = useWorkspaceRefresh({
    mounted,
    writing,
    blocked: writer.blocked,
    feedback,
    loadLatest,
  })

  function close(path: string) {
    const remaining = closeWorkspaceTab(tabs, path)
    setTabs(remaining)
    if (current === path) {
      navigate(remaining.at(-1)?.path ?? homeTab)
    }
  }

  return { feedback, writer, tabs, setTabs, activeTab, stale, writing, reload, refresh, close }
}

/** 访问页面时记录页签，并让当前页签滚动到可见区域。 */
function useWorkspaceTabNavigation(
  current: string,
  allowed: boolean,
  limit: number,
  tabs: WorkspaceTab[],
  setTabs: React.Dispatch<React.SetStateAction<WorkspaceTab[]>>,
) {
  const activeTab = useRef<HTMLLIElement>(null)
  useEffect(() => {
    if (allowed) {
      setTabs((previous) => visitWorkspaceTab(previous, current, limit))
    }
  }, [current, allowed, limit, setTabs])
  useEffect(() => {
    const item = activeTab.current
    if (item?.parentElement) {
      return observeNavigationItem(item.parentElement, item)
    }
  }, [current, tabs])
  return activeTab
}

/** 刷新权限立即生效，页签读取等待在途保存完成。 */
function useWorkspaceRefresh({
  mounted,
  writing,
  blocked,
  feedback,
  loadLatest,
}: {
  mounted: React.RefObject<boolean>
  writing: boolean
  blocked: boolean
  feedback: ReturnType<typeof useFeedback>
  loadLatest: () => Promise<void>
}) {
  const [pending, setPending] = useState(false)
  useEffect(() => {
    if (!pending || writing || blocked || feedback.busy) {
      return
    }
    setPending(false)
    void feedback.run(async () => {
      await loadLatest()
      await keyloQueries.invalidateQueries({
        predicate: ({ queryKey }) => queryKey[0] === 'keylo' && queryKey[1] !== 'workspace-tabs',
      })
    })
  }, [pending, writing, blocked, feedback.busy])
  return () => {
    void feedback.run(async () => {
      await refreshSession(true)
      if (mounted.current) {
        setPending(true)
      }
    })
  }
}

function useSaveWorkspaceTabs({
  tabs,
  base,
  visibleBase,
  canOpen,
  writing,
  stale,
  writer,
  feedback,
  submitted,
  setWriting,
  setStale,
  saved,
}: {
  tabs: WorkspaceTab[]
  base: { tabs: WorkspaceTab[]; etag: string }
  visibleBase: WorkspaceTab[]
  canOpen: (path: string) => boolean
  writing: boolean
  stale: boolean
  writer: ReturnType<typeof useBusinessWrite>
  feedback: ReturnType<typeof useFeedback>
  submitted: React.RefObject<WorkspaceTabsVersion | undefined>
  setWriting: (value: boolean) => void
  setStale: (value: boolean) => void
  saved: () => void
}) {
  useEffect(() => {
    if (
      writing ||
      stale ||
      writer.blocked ||
      writer.feedback.busy ||
      feedback.busy ||
      sameWorkspaceTabs(tabs, visibleBase)
    ) {
      return
    }
    setWriting(true)
    submitted.current = undefined
    writer.submit(
      async (operation) => {
        const merged = mergeWorkspaceTabs(base.tabs, tabs, canOpen)
        const result = await keyloClient.replaceWorkspaceTabs(
          { tabs: merged },
          base.etag,
          operation,
        )
        submitted.current = result
        return result
      },
      {
        onSuccess: saved,
        onConflict: async () => {
          setStale(true)
          setWriting(false)
        },
        onVerification: () => {},
      },
    )
  }, [tabs, base, writing, stale, writer.blocked, writer.feedback.busy, feedback.busy])
}
