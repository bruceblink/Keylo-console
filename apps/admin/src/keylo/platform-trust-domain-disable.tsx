import { m } from '@/paraglide/messages.js'

import type { useBusinessWrite } from './business-write'
import { keyloClient } from './client'
import { ListStatus } from './list-panel'
import { PlatformChangeConfirmation } from './platform-change-confirmation'
import { PlatformChangeDrawer } from './platform-change-drawer'
import type { PlatformTrustDomain } from './platform-trust-domain-contracts'
import { trustDomainStatusLabels } from './platform-trust-domain-labels'
import { useKeylo } from './store'

type Writer = ReturnType<typeof useBusinessWrite>

function TrustDomainFacts({ domain }: { domain: PlatformTrustDomain }) {
  return (
    <dl className="grid gap-3 text-sm">
      <div>
        <dt>ID</dt>
        <dd className="font-mono wrap-anywhere tabular-nums">{domain.id}</dd>
      </div>
      <div>
        <dt>{m.keylo_certificates_domain()}</dt>
        <dd className="font-medium wrap-anywhere">{domain.name}</dd>
      </div>
      <div>
        <dt>{m.keylo_member_status()}</dt>
        <dd>
          <ListStatus tone={domain.status === 'active' ? 'success' : 'neutral'}>
            {trustDomainStatusLabels[domain.status]()}
          </ListStatus>
        </dd>
      </div>
    </dl>
  )
}

function DisableAction({
  domain,
  etag,
  writer,
  refresh,
  onSubmitTarget,
}: {
  domain: PlatformTrustDomain
  etag: string
  writer: Writer
  refresh: () => Promise<void>
  onSubmitTarget: (id: string) => void
}) {
  const session = useKeylo((state) => state.session)
  if (
    !session?.platform_permissions.includes('platform.private_ca.trust_domains.read') ||
    !session.platform_permissions.includes('platform.private_ca.trust_domains.write') ||
    domain.status !== 'active'
  ) {
    return null
  }
  return (
    <PlatformChangeConfirmation
      title={m.keylo_trust_domains_disable_target({ name: domain.name })}
      effect={m.keylo_trust_domains_disable_effect()}
      triggerLabel={m.keylo_trust_domains_disable()}
      confirmLabel={m.keylo_trust_domains_confirm_disable()}
      busy={writer.feedback.busy || writer.blocked}
      onOpen={writer.clear}
      onConfirm={() => {
        if (writer.feedback.busy || writer.blocked) {
          return
        }
        onSubmitTarget(domain.id)
        writer.submit(
          (operationId, proof) =>
            keyloClient.disablePlatformTrustDomain(
              domain.id,
              { status: 'disabled' },
              etag,
              operationId,
              proof,
            ),
          { onSuccess: () => undefined, onVerification: () => undefined, onConflict: refresh },
        )
      }}
    />
  )
}

export function PlatformTrustDomainDrawer({
  id,
  writer,
  operationTarget,
  onClose,
  onRefreshList,
  onSubmitTarget,
}: {
  id?: string
  writer: Writer
  operationTarget?: string
  onClose: () => void
  onRefreshList: () => void
  onSubmitTarget: (id: string) => void
}) {
  return (
    <PlatformChangeDrawer
      id={id}
      resource="trust-domains"
      title={m.keylo_trust_domains_detail()}
      description={m.keylo_trust_domains_description()}
      unavailableText={m.keylo_trust_domains_unavailable()}
      read={(target, signal) => keyloClient.getPlatformTrustDomain(target, signal)}
      writer={writer}
      operationTarget={operationTarget}
      onClose={onClose}
      onRefreshList={onRefreshList}
    >
      {(domain, etag, refresh) => (
        <>
          <TrustDomainFacts domain={domain} />
          <DisableAction
            key={`${id}:${etag}`}
            domain={domain}
            etag={etag}
            writer={writer}
            refresh={refresh}
            onSubmitTarget={onSubmitTarget}
          />
        </>
      )}
    </PlatformChangeDrawer>
  )
}
