import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { m } from '@/paraglide/messages.js'
import { useState, type ReactNode } from 'react'

import { BusinessWriteNotice, type useBusinessWrite } from './business-write'
import { KeyloError, keyloClient } from './client'
import { Field, useFieldFocus } from './feedback'
import {
  createPlatformCertificateProfileSchema,
  type CreatePlatformCertificateProfile,
} from './platform-certificate-profile-contracts'
import { CertificateProfileCreateFields } from './platform-certificate-profile-create-fields'
import { certificateProfileTypeLabels } from './platform-certificate-profile-labels'
import { createPlatformTrustDomainSchema } from './platform-trust-domain-contracts'
import { type SelectedTrustDomain } from './platform-trust-domain-picker'
import { useKeylo } from './store'

type Writer = ReturnType<typeof useBusinessWrite>

function errorCode(writer: Writer) {
  return writer.feedback.error instanceof KeyloError
    ? writer.feedback.error.code
    : writer.notice?.result.status === 'failed'
      ? writer.notice.result.operation.error.code
      : undefined
}

/** 先核对具体资源，再通过现有动态验证码流程提交。结果未知时只允许查询回执。 */
function CreateDialog({
  title,
  description,
  writer,
  children,
  summary,
  validate,
  submit,
  onClose,
}: {
  title: string
  description: string
  writer: Writer
  children: ReactNode
  summary: ReactNode
  validate: () => boolean
  submit: () => void
  onClose: () => void
}) {
  const [review, setReview] = useState(false)
  const busy = writer.feedback.busy || writer.blocked || Boolean(writer.feedback.seconds)
  return (
    <Dialog
      open={!writer.verifying}
      onOpenChange={(open) => {
        if (!open && !writer.verifying && !writer.feedback.busy) {
          onClose()
        }
      }}
    >
      <DialogContent className="max-h-[calc(100dvh-2rem)] min-w-0 overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <form
          noValidate
          className="content-indent grid min-w-0 gap-4"
          onSubmit={(event) => {
            event.preventDefault()
            if (busy) {
              return
            }
            if (review) {
              submit()
            } else if (validate()) {
              setReview(true)
            }
          }}
        >
          {review ? (
            <div className="border-border rounded-lg border p-3 wrap-anywhere">{summary}</div>
          ) : (
            children
          )}
          <BusinessWriteNotice writer={writer} />
          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              className="h-9 pointer-coarse:h-11"
              disabled={writer.feedback.busy || writer.blocked}
              onClick={() => {
                if (review) {
                  setReview(false)
                } else {
                  onClose()
                }
              }}
            >
              {review ? m.keylo_back() : m.keylo_cancel()}
            </Button>
            <Button
              type="submit"
              className="h-9 pointer-coarse:h-11"
              disabled={
                busy ||
                (review &&
                  [
                    'trust_domain_name_conflict',
                    'certificate_profile_version_conflict',
                    'trust_domain_inactive',
                  ].includes(errorCode(writer) ?? ''))
              }
            >
              {review ? m.common_confirm() : title}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function CreateTrustDomainDialog({
  writer,
  onClose,
  onCreated,
}: {
  writer: Writer
  onClose: () => void
  onCreated: (id: string) => void
}) {
  const session = useKeylo((state) => state.session)
  const [name, setName] = useState('')
  const [invalid, setInvalid] = useState(false)
  const focus = useFieldFocus()
  const allowed =
    session?.platform_permissions.includes('platform.private_ca.trust_domains.read') &&
    session.platform_permissions.includes('platform.private_ca.trust_domains.write')
  if (!allowed) {
    return null
  }
  function validate() {
    const valid = createPlatformTrustDomainSchema.safeParse({ name }).success
    setInvalid(!valid)
    if (!valid) {
      focus('trust_domain_create_name')
    }
    return valid
  }
  function submit() {
    const parsed = createPlatformTrustDomainSchema.safeParse({ name })
    if (!parsed.success || writer.blocked) {
      return
    }
    let createdId: string | undefined
    writer.submit(
      async (operation, proof) => {
        const result = await keyloClient.createPlatformTrustDomain(parsed.data, operation, proof)
        createdId = result.data.id
        return result
      },
      {
        onSuccess: (id) => {
          if (id ?? createdId) {
            onCreated((id ?? createdId)!)
          }
        },
        onConflict: async () => undefined,
        onVerification: () => {},
      },
    )
  }
  return (
    <CreateDialog
      title={m.keylo_trust_domains_create()}
      description={m.keylo_trust_domains_create_hint()}
      writer={writer}
      onClose={onClose}
      validate={validate}
      submit={submit}
      summary={
        <>
          <span className="text-muted-foreground text-sm">{m.keylo_trust_domains_name()}</span>
          <p className="font-medium">
            {createPlatformTrustDomainSchema.shape.name.safeParse(name).data ?? name}
          </p>
        </>
      }
    >
      <Field
        name="trust_domain_create_name"
        label={m.keylo_trust_domains_name()}
        required
        value={name}
        autoCapitalize="none"
        spellCheck={false}
        error={
          invalid
            ? m.keylo_trust_domains_name_invalid()
            : errorCode(writer) === 'trust_domain_name_conflict'
              ? m.keylo_trust_domains_name_conflict()
              : undefined
        }
        onChange={(event) => {
          setName(event.target.value)
          setInvalid(false)
          if (!writer.blocked) {
            writer.clear()
          }
        }}
      />
    </CreateDialog>
  )
}

export function CreateCertificateProfileDialog({
  writer,
  onClose,
  onCreated,
}: {
  writer: Writer
  onClose: () => void
  onCreated: (id: string) => void
}) {
  const session = useKeylo((state) => state.session)
  const [name, setName] = useState('')
  const [version, setVersion] = useState('')
  const [type, setType] = useState<CreatePlatformCertificateProfile['profile_type']>('server')
  const [domain, setDomain] = useState<SelectedTrustDomain>()
  const [invalid, setInvalid] = useState(false)
  const focus = useFieldFocus()
  const allowed =
    session?.platform_permissions.includes('platform.private_ca.profiles.read') &&
    session.platform_permissions.includes('platform.private_ca.profiles.write') &&
    session.platform_permissions.includes('platform.private_ca.trust_domains.read')
  if (!allowed) {
    return null
  }
  const input = { name, version, profile_type: type, trust_domain_id: domain?.id ?? '' }
  const schema = createPlatformCertificateProfileSchema
  function validate() {
    const valid = schema.safeParse(input).success && errorCode(writer) !== 'trust_domain_inactive'
    setInvalid(!valid)
    if (!valid) {
      focus(
        !domain
          ? 'profile_create_domain'
          : !schema.shape.name.safeParse(name).success
            ? 'profile_create_name'
            : 'profile_create_version',
      )
    }
    return valid
  }
  function submit() {
    const parsed = schema.safeParse(input)
    if (!parsed.success || writer.blocked || errorCode(writer) === 'trust_domain_inactive') {
      return
    }
    let createdId: string | undefined
    writer.submit(
      async (operation, proof) => {
        const result = await keyloClient.createPlatformCertificateProfile(
          parsed.data,
          operation,
          proof,
        )
        createdId = result.data.id
        return result
      },
      {
        onSuccess: (id) => {
          if (id ?? createdId) {
            onCreated((id ?? createdId)!)
          }
        },
        onConflict: async () => undefined,
        onVerification: () => {},
      },
    )
  }
  return (
    <CreateDialog
      title={m.keylo_certificate_profiles_create()}
      description={m.keylo_certificate_profiles_create_hint()}
      writer={writer}
      onClose={onClose}
      validate={validate}
      submit={submit}
      summary={
        <dl className="grid gap-1 text-sm">
          <div>
            {m.keylo_certificate_profiles_domain()} · {domain?.name}
          </div>
          <div>
            {m.keylo_certificate_profiles_name()} · {name.trim()}
          </div>
          <div>
            {m.keylo_certificate_profiles_version()} · {version}
          </div>
          <div>
            {m.keylo_certificate_profiles_type()} · {certificateProfileTypeLabels[type]()}
          </div>
        </dl>
      }
    >
      <CertificateProfileCreateFields
        name={name}
        version={version}
        type={type}
        domain={domain}
        invalid={invalid}
        code={errorCode(writer)}
        disabled={writer.blocked}
        onName={setName}
        onVersion={setVersion}
        onType={setType}
        onDomain={(next) => {
          setDomain(next)
          setInvalid(false)
          writer.clear()
        }}
        onEdit={() => {
          if (!writer.blocked && errorCode(writer) !== 'trust_domain_inactive') {
            writer.clear()
          }
        }}
      />
    </CreateDialog>
  )
}
