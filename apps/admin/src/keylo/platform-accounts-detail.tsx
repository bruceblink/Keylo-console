import { DetailDrawerShell } from '@/components/shells/detail-drawer-shell'
import { Button } from '@/components/ui/button'
import { m } from '@/paraglide/messages.js'
import { skipToken, useQuery } from '@tanstack/react-query'
import { RefreshCw } from 'lucide-react'
import { useRef, useState } from 'react'

import { BusinessWriteNotice, type useBusinessWrite } from './business-write'
import { KeyloError, keyloClient } from './client'
import { ErrorNotice, useRetrySeconds } from './feedback'
import { ListStatus } from './list-panel'
import { useOrgAccess } from './org-access'
import type { PlatformAccount } from './platform-account-contracts'
import { useKeylo } from './store'

export function accountClassLabel(value: PlatformAccount['user_class']) {
  return value === 'internal_employee'
    ? m.keylo_platform_accounts_internal()
    : m.keylo_platform_accounts_external()
}

export function AccountStatus({ status }: { status: PlatformAccount['status'] }) {
  return (
    <ListStatus tone={status === 'active' ? 'success' : 'neutral'}>
      {status === 'active'
        ? m.keylo_platform_accounts_active()
        : m.keylo_platform_accounts_disabled()}
    </ListStatus>
  )
}

function AccountFacts({ account }: { account: PlatformAccount }) {
  return (
    <div className="@container min-w-0">
      <dl className="grid gap-4 text-sm @sm:grid-cols-2">
        <div className="grid min-w-0 gap-1.5">
          <dt className="text-muted-foreground">{m.keylo_platform_accounts_name()}</dt>
          <dd className="font-medium wrap-anywhere">{account.name}</dd>
        </div>
        <div className="grid gap-1.5">
          <dt className="text-muted-foreground">{m.keylo_platform_accounts_status()}</dt>
          <dd>
            <AccountStatus status={account.status} />
          </dd>
        </div>
        <div className="grid gap-1.5">
          <dt className="text-muted-foreground">{m.keylo_platform_accounts_class()}</dt>
          <dd>{accountClassLabel(account.user_class)}</dd>
        </div>
        <div className="grid min-w-0 gap-1.5 @sm:col-span-2">
          <dt className="text-muted-foreground">{m.keylo_platform_accounts_id()}</dt>
          <dd className="font-mono text-xs wrap-anywhere tabular-nums">{account.id}</dd>
        </div>
      </dl>
    </div>
  )
}

type AccountWriter = ReturnType<typeof useBusinessWrite>
type AccountStatusValue = PlatformAccount['status']

function AccountStatusActions({
  account,
  etag,
  writer,
  refresh,
  onSubmitTarget,
  requestedStatus,
  onConsumeStatus,
}: {
  account: PlatformAccount
  etag: string
  writer: AccountWriter
  refresh: () => Promise<unknown>
  onSubmitTarget: (id: string) => void
  requestedStatus?: AccountStatusValue
  onConsumeStatus: () => void
}) {
  const session = useKeylo((state) => state.session)
  const next = account.status === 'active' ? 'disabled' : 'active'
  const [confirm, setConfirm] = useState<AccountStatusValue | undefined>(
    requestedStatus === next ? requestedStatus : undefined,
  )
  const trigger = useRef<HTMLButtonElement>(null)
  const cancel = useRef<HTMLButtonElement>(null)
  const allowed =
    session?.platform_permissions.includes('platform.accounts.read') &&
    session.platform_permissions.includes('platform.accounts.write')
  if (!allowed || (account.id === session?.user.id && account.status === 'active')) {
    return null
  }
  function submit() {
    if (!confirm || confirm !== next || writer.blocked || writer.feedback.busy) {
      return
    }
    const status = confirm
    setConfirm(undefined)
    onConsumeStatus()
    onSubmitTarget(account.id)
    writer.submit(
      (operationId, proof) =>
        keyloClient.replacePlatformAccountStatus(account.id, { status }, etag, operationId, proof),
      {
        onSuccess: () => setConfirm(undefined),
        onVerification: () => setConfirm(undefined),
        onConflict: async () => {
          setConfirm(undefined)
          await refresh()
        },
      },
    )
  }
  return confirm ? (
    <section className="border-border grid gap-3 rounded-xl border p-4">
      <p className="font-medium wrap-anywhere">
        {confirm === 'disabled'
          ? m.keylo_platform_accounts_confirm_disable_target({ name: account.name })
          : m.keylo_platform_accounts_confirm_enable_target({ name: account.name })}
      </p>
      {confirm === 'disabled' && (
        <p className="text-muted-foreground text-sm">
          {m.keylo_platform_accounts_disable_effect()}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant={confirm === 'disabled' ? 'destructive' : 'default'}
          className="h-9 pointer-coarse:h-11"
          disabled={writer.feedback.busy || writer.blocked}
          onClick={submit}
        >
          {confirm === 'disabled'
            ? m.keylo_platform_accounts_confirm_disable()
            : m.keylo_platform_accounts_confirm_enable()}
        </Button>
        <Button
          ref={cancel}
          type="button"
          variant="outline"
          className="h-9 pointer-coarse:h-11"
          onClick={() => {
            setConfirm(undefined)
            onConsumeStatus()
            requestAnimationFrame(() => trigger.current?.focus())
          }}
        >
          {m.keylo_cancel()}
        </Button>
      </div>
    </section>
  ) : (
    <Button
      ref={trigger}
      type="button"
      variant={next === 'disabled' ? 'destructive' : 'outline'}
      className="h-9 pointer-coarse:h-11"
      disabled={writer.feedback.busy || writer.blocked}
      onClick={() => {
        writer.clear()
        onConsumeStatus()
        setConfirm(next)
        requestAnimationFrame(() => cancel.current?.focus())
      }}
    >
      {next === 'disabled'
        ? m.keylo_platform_accounts_disable()
        : m.keylo_platform_accounts_enable()}
    </Button>
  )
}

function AccountDrawerNotice({
  writer,
  id,
  target,
}: {
  writer: AccountWriter
  id: string
  target?: string
}) {
  if (target !== id && !writer.blocked) {
    return null
  }
  return (
    <>
      {target !== id && (
        <p role="status" className="text-muted-foreground text-sm">
          {m.keylo_platform_accounts_other_operation()}
        </p>
      )}
      <BusinessWriteNotice writer={writer} />
    </>
  )
}

function AccountDrawerFooter({
  unavailable,
  disabled,
  onRefreshList,
  onClose,
  onRefreshDetail,
}: {
  unavailable: boolean
  disabled: boolean
  onRefreshList: () => void
  onClose: () => void
  onRefreshDetail: () => void
}) {
  return (
    <div className="flex flex-wrap justify-end gap-2">
      {unavailable ? (
        <Button
          variant="outline"
          className="h-9 pointer-coarse:h-11"
          onClick={() => {
            onRefreshList()
            onClose()
          }}
        >
          <RefreshCw aria-hidden="true" />
          {m.keylo_platform_accounts_refresh_list()}
        </Button>
      ) : (
        <Button
          variant="outline"
          className="h-9 pointer-coarse:h-11"
          disabled={disabled}
          onClick={onRefreshDetail}
        >
          <RefreshCw aria-hidden="true" />
          {m.keylo_platform_accounts_refresh_detail()}
        </Button>
      )}
    </div>
  )
}

/** 只在打开详情时读取账号。权限变化后由会话处理器关闭页面。 */
export function PlatformAccountDrawer({
  id,
  onClose,
  onRefreshList,
  writer,
  operationTarget,
  onSubmitTarget,
  requestedStatus,
  onConsumeStatus,
}: {
  id?: string
  onClose: () => void
  onRefreshList: () => void
  writer: AccountWriter
  operationTarget?: string
  onSubmitTarget: (id: string) => void
  requestedStatus?: PlatformAccount['status']
  onConsumeStatus: () => void
}) {
  const { handleError } = useOrgAccess()
  const version = useKeylo((state) => state.scopeVersion)
  const query = useQuery({
    queryKey: ['keylo', 'platform', 'accounts', version, 'detail', id],
    queryFn: id
      ? async ({ signal }) => {
          try {
            return await keyloClient.getPlatformAccount(id, signal)
          } catch (error) {
            if (!signal.aborted) {
              await handleError(error)
            }
            throw error
          }
        }
      : skipToken,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })
  const seconds = useRetrySeconds(query.error, query.errorUpdatedAt)
  const unavailable = query.error instanceof KeyloError && query.error.status === 404

  async function refreshDetail() {
    const result = await query.refetch()
    if (result.isSuccess) {
      onRefreshList()
    }
  }

  if (!id) {
    return null
  }
  return (
    <DetailDrawerShell
      open={!writer.verifying}
      onOpenChange={(open) => {
        if (!open && !writer.feedback.busy) {
          onClose()
        }
      }}
      title={m.keylo_platform_accounts_detail()}
      description={m.keylo_platform_accounts_description()}
      footer={
        <AccountDrawerFooter
          unavailable={unavailable}
          disabled={query.isFetching || Boolean(seconds)}
          onRefreshList={onRefreshList}
          onClose={onClose}
          onRefreshDetail={() => {
            onConsumeStatus()
            void refreshDetail()
          }}
        />
      }
    >
      <div className="grid gap-4">
        <AccountDrawerNotice writer={writer} id={id} target={operationTarget} />
        {query.isPending ? (
          <p role="status" className="text-muted-foreground text-sm">
            {m.keylo_loading()}
          </p>
        ) : unavailable ? (
          <p role="status" className="text-muted-foreground text-sm">
            {m.keylo_platform_accounts_unavailable()}
          </p>
        ) : query.isError ? (
          <ErrorNotice error={query.error} seconds={seconds} />
        ) : (
          <>
            <AccountFacts account={query.data.data} />
            <AccountStatusActions
              key={`${id}:${query.data.etag}`}
              account={query.data.data}
              etag={query.data.etag}
              writer={writer}
              refresh={refreshDetail}
              onSubmitTarget={onSubmitTarget}
              requestedStatus={requestedStatus}
              onConsumeStatus={onConsumeStatus}
            />
          </>
        )}
      </div>
    </DetailDrawerShell>
  )
}
