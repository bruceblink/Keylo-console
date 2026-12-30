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
import { ErrorNotice, useRetrySeconds } from './feedback'
import { readOrganization } from './member-queries'
import { useOrgAccess } from './org-access'
import type {
  ApplicationCreate,
  ApplicationIntent,
  ApplicationUpdate,
} from './organization-application-contracts'
import { ApplicationFacts, type ApplicationVersion } from './organization-application-detail'
import { ApplicationForm } from './organization-application-form'
import { applicationStatusLabels } from './organization-application-labels'

type Writer = ReturnType<typeof useBusinessWrite>
export type ApplicationDialogState =
  | { kind: 'create' }
  | { kind: 'edit'; version: ApplicationVersion }
  | { kind: 'status'; version: ApplicationVersion; intent: ApplicationIntent }

/** 版本冲突时重新读取详情，保留草稿，等待用户确认最新版本。 */
function useApplicationVersion(organizationId: string, initial?: ApplicationVersion) {
  const { handleError } = useOrgAccess()
  const [base, setBase] = useState(initial)
  const [latest, setLatest] = useState<ApplicationVersion>()
  const [stale, setStale] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<unknown>()
  const [errorAt, setErrorAt] = useState(0)
  const seconds = useRetrySeconds(error, errorAt)
  const denied = error instanceof KeyloError && [401, 403, 404].includes(error.status)
  async function reload() {
    if (!base || loading || seconds || denied) {
      return
    }
    setStale(true)
    setLatest(undefined)
    setLoading(true)
    try {
      const result = await readOrganization(
        () => keyloClient.getOrganizationApplication(organizationId, base.data.id),
        handleError,
      )
      setError(undefined)
      setLatest(result)
    } catch (cause) {
      setError(cause)
      setErrorAt(Date.now())
    } finally {
      setLoading(false)
    }
  }
  function confirm() {
    if (latest) {
      setBase(latest)
      setLatest(undefined)
      setStale(false)
    }
  }
  return { base, latest, stale, loading, error, seconds, denied, reload, confirm }
}

function VersionReview({
  version,
  writer,
}: {
  version: ReturnType<typeof useApplicationVersion>
  writer: Writer
}) {
  return (
    <section className="grid min-w-0 gap-3 rounded-lg border p-3">
      <p role="alert">{m.keylo_applications_changed()}</p>
      {version.latest ? (
        <>
          <h2 className="font-medium">{m.keylo_applications_latest()}</h2>
          <ApplicationFacts application={version.latest.data} />
          <Button
            type="button"
            disabled={writer.feedback.busy || writer.blocked}
            onClick={() => {
              version.confirm()
              writer.clear()
            }}
          >
            {m.keylo_applications_recheck()}
          </Button>
        </>
      ) : (
        <>
          <ErrorNotice error={version.error} seconds={version.seconds} />
          <Button
            type="button"
            variant="outline"
            disabled={version.loading || version.denied || Boolean(version.seconds)}
            onClick={() => void version.reload()}
          >
            {m.keylo_retry()}
          </Button>
        </>
      )}
    </section>
  )
}

type ApplicationDialogProps = {
  organizationId: string
  dialog: ApplicationDialogState
  writer: Writer
  onClose: () => void
  onDone: (id?: string) => void
}

function useApplicationDialog({
  organizationId,
  dialog,
  writer,
  onDone,
}: Omit<ApplicationDialogProps, 'onClose'>) {
  const version = useApplicationVersion(
    organizationId,
    dialog.kind === 'create' ? undefined : dialog.version,
  )
  const base = version.base
  const archived = base?.data.status === 'archived'
  const busy = writer.feedback.busy || writer.blocked || version.loading
  const code =
    writer.feedback.error instanceof KeyloError
      ? writer.feedback.error.code
      : writer.notice?.result.status === 'failed'
        ? writer.notice.result.operation.error.code
        : undefined
  const slugConflict = dialog.kind === 'create' && code === 'conflict'
  function save(input: ApplicationCreate | ApplicationUpdate) {
    if (busy || version.stale || archived) {
      return
    }
    let savedId = base?.data.id
    writer.submit(
      async (operation, proof) => {
        const result =
          'slug' in input
            ? await keyloClient.createOrganizationApplication(
                organizationId,
                input,
                operation,
                proof,
              )
            : await keyloClient.replaceOrganizationApplication(
                organizationId,
                base!.data.id,
                input,
                base!.etag,
                operation,
                proof,
              )
        savedId = result.data.id
        return result
      },
      {
        onSuccess: (id) => onDone(id ?? savedId),
        onConflict: version.reload,
        onVerification: () => {},
      },
    )
  }
  function changeStatus() {
    if (
      dialog.kind !== 'status' ||
      !base ||
      busy ||
      version.stale ||
      archived ||
      base.data.status === dialog.intent
    ) {
      return
    }
    writer.submit(
      (operation, proof) =>
        keyloClient.replaceOrganizationApplicationStatus(
          organizationId,
          base.data.id,
          dialog.intent,
          base.etag,
          operation,
          proof,
        ),
      {
        onSuccess: (id) => onDone(id ?? base.data.id),
        onConflict: version.reload,
        onVerification: () => {},
      },
    )
  }
  return { version, base, archived, busy, slugConflict, save, changeStatus }
}

export function ApplicationDialog({
  organizationId,
  dialog,
  writer,
  onClose,
  onDone,
}: ApplicationDialogProps) {
  const { version, base, archived, busy, slugConflict, save, changeStatus } = useApplicationDialog({
    organizationId,
    dialog,
    writer,
    onDone,
  })
  const title =
    dialog.kind === 'create'
      ? m.keylo_applications_create()
      : dialog.kind === 'edit'
        ? m.keylo_applications_edit()
        : dialog.intent === 'active'
          ? m.keylo_applications_enable()
          : m.keylo_applications_disable()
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
          <DialogDescription>
            {dialog.kind === 'create'
              ? m.keylo_applications_create_hint()
              : dialog.kind === 'edit'
                ? m.keylo_applications_edit_hint()
                : m.keylo_applications_status_hint()}
          </DialogDescription>
        </DialogHeader>
        {version.stale && <VersionReview version={version} writer={writer} />}
        {archived && <p role="alert">{m.keylo_applications_archived_hint()}</p>}
        {dialog.kind === 'status' ? (
          <>
            <p className="font-medium wrap-anywhere">{base?.data.name}</p>
            <p>
              {m.keylo_applications_target_status()} · {applicationStatusLabels[dialog.intent]()}
            </p>
            {base?.data.status === dialog.intent && (
              <p role="status">{applicationStatusLabels[dialog.intent]()}</p>
            )}
            <BusinessWriteNotice writer={writer} />
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                disabled={writer.feedback.busy}
                onClick={onClose}
              >
                {m.keylo_cancel()}
              </Button>
              <Button
                type="button"
                disabled={busy || version.stale || archived || base?.data.status === dialog.intent}
                onClick={changeStatus}
              >
                {m.keylo_applications_confirm_status()}
              </Button>
            </DialogFooter>
          </>
        ) : (
          <ApplicationForm
            initial={base?.data}
            disabled={busy || version.stale || Boolean(archived)}
            error={writer.feedback.error}
            slugConflict={slugConflict}
            onSave={save}
            onClose={onClose}
            notice={<BusinessWriteNotice writer={writer} />}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}
