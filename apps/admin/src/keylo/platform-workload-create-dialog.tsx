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
import { useState } from 'react'

import { BusinessWriteNotice, type useBusinessWrite } from './business-write'
import { KeyloError, keyloClient } from './client'
import { useFieldFocus } from './feedback'
import {
  createPlatformWorkloadIdentitySchema,
  publicLeafCertificateSchema,
  workloadDeviceNameSchema,
  type PlatformWorkloadCandidate,
} from './platform-workload-create-contracts'
import { WorkloadCreateFields, WorkloadCreateReview } from './platform-workload-create-fields'

type Writer = ReturnType<typeof useBusinessWrite>

/** 创建表单只保留当前输入。回执恢复只读取操作结果。 */
function useWorkloadCreateForm(writer: Writer, onCreated: (id: string) => void) {
  const [certificate, setCertificate] = useState('')
  const [certificateInvalid, setCertificateInvalid] = useState(false)
  const [type, setType] = useState<'existing' | 'new_device'>('existing')
  const [candidate, setCandidate] = useState<PlatformWorkloadCandidate>()
  const [name, setName] = useState('')
  const [invalid, setInvalid] = useState(false)
  const [review, setReview] = useState(false)
  const focus = useFieldFocus()
  const principal =
    type === 'existing'
      ? { type, principal_id: candidate?.principal_id ?? '' }
      : { type, display_name: name }
  const input = { certificate_pem: certificate, principal }
  const failureCode =
    writer.feedback.error instanceof KeyloError
      ? writer.feedback.error.code
      : writer.notice?.result.status === 'failed'
        ? writer.notice.result.operation.error.code
        : undefined

  function validate() {
    const validCertificate = publicLeafCertificateSchema.safeParse(certificate).success
    const validName = workloadDeviceNameSchema.safeParse(name).success
    const valid = createPlatformWorkloadIdentitySchema.safeParse(input).success
    setInvalid(!valid)
    setCertificateInvalid(!validCertificate)
    if (!valid) {
      focus(
        !validCertificate
          ? 'workload-create-certificate'
          : type === 'new_device' && !validName
            ? 'workload_create_name'
            : 'workload_create_candidate',
      )
    }
    return valid
  }
  function submit() {
    const parsed = createPlatformWorkloadIdentitySchema.safeParse(input)
    if (!parsed.success || writer.blocked) {
      return
    }
    let createdId: string | undefined
    writer.submit(
      async (operation, proof) => {
        const result = await keyloClient.createPlatformWorkloadIdentity(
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
  function edit() {
    setInvalid(false)
    if (!writer.blocked) {
      writer.clear()
    }
  }
  return {
    certificate,
    setCertificate,
    certificateInvalid,
    setCertificateInvalid,
    type,
    setType,
    candidate,
    setCandidate,
    name,
    setName,
    invalid,
    review,
    setReview,
    failureCode,
    validate,
    submit,
    edit,
  }
}

export function CreateWorkloadIdentityDialog({
  writer,
  onClose,
  onCreated,
}: {
  writer: Writer
  onClose: () => void
  onCreated: (id: string) => void
}) {
  const {
    certificate,
    setCertificate,
    certificateInvalid,
    setCertificateInvalid,
    type,
    setType,
    candidate,
    setCandidate,
    name,
    setName,
    invalid,
    review,
    setReview,
    failureCode,
    validate,
    submit,
    edit,
  } = useWorkloadCreateForm(writer, onCreated)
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
          <DialogTitle>{m.keylo_workload_identities_create()}</DialogTitle>
          <DialogDescription>{m.keylo_workload_identities_create_hint()}</DialogDescription>
        </DialogHeader>
        <form
          noValidate
          autoComplete="off"
          className="content-indent grid min-w-0 gap-4"
          onSubmit={(event) => {
            event.preventDefault()
            if (writer.blocked || writer.feedback.busy || writer.feedback.seconds) {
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
            <WorkloadCreateReview type={type} candidate={candidate} name={name} />
          ) : (
            <WorkloadCreateFields
              certificate={certificate}
              certificateInvalid={certificateInvalid}
              type={type}
              candidate={candidate}
              name={name}
              invalid={invalid}
              onCertificate={(value, bad) => {
                setCertificate(value)
                setCertificateInvalid(bad)
                edit()
              }}
              onType={(value) => {
                setType(value)
                edit()
              }}
              onCandidate={(value) => {
                setCandidate(value)
                edit()
              }}
              onName={(value) => {
                setName(value)
                edit()
              }}
            />
          )}
          <BusinessWriteNotice writer={writer} />
          {failureCode === 'validation_failed' && (
            <p role="alert" className="text-destructive text-sm">
              {m.keylo_workload_identities_invalid_certificate()}
            </p>
          )}
          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={writer.feedback.busy || writer.blocked}
              onClick={() => (review ? setReview(false) : onClose())}
            >
              {review ? m.keylo_back() : m.keylo_cancel()}
            </Button>
            <Button
              type="submit"
              disabled={writer.blocked || writer.feedback.busy || Boolean(writer.feedback.seconds)}
            >
              {review ? m.common_confirm() : m.keylo_workload_identities_create()}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
