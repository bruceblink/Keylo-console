import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { m } from '@/paraglide/messages.js'
import { AlertCircle, Check, CircleCheck, Copy, X } from 'lucide-react'
import { useState } from 'react'

import type { useBusinessWrite } from './business-write'
import { KeyloError } from './client'
import { copyText, ErrorNotice } from './feedback'
import { PageLink } from './navigation'
import { useKeylo } from './store'

function businessErrorHint(error: unknown) {
  return error instanceof KeyloError ? businessCodeHint(error.code) : undefined
}

function businessCodeHint(code: string) {
  switch (code) {
    case 'credential_keyring_required':
      return m.keylo_identity_sources_keyring_required()
    case 'public_url_required':
      return m.keylo_identity_sources_public_url_required()
    case 'identity_source_conflict':
      return m.keylo_identity_sources_name_conflict()
    case 'trust_domain_name_conflict':
      return m.keylo_trust_domains_name_conflict()
    case 'certificate_profile_version_conflict':
      return m.keylo_certificate_profiles_version_conflict()
    case 'trust_domain_inactive':
      return m.keylo_certificate_profiles_domain_inactive()
    case 'workload_identity_conflict':
      return m.keylo_workload_identities_conflict()
    case 'dictionary_exists':
      return m.business_dictionary_exists()
    case 'duplicate_code':
      return m.keylo_dictionary_duplicate_code()
    case 'dictionary_enabled':
      return m.keylo_dictionary_delete_disabled()
    case 'dictionary_in_use':
      return m.keylo_dictionary_in_use()
    case 'file_in_use':
      return m.keylo_transfer_file_in_use()
    case 'override_disabled':
      return m.business_override_disabled()
    case 'invalid_transition':
      return m.business_invalid_transition()
    case 'announcement_expired':
      return m.business_announcement_expired()
    case 'idempotency_conflict':
      return m.keylo_error_idempotency()
    default:
      return undefined
  }
}

function departmentErrorMessage(code?: string) {
  switch (code) {
    case 'conflict':
      return m.keylo_department_conflict()
    case 'invalid_transition':
      return m.keylo_department_transition()
    default:
      return undefined
  }
}

function CopyReceiptId({ id }: { id: string }) {
  const [result, setResult] = useState<'copied' | 'failed'>()
  return (
    <>
      <Button
        type="button"
        variant="ghost"
        className="h-9 pointer-coarse:h-11"
        onClick={() => {
          void copyText(id).then((copied) => setResult(copied ? 'copied' : 'failed'))
        }}
      >
        {result === 'copied' ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
        {result === 'copied' ? m.keylo_operation_copied() : m.keylo_operation_copy()}
      </Button>
      {result === 'failed' && (
        <span role="alert" className="text-destructive text-xs">
          {m.settings_copy_failed()}
        </span>
      )}
    </>
  )
}

type BusinessWriter = ReturnType<typeof useBusinessWrite>
export type BusinessWriteNoticeProps = {
  writer: Pick<
    BusinessWriter,
    'notice' | 'conflict' | 'scope' | 'resource' | 'blocked' | 'clear' | 'query' | 'refresh'
  > & { feedback: Pick<BusinessWriter['feedback'], 'error' | 'seconds' | 'busy'> }
}

function ReceiptNotice({
  writer,
  notice,
  auditAllowed,
  message,
}: {
  writer: BusinessWriteNoticeProps['writer']
  notice: NonNullable<BusinessWriter['notice']>
  auditAllowed: boolean | undefined
  message?: string
}) {
  const written = notice.result.status === 'written'
  const { feedback } = writer
  return (
    <section
      className={cn(
        'min-w-0 rounded-lg border text-sm',
        written
          ? 'border-success/25 bg-success/5 flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-1.5'
          : 'border-warning/30 bg-warning/5 grid gap-2 p-3 sm:p-4',
      )}
    >
      <div className="flex min-w-0 items-start gap-2">
        {written ? (
          <CircleCheck aria-hidden="true" className="text-success mt-0.5 size-4 shrink-0" />
        ) : (
          <AlertCircle aria-hidden="true" className="text-warning mt-0.5 size-4 shrink-0" />
        )}
        <p role={written ? 'status' : 'alert'} className="font-medium">
          {message ??
            (written
              ? m.business_saved()
              : notice.result.status === 'unavailable' && notice.result.reason === 'expired'
                ? m.keylo_operation_expired()
                : notice.result.status === 'failed'
                  ? m.keylo_operation_failed()
                  : m.keylo_operation_unknown())}
        </p>
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
        <p className="text-muted-foreground min-w-0 text-xs break-all tabular-nums">
          {m.keylo_operation_id()} · {notice.id}
        </p>
        <CopyReceiptId key={notice.id} id={notice.id} />
      </div>
      {written && (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="ms-auto size-9 pointer-coarse:size-11"
          aria-label={m.keylo_dismiss_operation_notice()}
          title={m.keylo_dismiss_operation_notice()}
          onClick={writer.clear}
        >
          <X aria-hidden="true" />
        </Button>
      )}
      {notice.result.status === 'unavailable' && notice.result.reason === 'expired' && (
        <Button
          type="button"
          variant="outline"
          className="h-9 justify-self-start pointer-coarse:h-11"
          onClick={() => void writer.refresh()}
        >
          {m.keylo_data_refresh()}
        </Button>
      )}
      {writer.blocked && (
        <div className="flex flex-wrap gap-2">
          {auditAllowed && (
            <Button
              nativeButton={false}
              variant="outline"
              className="h-9 pointer-coarse:h-11"
              render={
                <PageLink
                  href={`${writer.scope.type === 'platform' ? '/audit/platform' : '/audit'}?operation_id=${encodeURIComponent(notice.id)}`}
                />
              }
            >
              {m.keylo_operation_audit()}
            </Button>
          )}
        </div>
      )}
      {notice.result.status !== 'written' && notice.result.status !== 'failed' && (
        <Button
          type="button"
          variant="outline"
          className="h-9 justify-self-start pointer-coarse:h-11"
          disabled={feedback.busy}
          onClick={writer.query}
        >
          {m.keylo_operation_query()}
        </Button>
      )}
    </section>
  )
}

export function BusinessWriteNotice({ writer }: BusinessWriteNoticeProps) {
  const { notice, conflict, feedback } = writer
  const session = useKeylo((state) => state.session)
  const auditAllowed =
    writer.scope.type === 'personal' || writer.scope.type === 'inbox'
      ? false
      : writer.scope.type === 'platform'
        ? session?.platform_permissions.includes('platform.audit.read')
        : session?.active_organization_id === writer.scope.organizationId &&
          session.permissions.includes('organization.audit.read')
  const accountError =
    writer.resource === 'accounts' && feedback.error instanceof KeyloError
      ? feedback.error.code
      : undefined
  const roleConflict =
    writer.resource === 'role-edit' &&
    ((feedback.error instanceof KeyloError && feedback.error.code === 'role_name_conflict') ||
      (notice?.result.status === 'failed' &&
        notice.result.operation.error.code === 'role_name_conflict'))
  const departmentMessage =
    writer.resource === 'departments' && feedback.error instanceof KeyloError
      ? departmentErrorMessage(feedback.error.code)
      : undefined
  const departmentReceiptMessage =
    writer.resource === 'departments' && notice?.result.status === 'failed'
      ? departmentErrorMessage(notice.result.operation.error.code)
      : undefined
  const dictionaryReceiptMessage =
    writer.resource === 'dictionary-delete' && notice?.result.status === 'failed'
      ? businessCodeHint(notice.result.operation.error.code)
      : undefined
  const creationReceiptMessage =
    (writer.resource === 'trust-domain-create' ||
      writer.resource === 'certificate-profile-create' ||
      writer.resource === 'workload-identity-create' ||
      writer.resource === 'identity-source-create' ||
      writer.resource === 'identity-source-update') &&
    notice?.result.status === 'failed'
      ? businessCodeHint(notice.result.operation.error.code)
      : undefined
  const hint =
    accountError === 'invalid_transition' || departmentMessage
      ? undefined
      : businessErrorHint(feedback.error)
  const message =
    departmentMessage ??
    (accountError === 'last_admin'
      ? m.keylo_platform_accounts_last_admin()
      : accountError === 'invalid_transition'
        ? m.keylo_platform_accounts_invalid_transition()
        : undefined)
  return (
    <>
      {conflict && (
        <p
          role="alert"
          className="border-warning/30 bg-warning/5 rounded-lg border px-3 py-2 text-sm"
        >
          {m.business_conflict()}
        </p>
      )}
      <ErrorNotice
        error={feedback.error}
        seconds={feedback.seconds}
        message={roleConflict ? '' : (message ?? hint)}
      />
      {notice && (
        <ReceiptNotice
          writer={writer}
          notice={notice}
          auditAllowed={auditAllowed}
          message={departmentReceiptMessage ?? dictionaryReceiptMessage ?? creationReceiptMessage}
        />
      )}
    </>
  )
}
