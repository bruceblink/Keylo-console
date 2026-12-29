import { m } from '@/paraglide/messages.js'

import type { useBusinessWrite } from './business-write'
import { keyloClient } from './client'
import { ListStatus } from './list-panel'
import type { PlatformCertificateProfileDetail } from './platform-certificate-profile-contracts'
import {
  certificateProfileStatusLabels,
  certificateProfileTypeLabels,
} from './platform-certificate-profile-labels'
import { PlatformChangeConfirmation } from './platform-change-confirmation'
import { PlatformChangeDrawer } from './platform-change-drawer'
import { useKeylo } from './store'

type Writer = ReturnType<typeof useBusinessWrite>

function ProfileFacts({ profile }: { profile: PlatformCertificateProfileDetail }) {
  return (
    <dl className="grid gap-3 text-sm">
      <div>
        <dt>ID</dt>
        <dd className="font-mono wrap-anywhere">{profile.id}</dd>
      </div>
      <div>
        <dt>{m.keylo_certificate_profiles_name()}</dt>
        <dd className="font-medium wrap-anywhere">{profile.name}</dd>
      </div>
      <div>
        <dt>{m.keylo_certificates_domain()}</dt>
        <dd className="wrap-anywhere">{profile.trust_domain}</dd>
      </div>
      <div>
        <dt>{m.keylo_certificate_profiles_version()}</dt>
        <dd className="tabular-nums">{profile.version}</dd>
      </div>
      <div>
        <dt>{m.keylo_certificate_profiles_type()}</dt>
        <dd>{certificateProfileTypeLabels[profile.profile_type]()}</dd>
      </div>
      <div>
        <dt>{m.keylo_member_status()}</dt>
        <dd>
          <ListStatus tone={profile.status === 'active' ? 'success' : 'neutral'}>
            {certificateProfileStatusLabels[profile.status]()}
          </ListStatus>
        </dd>
      </div>
    </dl>
  )
}

function ActivateAction({
  profile,
  etag,
  writer,
  refresh,
  onSubmitTarget,
}: {
  profile: PlatformCertificateProfileDetail
  etag: string
  writer: Writer
  refresh: () => Promise<void>
  onSubmitTarget: (id: string) => void
}) {
  const session = useKeylo((state) => state.session)
  if (
    !session?.platform_permissions.includes('platform.private_ca.profiles.read') ||
    !session.platform_permissions.includes('platform.private_ca.profiles.write') ||
    profile.status !== 'draft'
  ) {
    return null
  }
  if (!profile.activation_available) {
    return (
      <p role="status" className="text-muted-foreground text-sm">
        {m.keylo_certificate_profiles_parent_unavailable()}
      </p>
    )
  }
  return (
    <PlatformChangeConfirmation
      variant="default"
      title={m.keylo_certificate_profiles_activate_target({
        name: profile.name,
        version: profile.version,
        domain: profile.trust_domain,
      })}
      effect={m.keylo_certificate_profiles_activate_effect()}
      triggerLabel={m.keylo_certificate_profiles_activate()}
      confirmLabel={m.keylo_certificate_profiles_confirm_activate()}
      busy={writer.feedback.busy || writer.blocked}
      onOpen={writer.clear}
      onConfirm={() => {
        if (writer.feedback.busy || writer.blocked) {
          return
        }
        onSubmitTarget(profile.id)
        writer.submit(
          (operationId, proof) =>
            keyloClient.activatePlatformCertificateProfile(
              profile.id,
              { status: 'active' },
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

export function PlatformCertificateProfileDrawer({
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
      resource="certificate-profiles"
      title={m.keylo_certificate_profiles_detail()}
      description={m.keylo_certificate_profiles_description()}
      unavailableText={m.keylo_certificate_profiles_unavailable()}
      read={(target, signal) => keyloClient.getPlatformCertificateProfile(target, signal)}
      writer={writer}
      operationTarget={operationTarget}
      onClose={onClose}
      onRefreshList={onRefreshList}
    >
      {(profile, etag, refresh) => (
        <>
          <ProfileFacts profile={profile} />
          <ActivateAction
            key={`${id}:${etag}`}
            profile={profile}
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
