import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { m } from '@/paraglide/messages.js'
import { useQuery } from '@tanstack/react-query'
import { useRef, useState } from 'react'

import { KeyloError, keyloClient } from './client'
import { ErrorNotice, useRetrySeconds } from './feedback'
import { organizationKey } from './member-queries'
import { useOrgAccess } from './org-access'
import { RoleEditFields } from './role-edit-fields'
import { RoleEditReview } from './role-edit-review'
import { type RoleEditWriter, useRoleEditState, type EditVersion } from './role-edit-state'
import { useKeylo } from './store'

export function RoleEditDialog({
  organizationId,
  roleId,
  writer,
  onClose,
  onEdited,
}: {
  organizationId: string
  roleId: string
  writer: RoleEditWriter
  onClose: () => void
  onEdited: (id?: string) => void
}) {
  const { handleError } = useOrgAccess()
  const version = useKeylo((state) => state.scopeVersion)
  const [accessError, setAccessError] = useState<KeyloError>()
  const denied = useRef<KeyloError | undefined>(undefined)
  const query = useQuery({
    queryKey: [...organizationKey(organizationId), 'role-edit', roleId, version],
    // 保留正在进行的只读请求，避免 StrictMode 重新订阅时取消并重复请求。
    queryFn: async () => {
      if (denied.current) {
        throw denied.current
      }
      try {
        return await keyloClient.getOrganizationRoleEditContext(organizationId, roleId)
      } catch (error) {
        if (error instanceof KeyloError && [401, 403, 404].includes(error.status)) {
          // 先停止此弹窗的查询，避免权限刷新改变查询键后再次请求。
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
  async function reload() {
    const result = await query.refetch()
    return result.isSuccess ? result.data : undefined
  }
  return (
    <Dialog
      open={!writer.verifying}
      onOpenChange={(open) => {
        if (!open && !writer.verifying && !writer.feedback.busy) {
          onClose()
        }
      }}
    >
      <DialogContent className="max-h-[calc(100dvh-2rem)] min-w-0 overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{m.keylo_role_edit()}</DialogTitle>
          <DialogDescription>{m.keylo_role_edit_description()}</DialogDescription>
        </DialogHeader>
        {query.data && !accessError ? (
          <RoleEditForm
            organizationId={organizationId}
            roleId={roleId}
            initial={query.data}
            reload={reload}
            writer={writer}
            onClose={onClose}
            onEdited={onEdited}
            readError={query.error}
            seconds={seconds}
          />
        ) : (
          <>
            {query.isPending && !accessError ? (
              <p role="status">{m.keylo_loading()}</p>
            ) : (
              <ErrorNotice error={accessError ?? query.error} seconds={seconds} />
            )}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={onClose}>
                {m.keylo_cancel()}
              </Button>
              {query.isError && !accessError && (
                <Button
                  type="button"
                  disabled={query.isFetching || Boolean(seconds)}
                  onClick={() => void query.refetch()}
                >
                  {m.keylo_retry()}
                </Button>
              )}
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}

function RoleEditForm({
  organizationId,
  roleId,
  initial,
  reload,
  writer,
  onClose,
  onEdited,
  readError,
  seconds,
}: {
  organizationId: string
  roleId: string
  initial: EditVersion
  reload: () => Promise<EditVersion | undefined>
  writer: RoleEditWriter
  onClose: () => void
  onEdited: (id?: string) => void
  readError: unknown
  seconds: number
}) {
  const form = useRoleEditState({
    organizationId,
    roleId,
    initial,
    reload,
    writer,
    onEdited,
    readError,
  })
  if (form.denied) {
    return (
      <>
        <ErrorNotice error={readError ?? writer.feedback.error} />
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            {m.keylo_cancel()}
          </Button>
        </DialogFooter>
      </>
    )
  }
  if (form.reviewing) {
    return <RoleEditReview form={form} writer={writer} />
  }
  return (
    <RoleEditFields
      form={form}
      writer={writer}
      onClose={onClose}
      readError={readError}
      seconds={seconds}
    />
  )
}
