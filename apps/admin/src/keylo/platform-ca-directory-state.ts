import { useQuery } from '@tanstack/react-query'
import { useRef, useState } from 'react'

import { readBusinessScope } from './business-read'
import { useBusinessWrite } from './business-write'
import { useRetrySeconds } from './feedback'
import { useKeylo } from './store'

type Page<T> = {
  items: T[]
  pagination: { page: number; page_size: number; total: number; total_pages: number }
}
type Params<S> = { page: number; page_size: number; q?: string; status?: S }

/** 平台 CA 目录共用查询、创建回执和详情焦点恢复。 */
export function usePlatformCaDirectory<S extends string, T>({
  resource,
  path,
  createResource,
  changeResource,
  list,
}: {
  resource: string
  path: string
  createResource: 'trust-domain-create' | 'certificate-profile-create' | 'workload-identity-create'
  changeResource:
    | 'trust-domain-disable'
    | 'certificate-profile-activation'
    | 'workload-identity-status'
  list: (params: Params<S>, signal: AbortSignal) => Promise<Page<T>>
}) {
  const version = useKeylo((state) => state.scopeVersion)
  const writer = useBusinessWrite({ type: 'platform' }, changeResource)
  const [detailId, setDetailId] = useState<string>()
  const [creating, setCreating] = useState(false)
  const [filterKey, setFilterKey] = useState(0)
  const [q, setQ] = useState<string>()
  const [status, setStatus] = useState<S>()
  const [page, setPage] = useState(1)
  const [operationTarget, setOperationTarget] = useState<string>()
  const trigger = useRef<HTMLButtonElement | null>(null)
  function created(id: string) {
    setCreating(false)
    setQ(undefined)
    setStatus(undefined)
    setPage(1)
    setFilterKey((key) => key + 1)
    setDetailId(id)
  }
  const createWriter = useBusinessWrite({ type: 'platform' }, createResource, created)
  const params = { page, page_size: 20, q, status }
  const query = useQuery({
    queryKey: ['keylo', 'platform', resource, version, params],
    queryFn: ({ signal }) => readBusinessScope(() => list(params, signal), version, path),
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })
  const seconds = useRetrySeconds(query.error, query.errorUpdatedAt)
  function closeDetail() {
    if (writer.feedback.busy) {
      return
    }
    writer.clear()
    setDetailId(undefined)
    const button = trigger.current
    requestAnimationFrame(() => {
      if (button?.isConnected) {
        button.focus()
      }
    })
  }
  function openDetail(id: string, button: HTMLButtonElement) {
    trigger.current = button
    setDetailId(id)
  }
  function openCreate(button: HTMLButtonElement) {
    trigger.current = button
    createWriter.clear()
    setCreating(true)
  }
  function closeCreate() {
    setCreating(false)
    createWriter.clear()
  }
  function filter(value: { q?: string; status?: S }) {
    setQ(value.q)
    setStatus(value.status)
    setPage(1)
  }
  return {
    writer,
    createWriter,
    detailId,
    creating,
    filterKey,
    q,
    status,
    query,
    seconds,
    refreshing: query.isFetching || Boolean(seconds),
    operationTarget,
    setOperationTarget,
    setPage,
    closeDetail,
    openDetail,
    openCreate,
    closeCreate,
    filter,
    created,
  }
}
