import './business-table.css'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { m } from '@/paraglide/messages.js'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Eye, Pencil } from 'lucide-react'
import { useState, type ReactNode } from 'react'

import { getBusinessAccess, type BusinessScope } from './business-access'
import { type BusinessResource, businessKey } from './business-write'
import { type OrganizationPermission, type PlatformPermission } from './contracts'
import { ErrorNotice, useFeedback } from './feedback'
import {
  ListBody,
  ListCell,
  ListEmptyState,
  ListHead,
  ListHeader,
  ListPanel,
  ListPanelFooter,
  ListPanelToolbar,
  ListRow,
  ListTable,
} from './list-panel'
import { useOperationScope } from './member-write'
import { useOrgAccess } from './org-access'
import { PageHeader, Pagination } from './org-ui'
import { PageLoading } from './page-loading'
import { useKeylo } from './store'
import { usePageTitle } from './title'

type Action = 'read' | 'write' | 'publish' | 'delete'
type PageData<T> = {
  items: T[]
  pagination: { page: number; page_size: number; total: number; total_pages: number }
}

export function useBusinessAccess(scope: BusinessScope, resource: BusinessResource) {
  const { bootstrap, session, transitioning, logoutUncertain, organizationUncertain } = useKeylo()
  function can(action: Action) {
    if (transitioning || logoutUncertain || organizationUncertain) {
      return false
    }
    if (scope.type === 'organization') {
      if (scope.organizationId !== session?.active_organization_id) {
        return false
      }
      return (
        getBusinessAccess(bootstrap, session, {
          scope: 'organization',
          permission: `organization.${resource}.${action}` as OrganizationPermission,
        }) === 'allowed'
      )
    }
    return (
      getBusinessAccess(bootstrap, session, {
        scope: 'platform',
        permission: `platform.${resource}.${action}` as PlatformPermission,
      }) === 'allowed'
    )
  }
  return { can }
}

/** 查询键包含范围和会话版本。离开范围后旧数据不会进入新页面。 */
export function useBusinessList<T>(
  scope: BusinessScope,
  resource: BusinessResource,
  read: (page: number, signal: AbortSignal) => Promise<PageData<T>>,
  queryKey: readonly unknown[] = [],
) {
  const [page, setPage] = useState(1)
  const version = useKeylo((state) => state.scopeVersion)
  const { handleError } = useOrgAccess()
  const query = useQuery({
    queryKey: [...businessKey(scope, resource), version, 'list', ...queryKey, page],
    queryFn: async ({ signal }) => {
      try {
        return await read(page, signal)
      } catch (error) {
        if (!signal.aborted) {
          await handleError(error)
        }
        throw error
      }
    },
  })
  return { query, page, setPage }
}

export function useBusinessDetail<T>(
  scope: BusinessScope,
  resource: BusinessResource,
  id: string | undefined,
  read: (id: string, signal: AbortSignal) => Promise<T>,
) {
  const version = useKeylo((state) => state.scopeVersion)
  const { handleError } = useOrgAccess()
  return useQuery({
    queryKey: [...businessKey(scope, resource), version, 'detail', id],
    enabled: Boolean(id),
    queryFn: async ({ signal }) => {
      if (!id) {
        throw new Error('缺少记录标识')
      }
      try {
        return await read(id, signal)
      } catch (error) {
        if (!signal.aborted) {
          await handleError(error)
        }
        throw error
      }
    },
  })
}

/** 列表编辑先读取详情和版本，离开当前范围时丢弃响应。 */
export function useBusinessDetailAction<T>(
  scope: BusinessScope,
  resource: BusinessResource,
  read: (id: string, signal: AbortSignal) => Promise<T>,
) {
  const client = useQueryClient()
  const version = useKeylo((state) => state.scopeVersion)
  const begin = useOperationScope()
  const { handleError } = useOrgAccess()
  const feedback = useFeedback()
  function open(id: string, accept: (record: T) => void) {
    void feedback.run(async () => {
      const operation = begin()
      try {
        const record = await read(id, operation.signal)
        operation.check()
        client.setQueryData([...businessKey(scope, resource), version, 'detail', id], record)
        accept(record)
      } catch (error) {
        if (!operation.signal.aborted) {
          await handleError(error)
          throw error
        }
      } finally {
        operation.end()
      }
    })
  }
  return { open, feedback }
}

export function BusinessPage({
  title,
  description,
  actions,
  children,
  fill = true,
}: {
  title: string
  description: string
  actions?: ReactNode
  children: ReactNode
  fill?: boolean
}) {
  usePageTitle(title)
  return (
    <div className={fill ? 'flex min-w-0 flex-1 flex-col' : 'min-w-0'}>
      <ListPanel
        fill={fill}
        header={
          <ListPanelToolbar>
            <PageHeader title={title} description={description} actions={actions} compact />
          </ListPanelToolbar>
        }
      >
        {children}
      </ListPanel>
    </div>
  )
}

export function BusinessTable<T>({
  list,
  columns,
  actions,
  emptyAction,
  compact,
}: {
  list: ReturnType<typeof useBusinessList<T>>
  columns: { title: string; shortTitle?: string; render: (item: T) => ReactNode }[]
  actions: (item: T) => ReactNode
  emptyAction?: ReactNode
  compact?: 'parameters' | 'dictionaries'
}) {
  const { query, setPage } = list
  if (query.isPending) {
    return <PageLoading />
  }
  if (query.isError && !query.data) {
    return (
      <div className="grid min-h-48 content-center px-4 py-6 sm:px-5">
        <ErrorNotice error={query.error} onRetry={() => void query.refetch()} />
      </div>
    )
  }
  const { items, pagination } = query.data
  return (
    <>
      {query.isError && (
        <div className="px-4 py-3 sm:px-5">
          <ErrorNotice error={query.error} onRetry={() => void query.refetch()} />
        </div>
      )}
      {items.length === 0 ? (
        <ListEmptyState action={emptyAction}>{m.business_empty()}</ListEmptyState>
      ) : (
        <div className="business-table" data-business-compact={compact}>
          <ListTable label={m.keylo_member_actions()}>
            <ListHeader>
              <ListRow>
                {columns.map((column) => (
                  <ListHead key={column.title}>
                    {column.shortTitle ? (
                      <BusinessCompactLabel full={column.title} short={column.shortTitle} />
                    ) : (
                      column.title
                    )}
                  </ListHead>
                ))}
                <ListHead isAction>{m.keylo_member_actions()}</ListHead>
              </ListRow>
            </ListHeader>
            <ListBody>
              {items.map((item, index) => (
                <ListRow key={index}>
                  {columns.map((column) => (
                    <ListCell key={column.title} className="wrap-anywhere whitespace-normal">
                      <div className="business-table-value">{column.render(item)}</div>
                    </ListCell>
                  ))}
                  <ListCell isAction>
                    <div className="business-table-buttons">{actions(item)}</div>
                  </ListCell>
                </ListRow>
              ))}
            </ListBody>
          </ListTable>
        </div>
      )}
      <ListPanelFooter>
        <Pagination pagination={pagination} onPageChange={setPage} disabled={query.isFetching} />
      </ListPanelFooter>
    </>
  )
}

export function BusinessCompactLabel({ full, short }: { full: string; short: string }) {
  return (
    <>
      <span className="@max-[36rem]/list-panel:hidden">{full}</span>
      <span className="hidden @max-[36rem]/list-panel:inline" title={full}>
        <span aria-hidden="true">{short}</span>
        <span className="sr-only">{full}</span>
      </span>
    </>
  )
}

export function BusinessDetailButton({ onClick }: { onClick: () => void }) {
  return (
    <Button
      variant="ghost"
      data-business-action
      className="h-9 pointer-coarse:h-11"
      onClick={onClick}
    >
      <Eye aria-hidden="true" />
      <span className="@max-[36rem]/list-panel:sr-only">{m.business_details()}</span>
    </Button>
  )
}

export function BusinessRefreshButton({
  busy,
  onRefresh,
}: {
  busy: boolean
  onRefresh: () => void
}) {
  return (
    <Button
      variant="outline"
      className="h-9 pointer-coarse:h-11"
      disabled={busy}
      onClick={onRefresh}
    >
      {m.keylo_data_refresh()}
    </Button>
  )
}

export function BusinessEditButton({
  onClick,
  disabled,
}: {
  onClick: () => void
  disabled: boolean
}) {
  return (
    <Button variant="outline" data-business-action disabled={disabled} onClick={onClick}>
      <Pencil aria-hidden="true" />
      <span className="@max-[36rem]/list-panel:sr-only">{m.business_edit()}</span>
    </Button>
  )
}

export function BusinessDialog({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean
  onClose: () => void
  title: string
  children: ReactNode
}) {
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          onClose()
        }
      }}
    >
      <DialogContent
        className="max-h-[90svh] min-w-0 gap-4 overflow-y-auto p-4 sm:max-w-2xl sm:p-6"
        initialFocus={false}
      >
        <DialogHeader className="border-border gap-1.5 border-b pe-10 pb-4">
          <DialogTitle className="text-lg font-semibold wrap-anywhere">{title}</DialogTitle>
          <DialogDescription>{m.business_details()}</DialogDescription>
        </DialogHeader>
        <div className="content-indent grid min-w-0 gap-4">{children}</div>
      </DialogContent>
    </Dialog>
  )
}

export function BusinessField({
  id,
  label,
  children,
}: {
  id: string
  label: string
  children: ReactNode
}) {
  return (
    <div className="grid min-w-0 gap-1.5 [&>select]:w-full [&>select]:max-w-full [&>select]:min-w-0">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      {children}
    </div>
  )
}
