import { m } from '@/paraglide/messages.js'

import { Field } from './feedback'
import {
  createPlatformCertificateProfileSchema as schema,
  type CreatePlatformCertificateProfile,
} from './platform-certificate-profile-contracts'
import { certificateProfileTypeLabels } from './platform-certificate-profile-labels'
import { ActiveTrustDomainPicker, type SelectedTrustDomain } from './platform-trust-domain-picker'

type ProfileType = CreatePlatformCertificateProfile['profile_type']

export function CertificateProfileCreateFields({
  name,
  version,
  type,
  domain,
  invalid,
  code,
  disabled,
  onName,
  onVersion,
  onType,
  onDomain,
  onEdit,
}: {
  name: string
  version: string
  type: ProfileType
  domain?: SelectedTrustDomain
  invalid: boolean
  code?: string
  disabled: boolean
  onName: (value: string) => void
  onVersion: (value: string) => void
  onType: (value: ProfileType) => void
  onDomain: (value: SelectedTrustDomain) => void
  onEdit: () => void
}) {
  return (
    <>
      <ActiveTrustDomainPicker
        value={domain}
        onChange={onDomain}
        disabled={disabled}
        invalid={invalid && !domain}
        inactive={code === 'trust_domain_inactive'}
      />
      <Field
        name="profile_create_name"
        label={m.keylo_certificate_profiles_name()}
        required
        value={name}
        error={
          invalid && !schema.shape.name.safeParse(name).success
            ? m.keylo_certificate_profiles_name_invalid()
            : code === 'certificate_profile_version_conflict'
              ? m.keylo_certificate_profiles_version_conflict()
              : undefined
        }
        onChange={(event) => {
          onName(event.target.value)
          onEdit()
        }}
      />
      <Field
        name="profile_create_version"
        label={m.keylo_certificate_profiles_version()}
        required
        inputMode="numeric"
        value={version}
        error={
          invalid && !schema.shape.version.safeParse(version).success
            ? m.keylo_certificate_profiles_version_invalid()
            : undefined
        }
        onChange={(event) => {
          onVersion(event.target.value)
          onEdit()
        }}
      />
      <label className="grid gap-1.5 text-sm font-medium">
        {m.keylo_certificate_profiles_type()}
        <select
          className="border-input bg-background h-9 rounded-md border px-3 pointer-coarse:h-11"
          value={type}
          onChange={(event) => {
            onType(schema.shape.profile_type.parse(event.target.value))
            onEdit()
          }}
        >
          {schema.shape.profile_type.options.map((option) => (
            <option key={option} value={option}>
              {certificateProfileTypeLabels[option]()}
            </option>
          ))}
        </select>
      </label>
    </>
  )
}
