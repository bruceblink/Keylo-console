import { DetailDrawerShell } from '@/components/shells/detail-drawer-shell'
import { Button } from '@/components/ui/button'
import { formatDateTime } from '@/lib/format-date'
import { m } from '@/paraglide/messages.js'
import { skipToken, useQuery } from '@tanstack/react-query'
import { RefreshCw } from 'lucide-react'
import { useRef, useState } from 'react'

import { BusinessWriteNotice, type useBusinessWrite } from './business-write'
import { KeyloError, keyloClient } from './client'
import { ErrorNotice, useRetrySeconds } from './feedback'
import { ListStatus } from './list-panel'
import { useOrgAccess } from './org-access'
import {
  type PlatformCertificate,
  type PlatformCertificateRevocation,
} from './platform-certificate-contracts'
import { certificateStatusLabels } from './platform-certificate-labels'
import { CertificateRevocationForm } from './platform-certificate-revocation-form'
import { useKeylo } from './store'

type Writer = ReturnType<typeof useBusinessWrite>

function CertificateFacts({ certificate }: { certificate: PlatformCertificate }) {
  return (
    <dl className="grid gap-3 text-sm">
      <div>
        <dt>ID</dt>
        <dd className="font-mono wrap-anywhere tabular-nums">{certificate.id}</dd>
      </div>
      <div>
        <dt>{m.keylo_certificates_serial()}</dt>
        <dd className="wrap-anywhere">{certificate.serial_number}</dd>
      </div>
      <div>
        <dt>{m.keylo_certificates_subject()}</dt>
        <dd className="wrap-anywhere">{certificate.subject || '—'}</dd>
      </div>
      <div>
        <dt>{m.keylo_certificates_domain()}</dt>
        <dd className="wrap-anywhere">{certificate.trust_domain}</dd>
      </div>
      <div>
        <dt>{m.keylo_member_status()}</dt>
        <dd>
          <ListStatus tone={certificate.status === 'revoked' ? 'destructive' : 'neutral'}>
            {certificateStatusLabels[certificate.status]()}
          </ListStatus>
        </dd>
      </div>
      <div>
        <dt>{m.keylo_certificates_validity()}</dt>
        <dd className="tabular-nums">
          <time dateTime={certificate.not_before}>
            {formatDateTime(certificate.not_before, 'UTC')}
          </time>
          {' – '}
          <time dateTime={certificate.not_after}>
            {formatDateTime(certificate.not_after, 'UTC')}
          </time>
        </dd>
      </div>
    </dl>
  )
}

function RevocationActions({
  certificate,
  etag,
  writer,
  refresh,
  onSubmitTarget,
}: {
  certificate: PlatformCertificate
  etag: string
  writer: Writer
  refresh: () => Promise<unknown>
  onSubmitTarget: (id: string) => void
}) {
  const session = useKeylo((state) => state.session)
  const [confirm, setConfirm] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const cancel = useRef<HTMLButtonElement>(null)
  const allowed =
    session?.platform_permissions.includes('platform.private_ca.certificates.read') &&
    session.platform_permissions.includes('platform.private_ca.certificates.write')
  if (!allowed || certificate.status !== 'issued') {
    return null
  }
  function submit(input: PlatformCertificateRevocation) {
    if (writer.blocked || writer.feedback.busy) {
      return
    }
    setConfirm(false)
    onSubmitTarget(certificate.id)
    writer.submit(
      (operationId, proof) =>
        keyloClient.revokePlatformCertificate(certificate.id, input, etag, operationId, proof),
      {
        onSuccess: () => undefined,
        onVerification: () => undefined,
        onConflict: async () => {
          await refresh()
        },
      },
    )
  }
  if (confirm) {
    return (
      <CertificateRevocationForm
        certificateId={certificate.id}
        cancelRef={cancel}
        busy={writer.feedback.busy || writer.blocked}
        onSubmit={submit}
        onCancel={() => {
          setConfirm(false)
          requestAnimationFrame(() => trigger.current?.focus())
        }}
      />
    )
  }
  return (
    <Button
      ref={trigger}
      type="button"
      variant="destructive"
      disabled={writer.feedback.busy || writer.blocked}
      onClick={() => {
        writer.clear()
        setConfirm(true)
        requestAnimationFrame(() => cancel.current?.focus())
      }}
    >
      {m.keylo_certificates_revoke()}
    </Button>
  )
}

/** 证书详情只在打开时读取。版本冲突后重新读取并等待确认。 */
export function PlatformCertificateDrawer({
  id,
  onClose,
  writer,
  operationTarget,
  onSubmitTarget,
  onRefreshList,
}: {
  id?: string
  onClose: () => void
  writer: Writer
  operationTarget?: string
  onSubmitTarget: (id: string) => void
  onRefreshList: () => void
}) {
  const { handleError } = useOrgAccess()
  const version = useKeylo((state) => state.scopeVersion)
  const query = useQuery({
    queryKey: ['keylo', 'platform', 'certificates', version, 'detail', id],
    queryFn: id
      ? async ({ signal }) => {
          try {
            return await keyloClient.getPlatformCertificate(id, signal)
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
      title={m.keylo_certificates_detail()}
      description={m.keylo_certificates_description()}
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
          <p role="status">{m.keylo_certificates_unavailable()}</p>
        ) : query.isError ? (
          <ErrorNotice error={query.error} seconds={seconds} />
        ) : (
          <>
            <CertificateFacts certificate={query.data.data} />
            <RevocationActions
              key={`${id}:${query.data.etag}`}
              certificate={query.data.data}
              etag={query.data.etag}
              writer={writer}
              refresh={refresh}
              onSubmitTarget={onSubmitTarget}
            />
          </>
        )}
      </div>
    </DetailDrawerShell>
  )
}
