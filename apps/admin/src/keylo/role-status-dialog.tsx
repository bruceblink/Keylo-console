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
import type { RoleStatus } from './contracts'
import { ErrorNotice } from './feedback'
import type { RoleEditWriter } from './role-edit-state'
import { useRoleStatusState } from './role-status-state'

type StatusState = ReturnType<typeof useRoleStatusState>

function Impact({ name, count }: { name: string; count: number }) {
  return (
    <dl className="grid min-w-0 gap-3 text-sm">
      <div className="grid gap-1">
        <dt className="text-muted-foreground">{m.keylo_role_name()}</dt>
        <dd className="font-medium wrap-anywhere">{name}</dd>
      </div>
      <div className="grid gap-1">
        <dt className="text-muted-foreground">{m.keylo_role_edit_members()}</dt>
        <dd className="font-medium tabular-nums">{count}</dd>
      </div>
    </dl>
  )
}

function StatusActions({
  form,
  writer,
  intent,
  onClose,
}: {
  form: StatusState
  writer: RoleEditWriter
  intent: RoleStatus
  onClose: () => void
}) {
  const retry = form.stale || Boolean(form.error)
  return (
    <DialogFooter>
      <Button type="button" variant="outline" disabled={writer.feedback.busy} onClick={onClose}>
        {m.keylo_cancel()}
      </Button>
      {retry ? (
        !form.denied && (
          <Button
            type="button"
            disabled={
              form.fetching || Boolean(form.seconds) || writer.blocked || writer.feedback.busy
            }
            onClick={() => void form.recheck()}
          >
            {form.stale ? m.keylo_role_edit_recheck() : m.keylo_retry()}
          </Button>
        )
      ) : (
        <Button
          type="button"
          disabled={
            !form.data || form.changed || writer.blocked || writer.feedback.busy || form.fetching
          }
          onClick={form.confirm}
        >
          {intent === 'active' ? m.keylo_role_confirm_enable() : m.keylo_role_confirm_disable()}
        </Button>
      )}
    </DialogFooter>
  )
}

/** 确认时固定启停方向。版本变化后须重新读取影响范围。 */
export function RoleStatusDialog({
  organizationId,
  roleId,
  intent,
  writer,
  onDone,
  onClose,
}: {
  organizationId: string
  roleId: string
  intent: RoleStatus
  writer: RoleEditWriter
  onDone: () => void
  onClose: () => void
}) {
  const form = useRoleStatusState({ organizationId, roleId, intent, writer, onDone })
  return (
    <Dialog
      open={!writer.verifying}
      onOpenChange={(open) => {
        if (!open && !writer.verifying && !writer.feedback.busy) {
          onClose()
        }
      }}
    >
      <DialogContent className="max-h-[calc(100dvh-2rem)] min-w-0 overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {intent === 'active' ? m.keylo_role_enable() : m.keylo_role_disable()}
          </DialogTitle>
          <DialogDescription>
            {intent === 'active'
              ? m.keylo_role_enable_description()
              : m.keylo_role_disable_description()}
          </DialogDescription>
        </DialogHeader>
        <div className="content-indent grid gap-3">
          {form.data && (
            <Impact name={form.data.data.role.name} count={form.data.data.direct_member_count} />
          )}
          {form.loading && <p role="status">{m.keylo_loading()}</p>}
          {form.error && <ErrorNotice error={form.error} seconds={form.seconds} />}
          {(form.stale || form.changed) && <p role="alert">{m.keylo_role_status_changed()}</p>}
          <BusinessWriteNotice writer={writer} />
        </div>
        <StatusActions form={form} writer={writer} intent={intent} onClose={onClose} />
      </DialogContent>
    </Dialog>
  )
}
