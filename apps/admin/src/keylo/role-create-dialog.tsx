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

import { BusinessWriteNotice } from './business-write'
import { Field } from './feedback'
import { RolePermissionField } from './role-create-permissions'
import { type RoleWriter, useRoleCreate } from './role-create-state'

export function RoleCreateDialog({
  organizationId,
  organizationName,
  writer,
  onClose,
  onCreated,
}: {
  organizationId: string
  organizationName: string
  writer: RoleWriter
  onClose: () => void
  onCreated: (id: string) => void
}) {
  const form = useRoleCreate(organizationId, writer, onCreated)
  if (!form.allowed) {
    return null
  }
  return (
    <Dialog
      open={!writer.verifying}
      onOpenChange={(open) => {
        if (!open && !writer.verifying && !writer.feedback.busy) {
          onClose()
        }
      }}
    >
      <DialogContent className="max-h-[calc(100dvh-2rem)] min-w-0 grid-rows-[auto_auto_minmax(0,1fr)] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{m.keylo_role_create()}</DialogTitle>
          <DialogDescription>{m.keylo_role_create_description()}</DialogDescription>
        </DialogHeader>
        <p className="min-w-0 text-sm font-medium wrap-anywhere">{organizationName}</p>
        <form
          noValidate
          className="content-indent grid min-h-0 min-w-0 grid-rows-[auto_minmax(0,1fr)_auto_auto] gap-4"
          onSubmit={(event) => {
            event.preventDefault()
            form.submit()
          }}
        >
          <Field
            name="role_create_name"
            label={m.keylo_role_create_name()}
            required
            value={form.name}
            disabled={writer.blocked}
            error={
              form.invalidName
                ? m.keylo_role_create_name_invalid()
                : form.conflict
                  ? m.keylo_role_create_name_conflict()
                  : undefined
            }
            onChange={(event) => form.changeName(event.target.value)}
          />
          <RolePermissionField form={form} disabled={writer.blocked} />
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
              type="submit"
              disabled={
                !form.query.isSuccess ||
                !form.catalog.length ||
                writer.blocked ||
                writer.feedback.busy ||
                Boolean(writer.feedback.seconds)
              }
            >
              {m.keylo_role_create_confirm()}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
