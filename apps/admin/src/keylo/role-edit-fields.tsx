import { Button } from '@/components/ui/button'
import { DialogFooter } from '@/components/ui/dialog'
import { m } from '@/paraglide/messages.js'

import { BusinessWriteNotice } from './business-write'
import { ErrorNotice, Field } from './feedback'
import { PermissionChoices } from './role-create-permissions'
import type { RoleEditWriter, useRoleEditState } from './role-edit-state'
import { RoleEditSummary } from './role-edit-summary'

type Form = ReturnType<typeof useRoleEditState>

function ChangedVersion({ form, error, seconds }: { form: Form; error: unknown; seconds: number }) {
  return (
    <section className="grid min-w-0 gap-3 rounded-lg border p-3">
      <p role="alert">{m.keylo_role_edit_changed()}</p>
      {form.latest ? (
        <>
          <h2 className="font-medium">{m.keylo_role_edit_latest()}</h2>
          <RoleEditSummary
            before={form.base.data.role}
            after={form.latest.data.role}
            members={form.latest.data.direct_member_count}
          />
        </>
      ) : (
        <>
          <ErrorNotice error={error} seconds={seconds} />
          <Button
            type="button"
            variant="outline"
            disabled={Boolean(seconds) || form.busy}
            onClick={() => void form.retryLatest()}
          >
            {m.keylo_retry()}
          </Button>
        </>
      )}
    </section>
  )
}

export function RoleEditFields({
  form,
  writer,
  onClose,
  readError,
  seconds,
}: {
  form: Form
  writer: RoleEditWriter
  onClose: () => void
  readError: unknown
  seconds: number
}) {
  const invalid = form.draft.invalidPermissions || Boolean(form.unavailable.length)
  return (
    <form
      noValidate
      aria-label={m.keylo_role_edit()}
      className="content-indent grid min-w-0 gap-4"
      onSubmit={(event) => {
        event.preventDefault()
        form.startReview()
      }}
    >
      {form.stale && <ChangedVersion form={form} error={readError} seconds={seconds} />}
      <Field
        name="role_edit_name"
        label={m.keylo_role_create_name()}
        required
        value={form.draft.name}
        disabled={form.busy}
        error={
          form.draft.invalidName
            ? m.keylo_role_create_name_invalid()
            : form.nameConflict
              ? m.keylo_role_create_name_conflict()
              : undefined
        }
        onChange={(event) => form.changeName(event.target.value)}
      />
      <fieldset className="grid min-w-0 gap-2">
        <legend className="text-sm font-medium">{m.keylo_role_create_permissions()}</legend>
        {invalid && (
          <p id="role-edit-permissions-error" role="alert" className="text-destructive text-sm">
            {form.unavailable.length
              ? m.keylo_role_edit_unavailable_permission()
              : m.keylo_role_create_permissions_required()}
          </p>
        )}
        <div className="relative max-h-[38dvh] min-w-0 overflow-y-auto p-1">
          <PermissionChoices
            permissions={[...form.catalog, ...form.unavailable]}
            selected={form.draft.permissions}
            invalid={invalid}
            disabled={form.busy}
            onToggle={form.draft.toggle}
            idPrefix="role_edit"
            errorId="role-edit-permissions-error"
          />
        </div>
      </fieldset>
      <BusinessWriteNotice writer={writer} />
      <DialogFooter>
        <Button type="button" variant="outline" disabled={writer.feedback.busy} onClick={onClose}>
          {m.keylo_cancel()}
        </Button>
        {form.stale ? (
          <Button type="button" disabled={form.busy || !form.latest} onClick={form.recheck}>
            {m.keylo_role_edit_recheck()}
          </Button>
        ) : (
          <Button type="submit" disabled={form.busy}>
            {m.keylo_role_edit_review()}
          </Button>
        )}
      </DialogFooter>
    </form>
  )
}
