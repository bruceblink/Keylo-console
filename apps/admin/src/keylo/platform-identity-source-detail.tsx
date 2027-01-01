import { DetailDrawerShell } from '@/components/shells/detail-drawer-shell'
import { Button } from '@/components/ui/button'
import { m } from '@/paraglide/messages.js'
import { skipToken, useQuery } from '@tanstack/react-query'
import { Pencil, RefreshCw } from 'lucide-react'
import { useRef, useState } from 'react'

import { BusinessWriteNotice, type useBusinessWrite } from './business-write'
import { KeyloError, keyloClient } from './client'
import { ErrorNotice, useRetrySeconds } from './feedback'
import { ListStatus } from './list-panel'
import { useOrgAccess } from './org-access'
import type {
  PlatformIdentitySource,
  PlatformIdentitySourceDetail,
} from './platform-identity-source-contracts'
import { IdentitySourceForm } from './platform-identity-source-form'
import { identitySourceTypeLabels } from './platform-identity-source-labels'
import { useKeylo } from './store'

type Writer = ReturnType<typeof useBusinessWrite>

function StatusActions({
  source,
  etag,
  writer,
  refresh,
  onSubmitTarget,
}: {
  source: PlatformIdentitySource
  etag: string
  writer: Writer
  refresh: () => Promise<unknown>
  onSubmitTarget: (id: string) => void
}) {
  const session = useKeylo((state) => state.session)
  const [confirm, setConfirm] = useState<boolean>()
  const trigger = useRef<HTMLButtonElement>(null)
  const cancel = useRef<HTMLButtonElement>(null)
  const allowed =
    session?.platform_permissions.includes('platform.identity_sources.read') &&
    session.platform_permissions.includes('platform.identity_sources.write')
  if (!allowed) {
    return null
  }
  const next = !source.active
  function submit() {
    if (confirm === undefined || confirm !== next || writer.blocked || writer.feedback.busy) {
      return
    }
    const active = confirm
    setConfirm(undefined)
    onSubmitTarget(source.id)
    writer.submit(
      (operationId, proof) =>
        keyloClient.replacePlatformIdentitySourceStatus(
          source.id,
          { active },
          etag,
          operationId,
          proof,
        ),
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
  if (confirm === undefined) {
    return (
      <Button
        ref={trigger}
        type="button"
        variant={next ? 'outline' : 'destructive'}
        disabled={writer.feedback.busy || writer.blocked}
        onClick={() => {
          writer.clear()
          setConfirm(next)
          requestAnimationFrame(() => cancel.current?.focus())
        }}
      >
        {next ? m.keylo_identity_sources_enable() : m.keylo_identity_sources_disable()}
      </Button>
    )
  }
  return (
    <section className="border-border grid gap-3 rounded-xl border p-4">
      <p className="font-medium wrap-anywhere">
        {confirm
          ? m.keylo_identity_sources_enable_target({ name: source.name })
          : m.keylo_identity_sources_disable_target({ name: source.name })}
      </p>
      {(confirm || source.source_type === 'oidc_upstream') && (
        <p className="text-muted-foreground text-sm">
          {confirm
            ? m.keylo_identity_sources_enable_effect()
            : m.keylo_identity_sources_disable_effect()}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant={confirm ? 'default' : 'destructive'}
          disabled={writer.feedback.busy || writer.blocked}
          onClick={submit}
        >
          {confirm
            ? m.keylo_identity_sources_confirm_enable()
            : m.keylo_identity_sources_confirm_disable()}
        </Button>
        <Button
          ref={cancel}
          type="button"
          variant="outline"
          onClick={() => {
            setConfirm(undefined)
            requestAnimationFrame(() => trigger.current?.focus())
          }}
        >
          {m.keylo_cancel()}
        </Button>
      </div>
    </section>
  )
}

function IdentitySourceFacts({ source }: { source: PlatformIdentitySourceDetail }) {
  return (
    <dl className="grid gap-3 text-sm">
      <div>
        <dt>{m.keylo_identity_sources_name()}</dt>
        <dd className="font-medium wrap-anywhere">{source.name}</dd>
      </div>
      <div>
        <dt>{m.keylo_profile_display_name()}</dt>
        <dd className="wrap-anywhere">{source.display_name || '—'}</dd>
      </div>
      <div>
        <dt>{m.keylo_identity_sources_type()}</dt>
        <dd>{identitySourceTypeLabels[source.source_type]()}</dd>
      </div>
      <div>
        <dt>{m.keylo_member_status()}</dt>
        <dd>
          <ListStatus tone={source.active ? 'success' : 'neutral'}>
            {source.active ? m.keylo_profile_enabled() : m.keylo_member_disabled()}
          </ListStatus>
        </dd>
      </div>
      <div>
        <dt>ID</dt>
        <dd className="font-mono wrap-anywhere tabular-nums">{source.id}</dd>
      </div>
      {source.connection && (
        <>
          <div>
            <dt>{m.keylo_identity_sources_issuer()}</dt>
            <dd className="wrap-anywhere">{source.connection.issuer}</dd>
          </div>
          <div>
            <dt>{m.keylo_oidc_client_id()}</dt>
            <dd className="wrap-anywhere">{source.connection.client_id}</dd>
          </div>
          <div>
            <dt>{m.keylo_identity_sources_redirect()}</dt>
            <dd className="wrap-anywhere">{source.connection.redirect_uri}</dd>
          </div>
          <div>
            <dt>{m.keylo_identity_sources_secret()}</dt>
            <dd>
              {source.connection.credential_configured
                ? m.keylo_identity_sources_secret_configured()
                : m.keylo_identity_sources_secret_missing()}
            </dd>
          </div>
        </>
      )}
      {source.source_type === 'oidc_upstream' && !source.connection && (
        <p role="status" className="text-muted-foreground">
          {m.keylo_identity_sources_connection_unavailable()}
        </p>
      )}
    </dl>
  )
}

/** 详情只在打开后读取。冲突时重新读取版本并要求再次确认。 */
function useIdentitySourceDetail(id: string | undefined, onRefreshList: () => void) {
  const { handleError } = useOrgAccess()
  const version = useKeylo((state) => state.scopeVersion)
  const query = useQuery({
    queryKey: ['keylo', 'platform', 'identity-sources', version, 'detail', id],
    queryFn: id
      ? async ({ signal }) => {
          try {
            return await keyloClient.getPlatformIdentitySource(id, signal)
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
  async function refresh() {
    const result = await query.refetch()
    if (result.isSuccess) {
      onRefreshList()
    }
  }
  return { query, seconds, unavailable, refresh }
}

export function PlatformIdentitySourceDrawer({
  id,
  onClose,
  writer,
  operationTarget,
  onSubmitTarget,
  onRefreshList,
  updateWriter,
  editing,
  onEdit,
  onCloseEdit,
  onSaved,
}: {
  id?: string
  onClose: () => void
  writer: Writer
  operationTarget?: string
  onSubmitTarget: (id: string) => void
  onRefreshList: () => void
  updateWriter: Writer
  editing: boolean
  onEdit: () => void
  onCloseEdit: () => void
  onSaved: (id: string) => void
}) {
  const { query, seconds, unavailable, refresh } = useIdentitySourceDetail(id, onRefreshList)
  const session = useKeylo((state) => state.session)
  const writable =
    session?.platform_permissions.includes('platform.identity_sources.read') &&
    session.platform_permissions.includes('platform.identity_sources.write')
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
      title={m.keylo_identity_sources_detail()}
      description={m.keylo_identity_sources_description()}
      footer={
        <Button
          variant="outline"
          disabled={query.isFetching || Boolean(seconds)}
          onClick={() => {
            if (unavailable) {
              onRefreshList()
              onClose()
            } else {
              void refresh()
            }
          }}
        >
          <RefreshCw aria-hidden="true" />
          {unavailable
            ? m.keylo_platform_accounts_refresh_list()
            : m.keylo_platform_accounts_refresh_detail()}
        </Button>
      }
    >
      <div className="grid gap-4">
        {(operationTarget === id || writer.blocked) && <BusinessWriteNotice writer={writer} />}
        {query.isPending ? (
          <p role="status">{m.keylo_loading()}</p>
        ) : unavailable ? (
          <p role="status">{m.keylo_identity_sources_unavailable()}</p>
        ) : query.isError ? (
          <ErrorNotice error={query.error} seconds={seconds} />
        ) : (
          <>
            <IdentitySourceFacts source={query.data.data} />
            {writable && (
              <Button
                type="button"
                variant="outline"
                className="justify-self-start pointer-coarse:h-11"
                disabled={updateWriter.blocked || updateWriter.feedback.busy || query.isFetching}
                onClick={() => {
                  updateWriter.clear()
                  onEdit()
                }}
              >
                <Pencil aria-hidden="true" />
                {m.keylo_identity_sources_edit()}
              </Button>
            )}
            {(updateWriter.blocked || updateWriter.notice || updateWriter.feedback.error) && (
              <BusinessWriteNotice writer={updateWriter} />
            )}
            <StatusActions
              key={`${id}:${query.data.etag}`}
              source={query.data.data}
              etag={query.data.etag}
              writer={writer}
              refresh={refresh}
              onSubmitTarget={onSubmitTarget}
            />
          </>
        )}
      </div>
      {editing && writable && query.isSuccess && (
        <IdentitySourceForm
          writer={updateWriter}
          source={query.data.data}
          etag={query.data.etag}
          onClose={onCloseEdit}
          onSaved={onSaved}
          onConflict={async () => {
            onCloseEdit()
            await refresh()
          }}
        />
      )}
    </DetailDrawerShell>
  )
}
