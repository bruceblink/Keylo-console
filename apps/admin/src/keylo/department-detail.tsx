import { DetailDrawerShell } from '@/components/shells/detail-drawer-shell'
import { Button } from '@/components/ui/button'
import { m } from '@/paraglide/messages.js'
import { skipToken, useQuery } from '@tanstack/react-query'
import { Pencil, Plus, Power, RefreshCw, Workflow } from 'lucide-react'

import { keyloClient } from './client'
import type { Department, DepartmentStatus } from './department-contracts'
import { ErrorNotice, useRetrySeconds } from './feedback'
import { ListStatus } from './list-panel'
import { organizationKey, readOrganization } from './member-queries'
import { Can, useOrgAccess } from './org-access'
import { useKeylo } from './store'

export function DepartmentBadge({ status }: { status: DepartmentStatus }) {
  return (
    <ListStatus tone={status === 'active' ? 'success' : 'neutral'}>
      {status === 'active' ? m.keylo_role_status_active() : m.keylo_role_status_disabled()}
    </ListStatus>
  )
}

function DepartmentFacts({ department }: { department: Department }) {
  const rows = [
    [m.keylo_department_code(), department.code],
    [m.keylo_department_name(), department.name],
    [m.keylo_department_parent(), department.parent_name ?? m.keylo_department_no_parent()],
    [m.keylo_department_sort(), department.sort_order],
    [m.keylo_department_children(), department.child_count],
  ]
  return (
    <dl className="grid min-w-0 gap-4 text-sm @sm:grid-cols-2">
      {rows.map(([label, value]) => (
        <div key={label} className="grid min-w-0 gap-1">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="font-medium wrap-anywhere tabular-nums">{value}</dd>
        </div>
      ))}
      <div className="grid gap-1">
        <dt className="text-muted-foreground">{m.keylo_department_status()}</dt>
        <dd>
          <DepartmentBadge status={department.status} />
        </dd>
      </div>
    </dl>
  )
}

export function DepartmentDetail({
  organizationId,
  id,
  blocked,
  onClose,
  onChildren,
  onCreateChild,
  onEdit,
  onStatus,
}: {
  organizationId: string
  id?: string
  blocked: boolean
  onClose: () => void
  onChildren: (department: Department) => void
  onCreateChild: (department: Department) => void
  onEdit: (department: { data: Department; etag: string }) => void
  onStatus: (department: { data: Department; etag: string }, intent: DepartmentStatus) => void
}) {
  const { can, handleError } = useOrgAccess()
  const version = useKeylo((state) => state.scopeVersion)
  const query = useQuery({
    queryKey: [...organizationKey(organizationId), 'department', id, version],
    queryFn: id
      ? ({ signal }) =>
          readOrganization(
            () => keyloClient.getOrganizationDepartment(organizationId, id, signal),
            handleError,
          )
      : skipToken,
    enabled: Boolean(id) && can('organization.departments.read'),
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  })
  const seconds = useRetrySeconds(query.error, query.errorUpdatedAt)
  if (!id || !can('organization.departments.read')) {
    return null
  }
  const current = query.isError ? undefined : query.data
  return (
    <DetailDrawerShell
      open
      title={m.keylo_department_detail()}
      description={m.keylo_departments_description()}
      onOpenChange={(open) => {
        if (!open) {
          onClose()
        }
      }}
      footer={
        <Button
          variant="outline"
          className="h-9 pointer-coarse:h-11"
          disabled={query.isFetching || Boolean(seconds)}
          onClick={() => void query.refetch()}
        >
          <RefreshCw aria-hidden="true" />
          {m.keylo_data_refresh()}
        </Button>
      }
    >
      <div className="@container grid min-w-0 gap-4">
        {query.isPending && <p role="status">{m.keylo_loading()}</p>}
        {query.error && <ErrorNotice error={query.error} seconds={seconds} />}
        {current && (
          <>
            <DepartmentFacts department={current.data} />
            <div className="grid gap-2">
              <Button
                variant="outline"
                className="h-9 pointer-coarse:h-11"
                onClick={() => onChildren(current.data)}
              >
                <Workflow aria-hidden="true" />
                {m.keylo_department_view_children()}
              </Button>
              <Can permission="organization.departments.write">
                <Button
                  variant="outline"
                  className="h-9 pointer-coarse:h-11"
                  disabled={blocked || current.data.status !== 'active'}
                  onClick={() => onCreateChild(current.data)}
                >
                  <Plus aria-hidden="true" />
                  {m.keylo_department_create_child()}
                </Button>
                {current.data.status === 'active' && (
                  <Button
                    variant="outline"
                    className="h-9 pointer-coarse:h-11"
                    disabled={blocked}
                    onClick={() => onEdit(current)}
                  >
                    <Pencil aria-hidden="true" />
                    {m.keylo_department_edit()}
                  </Button>
                )}
                <Button
                  variant="outline"
                  className="h-9 pointer-coarse:h-11"
                  disabled={blocked}
                  onClick={() =>
                    onStatus(current, current.data.status === 'active' ? 'disabled' : 'active')
                  }
                >
                  <Power aria-hidden="true" />
                  {current.data.status === 'active'
                    ? m.keylo_department_disable()
                    : m.keylo_department_enable()}
                </Button>
              </Can>
            </div>
          </>
        )}
      </div>
    </DetailDrawerShell>
  )
}
