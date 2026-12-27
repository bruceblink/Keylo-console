import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { m } from '@/paraglide/messages.js'
import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import { useDeferredValue, useState } from 'react'

import { keyloClient } from './client'
import type { Department } from './department-contracts'
import { ErrorNotice, useRetrySeconds } from './feedback'
import { organizationKey, readOrganization } from './member-queries'
import { useOrgAccess } from './org-access'
import { Pagination } from './org-ui'

/** 上级仅从当前组织的有效部门中选择。排除当前部门。 */
export function DepartmentParentPicker({
  organizationId,
  exclude,
  value,
  name,
  disabled,
  onChange,
}: {
  organizationId: string
  exclude?: string
  value: string | null
  name: string | null
  disabled: boolean
  onChange: (id: string | null, name: string | null) => void
}) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const q = useDeferredValue(search.trim())
  const { can, handleError } = useOrgAccess()
  const query = useQuery({
    queryKey: [...organizationKey(organizationId), 'department-parents', q, page],
    queryFn: ({ signal }) =>
      readOrganization(
        () =>
          keyloClient.listOrganizationDepartments(
            organizationId,
            { page, page_size: 20, status: 'active', ...(q ? { q } : {}) },
            signal,
          ),
        handleError,
      ),
    enabled: open && can('organization.departments.read'),
    retry: false,
    refetchOnWindowFocus: false,
  })
  const seconds = useRetrySeconds(query.error, query.errorUpdatedAt)
  function select(id: string | null, label: string | null) {
    onChange(id, label)
    setOpen(false)
    setSearch('')
    setPage(1)
  }
  return (
    <div className="grid min-w-0 gap-2">
      <span className="text-sm font-medium">{m.keylo_department_parent()}</span>
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <span className="text-sm wrap-anywhere">
          {value ? name : m.keylo_department_no_parent()}
        </span>
        <Button
          type="button"
          variant="outline"
          disabled={disabled}
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          {m.keylo_department_select_parent()}
        </Button>
        {value && (
          <Button
            type="button"
            variant="ghost"
            disabled={disabled}
            onClick={() => select(null, null)}
          >
            {m.keylo_department_no_parent()}
          </Button>
        )}
      </div>
      {open && (
        <div className="grid min-w-0 gap-2 rounded-lg border p-3">
          <label className="text-sm" htmlFor="department-parent-search">
            {m.keylo_department_search_parent()}
          </label>
          <Input
            id="department-parent-search"
            type="search"
            maxLength={100}
            value={search}
            onChange={(event) => {
              setSearch(event.target.value)
              setPage(1)
            }}
          />
          <ParentResults
            query={query}
            seconds={seconds}
            exclude={exclude}
            select={select}
            setPage={setPage}
          />
        </div>
      )}
    </div>
  )
}

function ParentResults({
  query,
  seconds,
  exclude,
  select,
  setPage,
}: {
  query: UseQueryResult<Awaited<ReturnType<typeof keyloClient.listOrganizationDepartments>>>
  seconds: number
  exclude?: string
  select: (id: string | null, name: string | null) => void
  setPage: (page: number) => void
}) {
  return (
    <>
      {query.isPending && <p role="status">{m.keylo_loading()}</p>}
      {query.error && (
        <>
          <ErrorNotice error={query.error} seconds={seconds} />
          <Button type="button" disabled={Boolean(seconds)} onClick={() => void query.refetch()}>
            {m.keylo_retry()}
          </Button>
        </>
      )}
      {!query.error && query.data && (
        <>
          <div className="grid max-h-48 gap-1 overflow-y-auto">
            {query.data.items
              .filter((item) => item.id !== exclude)
              .map((item: Department) => (
                <Button
                  key={item.id}
                  type="button"
                  variant="ghost"
                  className="h-auto justify-start wrap-anywhere whitespace-normal"
                  onClick={() => select(item.id, item.name)}
                >
                  {item.name} · {item.code}
                </Button>
              ))}
            {!query.data.items.some((item) => item.id !== exclude) && (
              <p className="text-muted-foreground text-sm">{m.keylo_department_empty()}</p>
            )}
          </div>
          <Pagination
            pagination={query.data.pagination}
            onPageChange={setPage}
            disabled={query.isFetching}
          />
        </>
      )}
    </>
  )
}
