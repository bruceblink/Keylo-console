import { m } from '@/paraglide/messages.js'

import { type useBusinessWrite } from './business-write'
import { keyloClient } from './client'
import { PlatformChangeConfirmation } from './platform-change-confirmation'
import { PlatformChangeDrawer } from './platform-change-drawer'

type Writer = ReturnType<typeof useBusinessWrite>

/** 先读取当前可恢复版本。确认后仅查询原签发请求的结果。 */
export function PlatformCertificateRenewalRecoveryDrawer({
  id,
  writer,
  onClose,
  onRefreshList,
}: {
  id?: string
  writer: Writer
  onClose: () => void
  onRefreshList: () => void
}) {
  return (
    <PlatformChangeDrawer
      id={id}
      resource="certificate-renewal-recovery"
      title={m.keylo_renewal_recovery_action()}
      description={m.keylo_renewal_recovery_effect()}
      unavailableText={m.keylo_renewal_recovery_unavailable()}
      read={(target, signal) => keyloClient.getPlatformCertificateRenewalRecovery(target, signal)}
      writer={writer}
      operationTarget={id}
      onClose={onClose}
      onRefreshList={onRefreshList}
    >
      {(data, etag, refresh) => (
        <PlatformChangeConfirmation
          key={etag}
          title={m.keylo_renewal_recovery_target({ id: data.certificate_id })}
          effect={m.keylo_renewal_recovery_confirm_effect()}
          triggerLabel={m.keylo_renewal_recovery_action()}
          confirmLabel={m.keylo_renewal_recovery_confirm()}
          variant="default"
          busy={writer.blocked || writer.feedback.busy}
          onOpen={writer.clear}
          onConfirm={() => {
            if (writer.blocked || writer.feedback.busy) {
              return
            }
            writer.submit(
              (operationId, proof) =>
                keyloClient.queuePlatformCertificateRenewalRecovery(
                  data.certificate_id,
                  etag,
                  operationId,
                  proof,
                ),
              {
                onSuccess: () => {
                  onRefreshList()
                  onClose()
                },
                onVerification: () => undefined,
                onConflict: async () => {
                  await refresh()
                  onRefreshList()
                },
              },
            )
          }}
        />
      )}
    </PlatformChangeDrawer>
  )
}
