import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { m } from '@/paraglide/messages.js'
import { useRef } from 'react'

import { Field } from './feedback'
import { WorkloadCandidatePicker } from './platform-workload-candidate-picker'
import {
  publicLeafCertificateSchema,
  workloadDeviceNameSchema,
  type PlatformWorkloadCandidate,
} from './platform-workload-create-contracts'
import { workloadPrincipalTypeLabels } from './platform-workload-identity-labels'

/** 证书只留在当前表单内。文件在本地读取，拒绝私钥、证书链和超长内容。 */
function PublicCertificateField({
  value,
  invalid,
  onChange,
}: {
  value: string
  invalid: boolean
  onChange: (value: string, invalid: boolean) => void
}) {
  const readId = useRef(0)
  function acceptPaste(text: string) {
    const parsed = publicLeafCertificateSchema.safeParse(text)
    onChange(parsed.success ? parsed.data : '', !parsed.success)
  }
  return (
    <div className="grid min-w-0 gap-2">
      <label htmlFor="keylo-workload-create-certificate" className="text-sm font-medium">
        {m.keylo_workload_identities_certificate()}
      </label>
      <Textarea
        id="keylo-workload-create-certificate"
        className="min-h-28 font-mono"
        value={value}
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        aria-invalid={invalid}
        aria-describedby="workload-certificate-hint"
        onPaste={(event) => {
          event.preventDefault()
          readId.current++
          acceptPaste(event.clipboardData.getData('text'))
        }}
        onChange={(event) => {
          readId.current++
          const text = event.target.value
          if (
            text.includes('PRIVATE KEY') ||
            text.indexOf('-----BEGIN CERTIFICATE-----') !==
              text.lastIndexOf('-----BEGIN CERTIFICATE-----') ||
            new TextEncoder().encode(text).length > 32768
          ) {
            event.target.value = ''
            onChange('', true)
          } else {
            onChange(text, false)
          }
        }}
      />
      <p id="workload-certificate-hint" className="text-muted-foreground text-sm">
        {m.keylo_workload_identities_certificate_hint()}
      </p>
      {invalid && (
        <p role="alert" className="text-destructive text-sm">
          {m.keylo_workload_identities_certificate_invalid()}
        </p>
      )}
      <label htmlFor="workload-certificate-file" className="text-sm font-medium">
        {m.keylo_workload_identities_file()}
      </label>
      <Input
        id="workload-certificate-file"
        type="file"
        accept=".pem,.crt"
        className="h-auto max-w-full min-w-0 py-2"
        onChange={(event) => {
          const input = event.currentTarget
          const file = input.files?.[0]
          const current = ++readId.current
          input.value = ''
          if (!file) {
            return
          }
          onChange('', false)
          if (!/\.(pem|crt)$/i.test(file.name) || file.size > 32768) {
            onChange('', true)
            return
          }
          void file.text().then(
            (text) => {
              if (input.isConnected && current === readId.current) {
                acceptPaste(text)
              }
            },
            () => {
              if (input.isConnected && current === readId.current) {
                onChange('', true)
              }
            },
          )
        }}
      />
    </div>
  )
}

export type WorkloadPrincipalType = 'existing' | 'new_device'

export function WorkloadCreateFields({
  certificate,
  certificateInvalid,
  type,
  candidate,
  name,
  invalid,
  onCertificate,
  onType,
  onCandidate,
  onName,
}: {
  certificate: string
  certificateInvalid: boolean
  type: WorkloadPrincipalType
  candidate?: PlatformWorkloadCandidate
  name: string
  invalid: boolean
  onCertificate: (value: string, invalid: boolean) => void
  onType: (value: WorkloadPrincipalType) => void
  onCandidate: (value: PlatformWorkloadCandidate) => void
  onName: (value: string) => void
}) {
  return (
    <>
      <PublicCertificateField
        value={certificate}
        invalid={certificateInvalid}
        onChange={onCertificate}
      />
      <fieldset className="grid gap-2">
        <legend className="mb-1 text-sm font-medium">
          {m.keylo_workload_identities_principal()}
        </legend>
        {(['existing', 'new_device'] as const).map((option) => (
          <label key={option} className="flex items-center gap-2 text-sm">
            <input
              type="radio"
              name="workload-create-principal-type"
              checked={type === option}
              onChange={() => onType(option)}
            />
            {option === 'existing'
              ? m.keylo_workload_identities_existing()
              : m.keylo_workload_identities_new_device()}
          </label>
        ))}
      </fieldset>
      {type === 'existing' ? (
        <WorkloadCandidatePicker
          value={candidate}
          invalid={invalid && !candidate}
          onChange={onCandidate}
        />
      ) : (
        <>
          <Field
            name="workload_create_name"
            label={m.keylo_workload_identities_device_name()}
            required
            value={name}
            error={
              invalid && !workloadDeviceNameSchema.safeParse(name).success
                ? m.keylo_workload_identities_device_name_invalid()
                : undefined
            }
            onChange={(event) => onName(event.target.value)}
          />
          <p className="text-muted-foreground text-sm">
            {m.keylo_workload_identities_new_device_hint()}
          </p>
        </>
      )}
    </>
  )
}

export function WorkloadCreateReview({
  type,
  candidate,
  name,
}: {
  type: WorkloadPrincipalType
  candidate?: PlatformWorkloadCandidate
  name: string
}) {
  return (
    <div className="border-border grid gap-2 rounded-lg border p-3 text-sm wrap-anywhere">
      <p>{m.keylo_workload_identities_review_certificate()}</p>
      <p>
        {m.keylo_workload_identities_principal()} ·{' '}
        {type === 'existing' ? candidate?.display_name : name.trim()}
      </p>
      {type === 'existing' ? (
        <p>
          {candidate && workloadPrincipalTypeLabels[candidate.principal_type]()} ·{' '}
          {candidate?.principal_id}
        </p>
      ) : (
        <p>{m.keylo_workload_identities_new_device_hint()}</p>
      )}
    </div>
  )
}
