import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { m } from '@/paraglide/messages.js'
import { ArrowLeft, Plus, RefreshCw } from 'lucide-react'

import type { Department, DepartmentStatus } from './department-contracts'
import { ListFilterBar, ListFilterSelect, ListPanelToolbar } from './list-panel'
import { Can } from './org-access'
import { PageHeader } from './org-ui'

export function DepartmentsHeader({
  refreshing,
  createBlocked,
  onRefresh,
  onCreate,
}: {
  refreshing: boolean
  createBlocked: boolean
  onRefresh: () => void
  onCreate: () => void
}) {
  return (
    <ListPanelToolbar>
      <PageHeader
        compact
        title={m.keylo_departments_page()}
        description={m.keylo_departments_description()}
        actions={
          <>
            <Button variant="outline" disabled={refreshing} onClick={onRefresh}>
              <RefreshCw aria-hidden="true" />
              {m.keylo_data_refresh()}
            </Button>
            <Can permission="organization.departments.write">
              <Button type="button" disabled={createBlocked} onClick={onCreate}>
                <Plus aria-hidden="true" />
                {m.keylo_department_create()}
              </Button>
            </Can>
          </>
        }
      />
    </ListPanelToolbar>
  )
}

export function DepartmentsFilters({
  search,
  status,
  parent,
  onSearch,
  onStatus,
  onBack,
  onAll,
}: {
  search: string
  status: DepartmentStatus | ''
  parent?: Department
  onSearch: (value: string) => void
  onStatus: (value: DepartmentStatus | '') => void
  onBack: () => void
  onAll: () => void
}) {
  return (
    <>
      <ListFilterBar
        actions={
          Boolean(search || status) && (
            <Button
              type="button"
              variant="ghost"
              className="h-9 pointer-coarse:h-11"
              onClick={() => {
                onSearch('')
                onStatus('')
              }}
            >
              {m.keylo_platform_accounts_reset()}
            </Button>
          )
        }
      >
        <label className="sr-only" htmlFor="department-search">
          {m.keylo_department_search()}
        </label>
        <Input
          id="department-search"
          type="search"
          className="h-9 min-w-0 flex-1 basis-48 pointer-coarse:h-11"
          maxLength={100}
          placeholder={m.keylo_department_search()}
          value={search}
          onChange={(event) => onSearch(event.target.value)}
        />
        <label className="sr-only" htmlFor="department-status">
          {m.keylo_department_status()}
        </label>
        <ListFilterSelect
          id="department-status"
          value={status}
          onChange={(event) => onStatus(event.target.value as DepartmentStatus | '')}
        >
          <option value="">{m.keylo_department_filter_all()}</option>
          <option value="active">{m.keylo_role_status_active()}</option>
          <option value="disabled">{m.keylo_role_status_disabled()}</option>
        </ListFilterSelect>
      </ListFilterBar>
      {parent && (
        <div className="border-border flex flex-wrap items-center gap-2 border-b px-4 py-3">
          <Button variant="outline" className="h-9 pointer-coarse:h-11" onClick={onBack}>
            <ArrowLeft aria-hidden="true" />
            {m.keylo_department_back_parent()}
          </Button>
          <Button variant="ghost" className="h-9 pointer-coarse:h-11" onClick={onAll}>
            {m.keylo_department_all()}
          </Button>
          <span className="min-w-0 text-sm font-medium wrap-anywhere">{parent.name}</span>
        </div>
      )}
    </>
  )
}
