import { useQuery } from '@tanstack/react-query'
import { useRef, useState } from 'react'

import { KeyloError, keyloClient } from './client'
import type { RoleStatus } from './contracts'
import { useRetrySeconds } from './feedback'
import { organizationKey } from './member-queries'
import { useOrgAccess } from './org-access'
import type { RoleEditWriter } from './role-edit-state'
import { useKeylo } from './store'

/** 保留用户选择的方向。读取失败或版本变化后禁止继续提交。 */
export function useRoleStatusState({
  organizationId,
  roleId,
  intent,
  writer,
  onDone,
}: {
  organizationId: string
  roleId: string
  intent: RoleStatus
  writer: RoleEditWriter
  onDone: () => void
}) {
  const { handleError } = useOrgAccess()
  const version = useKeylo((state) => state.scopeVersion)
  const [stale, setStale] = useState(false)
  const [accessError, setAccessError] = useState<KeyloError>()
  const denied = useRef<KeyloError | undefined>(undefined)
  const query = useQuery({
    queryKey: [...organizationKey(organizationId), 'role-status', roleId, version],
    queryFn: async () => {
      if (denied.current) {
        throw denied.current
      }
      try {
        return await keyloClient.getOrganizationRoleEditContext(organizationId, roleId)
      } catch (error) {
        if (error instanceof KeyloError && [401, 403, 404].includes(error.status)) {
          denied.current = error
          setAccessError(error)
        }
        await handleError(error)
        throw error
      }
    },
    enabled: !accessError,
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })
  const seconds = useRetrySeconds(query.error, query.errorUpdatedAt)
  const data = accessError || query.isError ? undefined : query.data
  const changed = data?.data.role.status === intent
  async function recheck() {
    if (accessError || seconds || query.isFetching || writer.blocked) {
      return
    }
    const result = await query.refetch()
    if (result.isSuccess) {
      writer.clear()
      setStale(false)
    }
  }
  function confirm() {
    if (!data || changed || stale || writer.blocked || writer.feedback.busy || query.isFetching) {
      return
    }
    writer.submit(
      (operation, proof) =>
        keyloClient.replaceOrganizationRoleStatus(
          organizationId,
          roleId,
          intent,
          data.etag,
          operation,
          proof,
        ),
      { onSuccess: onDone, onConflict: async () => setStale(true), onVerification: () => {} },
    )
  }
  return {
    data,
    changed,
    stale,
    seconds,
    recheck,
    confirm,
    loading: query.isPending && !accessError,
    error: accessError ?? query.error,
    denied: Boolean(accessError),
    fetching: query.isFetching,
  }
}
