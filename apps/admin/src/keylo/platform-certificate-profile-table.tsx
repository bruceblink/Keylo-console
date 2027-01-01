import { Button } from '@/components/ui/button'
import { m } from '@/paraglide/messages.js'
import { Eye } from 'lucide-react'

import {
  ListBody,
  ListCell,
  ListHead,
  ListHeader,
  ListRow,
  ListStatus,
  ListTable,
} from './list-panel'
import type { PlatformCertificateProfile } from './platform-certificate-profile-contracts'
import {
  certificateProfileStatusLabels,
  certificateProfileTypeLabels,
} from './platform-certificate-profile-labels'

export function CertificateProfileTable({
  items,
  onDetail,
}: {
  items: PlatformCertificateProfile[]
  onDetail?: (id: string, trigger: HTMLButtonElement) => void
}) {
  return (
    <ListTable label={m.keylo_certificate_profiles_page()}>
      <ListHeader>
        <ListRow>
          <ListHead scope="col">{m.keylo_certificate_profiles_name()}</ListHead>
          <ListHead scope="col">{m.keylo_certificates_domain()}</ListHead>
          <ListHead scope="col">{m.keylo_certificate_profiles_version()}</ListHead>
          <ListHead scope="col">{m.keylo_certificate_profiles_type()}</ListHead>
          <ListHead scope="col">{m.keylo_member_status()}</ListHead>
          {onDetail && (
            <ListHead scope="col" className="text-end">
              {m.business_details()}
            </ListHead>
          )}
        </ListRow>
      </ListHeader>
      <ListBody>
        {items.map((item) => (
          <ListRow key={item.id}>
            <ListCell className="font-medium wrap-anywhere whitespace-normal">{item.name}</ListCell>
            <ListCell className="wrap-anywhere whitespace-normal">{item.trust_domain}</ListCell>
            <ListCell className="tabular-nums">{item.version}</ListCell>
            <ListCell>{certificateProfileTypeLabels[item.profile_type]()}</ListCell>
            <ListCell>
              <ListStatus tone={item.status === 'active' ? 'success' : 'neutral'}>
                {certificateProfileStatusLabels[item.status]()}
              </ListStatus>
            </ListCell>
            {onDetail && (
              <ListCell className="text-end">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-9 pointer-coarse:size-11"
                  aria-label={m.keylo_certificate_profiles_view({ id: item.id })}
                  onClick={(event) => onDetail(item.id, event.currentTarget)}
                >
                  <Eye aria-hidden="true" />
                </Button>
              </ListCell>
            )}
          </ListRow>
        ))}
      </ListBody>
    </ListTable>
  )
}
