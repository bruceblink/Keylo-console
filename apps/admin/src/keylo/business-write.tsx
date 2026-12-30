import { Button } from '@/components/ui/button'
import { m } from '@/paraglide/messages.js'
import { useState } from 'react'

import { type BusinessScope, type BusinessWriteScope } from './business-access'
import {
  finishBusinessReceipt,
  protectedReceiptRead,
  ReceiptAccessError,
  receiptKey,
  receiptOwner,
  useBusinessReceipts,
  type PendingReceipt,
} from './business-receipts'
import { handleBusinessWriteError } from './business-write-errors'
import { KeyloError } from './client'
import { ErrorNotice, useFeedback } from './feedback'
import { readScopedOperation, useOperationScope, scopedProtectedWrite } from './member-write'
import { PageLink } from './navigation'
import {
  createOperationId,
  executeOperation,
  recoverOperation,
  type OperationRecovery,
} from './operation'
import { useOrgAccess } from './org-access'
import {
  isPlatformChangeResource,
  platformChangeResources,
  refreshOnInvalidTransition,
  type PlatformChangeResource,
} from './platform-change-resources'
import { keyloQueries, useKeylo } from './store'

export type BusinessResource =
  | PlatformChangeResource
  | 'dictionaries'
  | 'dictionary-delete'
  | 'parameters'
  | 'announcements'
  | 'files'
  | 'file-delete'
  | 'jobs'
  | 'job-result-delete'
  | 'approvals'
  | 'approval-workflow'
  | 'roles'
  | 'role-edit'
  | 'applications'
  | 'oidc-create-confidential'
  | 'oidc-create-public'
  | 'oidc-update'
  | 'oidc-rotate'
  | 'departments'
  | 'profile'
  | 'inbox'
  | 'workspace'

export function businessKey(scope: BusinessScope, resource: BusinessResource) {
  return [
    'keylo',
    'business',
    scope.type,
    scope.type === 'organization' ? scope.organizationId : '',
    resource,
  ] as const
}

function refreshBusiness(scope: BusinessWriteScope, resource: BusinessResource) {
  return keyloQueries.invalidateQueries({
    predicate: ({ queryKey }) => {
      if (queryKey[0] !== 'keylo') {
        return false
      }
      if (scope.type === 'personal') {
        return resource === 'profile' && queryKey[1] === 'profile' && queryKey[2] === scope.userId
      }
      if (scope.type === 'inbox') {
        return (
          resource === 'inbox' &&
          queryKey[1] === 'inbox' &&
          queryKey[2] === scope.userId &&
          queryKey[3] === (scope.organizationId ?? '')
        )
      }
      if (
        (resource === 'departments' ||
          resource === 'applications' ||
          resource.startsWith('oidc-')) &&
        scope.type === 'organization' &&
        queryKey[1] === 'organization' &&
        queryKey[2] === scope.organizationId
      ) {
        return (
          resource.startsWith('oidc-')
            ? ['application-oidc', 'audit-events']
            : resource === 'applications'
              ? ['applications', 'application', 'audit-events']
              : ['departments', 'department', 'department-parents', 'audit-events']
        ).includes(String(queryKey[3]))
      }
      if (
        (resource === 'roles' || resource === 'role-edit') &&
        scope.type === 'organization' &&
        queryKey[1] === 'organization' &&
        queryKey[2] === scope.organizationId
      ) {
        return [
          'roles',
          'role-detail',
          'role-edit',
          'member-roles',
          'members',
          'audit-events',
        ].includes(String(queryKey[3]))
      }
      if (isPlatformChangeResource(resource) && queryKey[1] === 'platform') {
        return platformChangeResources[resource].queryKeys.includes(String(queryKey[2]))
      }
      if (queryKey[1] === 'business') {
        const related =
          queryKey[4] === resource ||
          (resource === 'dictionary-delete' &&
            ['dictionaries', 'dictionary-preview'].includes(String(queryKey[4]))) ||
          (resource === 'file-delete' && queryKey[4] === 'files') ||
          (resource === 'job-result-delete' && queryKey[4] === 'jobs') ||
          (resource === 'approvals' && queryKey[4] === 'announcements') ||
          (resource === 'announcements' && queryKey[4] === 'approvals') ||
          (resource === 'jobs' && queryKey[4] === 'dictionaries')
        return (
          related &&
          (scope.type === 'platform' ||
            (queryKey[2] === 'organization' && queryKey[3] === scope.organizationId))
        )
      }
      if (queryKey[1] === 'workbench' || queryKey[1] === 'published-announcements') {
        return (
          scope.type === 'platform' ||
          (queryKey[2] === 'organization' && queryKey[3] === scope.organizationId)
        )
      }
      if (
        (resource === 'file-delete' ||
          resource === 'dictionary-delete' ||
          resource === 'job-result-delete') &&
        scope.type === 'organization' &&
        queryKey[1] === 'organization' &&
        queryKey[2] === scope.organizationId &&
        queryKey[3] === 'audit-events'
      ) {
        return true
      }
      if (
        resource === 'dictionary-delete' &&
        scope.type === 'platform' &&
        queryKey[1] === 'platform' &&
        queryKey[2] === 'audit-events'
      ) {
        return true
      }
      return false
    },
  })
}

type Notice = { id: string; result: OperationRecovery | { status: 'written' } }
type WriteOptions = {
  onSuccess: (resourceId?: string) => void
  onConflict: () => Promise<unknown>
  onVerification: () => void
}

async function writeFailure(
  error: unknown,
  receiptId: string,
  resource: BusinessResource,
  options: WriteOptions,
  handleError: (error: unknown) => Promise<void>,
  setConflict: (conflict: boolean) => void,
) {
  if (error instanceof ReceiptAccessError) {
    await handleError(error.failure)
    throw error.failure
  }
  useBusinessReceipts.getState().remove(receiptId)
  if (
    error instanceof KeyloError &&
    (error.status === 412 ||
      error.code === 'version_conflict' ||
      refreshOnInvalidTransition(resource, error.code))
  ) {
    setConflict(true)
    await options.onConflict()
  }
  await handleError(error)
  throw error
}

function pendingReceipt(id: string, result?: OperationRecovery): PendingReceipt {
  if (result?.status === 'processing') {
    return { id, reason: 'processing' }
  }
  if (result?.status === 'unavailable') {
    return { id, reason: result.reason }
  }
  if (result?.status === 'rate_limited') {
    return { id, reason: 'rate_limited', retryAfter: result.retryAfter }
  }
  return { id, reason: 'unknown' }
}

function businessCompletion(
  scope: BusinessWriteScope,
  resource: BusinessResource,
  receiptId: string | undefined,
  setNotice: (notice?: Notice) => void,
  onRecovered?: (resourceId: string) => void,
) {
  return (id: string, action?: WriteOptions['onSuccess'], resourceId?: string) => {
    setNotice({ id, result: { status: 'written' } })
    void refreshBusiness(scope, resource)
    if (receiptId) {
      finishBusinessReceipt(receiptId, () => {
        if (action) {
          action(resourceId)
        } else if (resourceId) {
          onRecovered?.(resourceId)
        }
      })
    }
  }
}

async function handleFailedConflict(
  result: OperationRecovery,
  resource: BusinessResource,
  setConflict: (value: boolean) => void,
  onConflict?: WriteOptions['onConflict'],
) {
  if (
    result.status === 'failed' &&
    (result.operation.error.code === 'version_conflict' ||
      refreshOnInvalidTransition(resource, result.operation.error.code))
  ) {
    setConflict(true)
    await onConflict?.()
  }
}

function receiptNotice(receipt: PendingReceipt): Notice {
  const { id, reason, retryAfter } = receipt
  if (reason === 'processing') {
    return { id, result: { status: 'processing', operation_id: id } }
  }
  if (reason === 'rate_limited') {
    return { id, result: { status: 'rate_limited', operation_id: id, retryAfter } }
  }
  return { id, result: { status: 'unavailable', operation_id: id, reason } }
}

function useReceiptQuery(
  resource: BusinessResource,
  notice: Notice | undefined,
  receiptId: string | undefined,
  successAction: WriteOptions['onSuccess'] | undefined,
  conflictAction: WriteOptions['onConflict'] | undefined,
  setConflict: (conflict: boolean) => void,
  completed: (id: string, action?: WriteOptions['onSuccess'], resourceId?: string) => void,
  setNotice: (notice?: Notice) => void,
  feedback: ReturnType<typeof useFeedback>,
) {
  const begin = useOperationScope(resource === 'workspace')
  const { handleError } = useOrgAccess()
  function query() {
    if (!notice || !receiptId) {
      return
    }
    void feedback.run(async () => {
      const scopeTask = begin()
      try {
        const result = await recoverOperation(notice.id, readScopedOperation(scopeTask), {
          signal: scopeTask.signal,
        })
        scopeTask.check()
        if (result.status === 'completed') {
          // 删除回执可能在用户打开另一条记录后恢复。使用当前页面的恢复处理。
          completed(
            notice.id,
            resource === 'file-delete' || resource === 'dictionary-delete'
              ? undefined
              : successAction,
            result.operation.resource_id,
          )
        } else if (result.status === 'failed') {
          useBusinessReceipts.getState().remove(receiptId)
          setNotice({ id: notice.id, result })
          await handleFailedConflict(result, resource, setConflict, conflictAction)
        } else {
          useBusinessReceipts.getState().put(receiptId, pendingReceipt(notice.id, result))
        }
      } catch (error) {
        if (!scopeTask.signal.aborted) {
          await handleError(error)
          throw error
        }
      } finally {
        scopeTask.end()
      }
    })
  }
  return query
}

/** 保留原操作 ID。结果不明时只查询回执，冲突后刷新记录并等待用户确认。 */
export function useBusinessWrite(
  scope: BusinessWriteScope,
  resource: BusinessResource,
  onRecovered?: (resourceId: string) => void,
) {
  const feedback = useFeedback()
  const { handleError } = useOrgAccess()
  const begin = useOperationScope(resource === 'workspace')
  const session = useKeylo((state) => state.session)
  const receiptId = receiptKey(session, scope, resource)
  const pending = useBusinessReceipts((state) =>
    receiptId ? state.receipts[receiptId] : undefined,
  )
  const [localNotice, setLocalNotice] = useState<{ owner: string; notice: Notice }>()
  const setNotice = (next?: Notice) =>
    setLocalNotice(
      next ? { owner: receiptOwner(useKeylo.getState().session), notice: next } : undefined,
    )
  const notice = receiptId
    ? ((localNotice?.owner === receiptOwner(session) ? localNotice.notice : undefined) ??
      (pending ? receiptNotice(pending) : undefined))
    : undefined
  const [conflict, setConflict] = useState(false)
  const [verifying, setVerifying] = useState(false)
  const [successAction, setSuccessAction] = useState<WriteOptions['onSuccess']>()
  const [conflictAction, setConflictAction] = useState<WriteOptions['onConflict']>()
  const completed = businessCompletion(scope, resource, receiptId, setNotice, onRecovered)
  const handleWriteError = (error: unknown) =>
    handleBusinessWriteError(resource, error, handleError)
  function submit<T>(write: (id: string, proof?: string) => Promise<T>, options: WriteOptions) {
    if (!receiptId || pending) {
      return
    }
    void feedback.run(async () => {
      const scopeTask = begin()
      const id = createOperationId()
      setConflict(false)
      setNotice(undefined)
      setSuccessAction(() => options.onSuccess)
      setConflictAction(() => options.onConflict)
      try {
        scopeTask.check()
        useBusinessReceipts.getState().put(receiptId, pendingReceipt(id))
        const result = await executeOperation(
          id,
          async () => {
            if (scope.type === 'inbox' || (scope.type === 'personal' && resource === 'workspace')) {
              scopeTask.check()
              const result = await write(id)
              scopeTask.check()
              return result
            }
            return scopedProtectedWrite(
              scopeTask,
              (proof) => write(id, proof),
              () => {
                setVerifying(true)
                options.onVerification()
              },
            )
          },
          protectedReceiptRead(readScopedOperation(scopeTask)),
          { signal: scopeTask.signal },
        )
        scopeTask.check()
        if (result.status === 'written' || result.status === 'completed') {
          completed(
            id,
            options.onSuccess,
            result.status === 'completed' ? result.operation.resource_id : undefined,
          )
        } else if (result.status === 'failed') {
          useBusinessReceipts.getState().remove(receiptId)
          setNotice({ id, result })
          await handleFailedConflict(result, resource, setConflict, options.onConflict)
        } else {
          useBusinessReceipts.getState().put(receiptId, pendingReceipt(id, result))
        }
      } catch (error) {
        if (scopeTask.signal.aborted) {
          return
        }
        await writeFailure(error, receiptId, resource, options, handleWriteError, setConflict)
      } finally {
        setVerifying(false)
        scopeTask.end()
      }
    })
  }
  const query = useReceiptQuery(
    resource,
    notice,
    receiptId,
    successAction,
    conflictAction,
    setConflict,
    completed,
    setNotice,
    feedback,
  )
  return {
    submit,
    query,
    notice,
    conflict,
    feedback,
    verifying,
    blocked: Boolean(pending),
    scope,
    resource,
    refresh: () => refreshBusiness(scope, resource),
    clear: () => {
      setConflict(false)
      setNotice(undefined)
      feedback.clear()
    },
  }
}

function businessErrorHint(error: unknown) {
  return error instanceof KeyloError ? businessCodeHint(error.code) : undefined
}

function businessCodeHint(code: string) {
  switch (code) {
    case 'dictionary_exists':
      return m.business_dictionary_exists()
    case 'duplicate_code':
      return m.keylo_dictionary_duplicate_code()
    case 'dictionary_enabled':
      return m.keylo_dictionary_delete_disabled()
    case 'dictionary_in_use':
      return m.keylo_dictionary_in_use()
    case 'file_in_use':
      return m.keylo_transfer_file_in_use()
    case 'override_disabled':
      return m.business_override_disabled()
    case 'invalid_transition':
      return m.business_invalid_transition()
    case 'announcement_expired':
      return m.business_announcement_expired()
    case 'idempotency_conflict':
      return m.keylo_error_idempotency()
    default:
      return undefined
  }
}

function departmentErrorMessage(code?: string) {
  switch (code) {
    case 'conflict':
      return m.keylo_department_conflict()
    case 'invalid_transition':
      return m.keylo_department_transition()
    default:
      return undefined
  }
}

function CopyReceiptId({ id }: { id: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <Button
      type="button"
      variant="outline"
      onClick={() => {
        void navigator.clipboard
          .writeText(id)
          .then(() => setCopied(true))
          .catch(() => setCopied(false))
      }}
    >
      {copied ? m.keylo_operation_copied() : m.keylo_operation_copy()}
    </Button>
  )
}

export function BusinessWriteNotice({ writer }: { writer: ReturnType<typeof useBusinessWrite> }) {
  const { notice, conflict, feedback } = writer
  const compact =
    (writer.resource === 'departments' || writer.resource === 'inbox') &&
    notice?.result.status === 'written'
  const session = useKeylo((state) => state.session)
  const auditAllowed =
    writer.scope.type === 'personal' || writer.scope.type === 'inbox'
      ? false
      : writer.scope.type === 'platform'
        ? session?.platform_permissions.includes('platform.audit.read')
        : session?.active_organization_id === writer.scope.organizationId &&
          session.permissions.includes('organization.audit.read')
  const accountError =
    writer.resource === 'accounts' && feedback.error instanceof KeyloError
      ? feedback.error.code
      : undefined
  const roleConflict =
    writer.resource === 'role-edit' &&
    ((feedback.error instanceof KeyloError && feedback.error.code === 'role_name_conflict') ||
      (notice?.result.status === 'failed' &&
        notice.result.operation.error.code === 'role_name_conflict'))
  const departmentMessage =
    writer.resource === 'departments' && feedback.error instanceof KeyloError
      ? departmentErrorMessage(feedback.error.code)
      : undefined
  const departmentReceiptMessage =
    writer.resource === 'departments' && notice?.result.status === 'failed'
      ? departmentErrorMessage(notice.result.operation.error.code)
      : undefined
  const dictionaryReceiptMessage =
    writer.resource === 'dictionary-delete' && notice?.result.status === 'failed'
      ? businessCodeHint(notice.result.operation.error.code)
      : undefined
  const hint =
    accountError === 'invalid_transition' || departmentMessage
      ? undefined
      : businessErrorHint(feedback.error)
  const message =
    departmentMessage ??
    (accountError === 'last_admin'
      ? m.keylo_platform_accounts_last_admin()
      : accountError === 'invalid_transition'
        ? m.keylo_platform_accounts_invalid_transition()
        : undefined)
  return (
    <>
      {conflict && <p role="alert">{m.business_conflict()}</p>}
      {hint && <p role="alert">{hint}</p>}
      <ErrorNotice
        error={feedback.error}
        seconds={feedback.seconds}
        message={roleConflict ? '' : message}
      />
      {notice && (
        <section
          className={
            compact
              ? 'bg-card flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border p-2'
              : 'bg-card grid min-w-0 gap-2 rounded-xl border p-4'
          }
        >
          <p role={notice.result.status === 'written' ? 'status' : 'alert'}>
            {departmentReceiptMessage ??
              dictionaryReceiptMessage ??
              (notice.result.status === 'written'
                ? m.business_saved()
                : notice.result.status === 'unavailable' && notice.result.reason === 'expired'
                  ? m.keylo_operation_expired()
                  : notice.result.status === 'failed'
                    ? m.keylo_operation_failed()
                    : m.keylo_operation_unknown())}
          </p>
          <p className={compact ? 'max-w-full min-w-0 text-sm break-all' : 'text-sm break-all'}>
            {m.keylo_operation_id()} · {notice.id}
          </p>
          <CopyReceiptId id={notice.id} />
          {notice.result.status === 'unavailable' && notice.result.reason === 'expired' && (
            <Button type="button" variant="outline" onClick={() => void writer.refresh()}>
              {m.keylo_data_refresh()}
            </Button>
          )}
          {writer.blocked && (
            <div className="flex flex-wrap gap-2">
              {auditAllowed && (
                <Button
                  nativeButton={false}
                  variant="outline"
                  render={
                    <PageLink
                      href={`${writer.scope.type === 'platform' ? '/platform/audit' : '/organization/audit'}?operation_id=${encodeURIComponent(notice.id)}`}
                    />
                  }
                >
                  {m.keylo_operation_audit()}
                </Button>
              )}
            </div>
          )}
          {notice.result.status !== 'written' && notice.result.status !== 'failed' && (
            <Button type="button" variant="outline" disabled={feedback.busy} onClick={writer.query}>
              {m.keylo_operation_query()}
            </Button>
          )}
        </section>
      )}
    </>
  )
}
