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
import {
  departmentInputSchema,
  type Department,
  type DepartmentInput,
  type DepartmentStatus,
} from './department-contracts'
import { DepartmentFields } from './department-fields'
import { ErrorNotice, useRetrySeconds } from './feedback'
import { useOrgAccess } from './org-access'

type Writer = ReturnType<typeof useBusinessWrite>
export type DepartmentVersion = { data: Department; etag: string }

/** 重新读取失败时保留版本冲突状态，权限撤销后停止重试。 */
function useDepartmentReload(organizationId: string) {
  const { handleError } = useOrgAccess()
  const [error, setError] = useState<unknown>()
  const [errorAt, setErrorAt] = useState(0)
  const [loading, setLoading] = useState(false)
  const seconds = useRetrySeconds(error, errorAt)
  const denied = error instanceof KeyloError && [401, 403, 404].includes(error.status)
  async function reload(id: string) {
    if (loading || denied || seconds) {
      return undefined
    }
    setLoading(true)
    try {
      const version = await keyloClient.getOrganizationDepartment(organizationId, id)
      setError(undefined)
      return version
    } catch (cause) {
      setError(cause)
      setErrorAt(Date.now())
      await handleError(cause)
      return undefined
    } finally {
      setLoading(false)
    }
  }
  return { reload, error, seconds, denied, loading }
}

function ReloadNotice({ reload }: { reload: ReturnType<typeof useDepartmentReload> }) {
  return reload.error ? <ErrorNotice error={reload.error} seconds={reload.seconds} /> : null
}

function writeError(writer: Writer) {
  if (writer.feedback.error instanceof KeyloError) {
    return writer.feedback.error.code
  }
  return writer.notice?.result.status === 'failed'
    ? writer.notice.result.operation.error.code
    : undefined
}

function DialogActions({
  writer,
  stale,
  recheck,
  onClose,
  label,
  disabled = false,
  retryDisabled = false,
}: {
  writer: Writer
  stale: boolean
  recheck: () => void
  onClose: () => void
  label: string
  disabled?: boolean
  retryDisabled?: boolean
}) {
  return (
    <>
      <BusinessWriteNotice writer={writer} />
      {stale && <p role="alert">{m.keylo_department_stale()}</p>}
      <DialogFooter>
        <Button type="button" variant="outline" disabled={writer.feedback.busy} onClick={onClose}>
          {m.keylo_cancel()}
        </Button>
        {stale ? (
          <Button
            key="recheck"
            type="button"
            disabled={writer.feedback.busy || writer.blocked || retryDisabled}
            onClick={(event) => {
              event.preventDefault()
              recheck()
            }}
          >
            {m.keylo_department_recheck()}
          </Button>
        ) : (
          <Button
            key="submit"
            type="submit"
            disabled={writer.feedback.busy || writer.blocked || disabled}
          >
            {label}
          </Button>
        )}
      </DialogFooter>
    </>
  )
}

/** 新建与编辑共用完整字段。版本冲突后须重新读取最新字段，再填写变更。 */
type DepartmentEditOptions = {
  organizationId: string
  initial?: DepartmentVersion
  parent?: Department
  writer: Writer
  onClose: () => void
  onDone: (id?: string) => void
}

function useDepartmentEdit({
  organizationId,
  initial,
  parent,
  writer,
  onDone,
}: DepartmentEditOptions) {
  const [version, setVersion] = useState(initial)
  const [code, setCode] = useState(initial?.data.code ?? '')
  const [name, setName] = useState(initial?.data.name ?? '')
  const [parentId, setParentId] = useState(initial?.data.parent_id ?? parent?.id ?? null)
  const [parentName, setParentName] = useState(initial?.data.parent_name ?? parent?.name ?? null)
  const [sort, setSort] = useState(String(initial?.data.sort_order ?? 0))
  const [invalid, setInvalid] = useState(false)
  const [stale, setStale] = useState(false)
  const [reloaded, setReloaded] = useState(false)
  const reload = useDepartmentReload(organizationId)
  const disabled = version?.data.status === 'disabled'
  const codeConflict = writeError(writer) === 'conflict'

  async function recheck() {
    if (!version) {
      return
    }
    const latest = await reload.reload(version.data.id)
    if (!latest) {
      return
    }
    setVersion(latest)
    setCode(latest.data.code)
    setName(latest.data.name)
    setParentId(latest.data.parent_id)
    setParentName(latest.data.parent_name)
    setSort(String(latest.data.sort_order))
    setStale(false)
    setReloaded(true)
    writer.clear()
  }

  function submit() {
    if (stale || disabled || reload.error || reload.loading) {
      return
    }
    const parsed = departmentInputSchema.safeParse({
      code: code.trim(),
      name: name.trim(),
      parent_id: parentId,
      sort_order: /^\d+$/.test(sort) ? Number(sort) : NaN,
    })
    setInvalid(!parsed.success)
    if (!parsed.success || writer.blocked || writer.feedback.busy) {
      return
    }
    const value: DepartmentInput = parsed.data
    let id = version?.data.id
    writer.submit(
      async (operation, proof) => {
        const result = version
          ? await keyloClient.replaceOrganizationDepartment(
              organizationId,
              version.data.id,
              value,
              version.etag,
              operation,
              proof,
            )
          : await keyloClient.createOrganizationDepartment(organizationId, value, operation, proof)
        id = result.data.id
        return result
      },
      {
        onSuccess: (recovered) => onDone(recovered ?? id),
        onConflict: async () => setStale(true),
        onVerification: () => {},
      },
    )
  }
  return {
    version,
    code,
    name,
    parentId,
    parentName,
    sort,
    invalid,
    stale,
    reloaded,
    reload,
    disabled,
    codeConflict,
    setCode,
    setName,
    setParentId,
    setParentName,
    setSort,
    recheck,
    submit,
  }
}

export function DepartmentEditDialog(props: DepartmentEditOptions) {
  const { organizationId, writer, onClose } = props
  const {
    version,
    code,
    name,
    parentId,
    parentName,
    sort,
    invalid,
    stale,
    reloaded,
    reload,
    disabled,
    codeConflict,
    setCode,
    setName,
    setParentId,
    setParentName,
    setSort,
    recheck,
    submit,
  } = useDepartmentEdit(props)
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
          <DialogTitle>
            {version ? m.keylo_department_edit() : m.keylo_department_create()}
          </DialogTitle>
          <DialogDescription>{m.keylo_departments_description()}</DialogDescription>
        </DialogHeader>
        <form
          className="content-indent grid min-w-0 gap-4"
          onSubmit={(event) => {
            event.preventDefault()
            submit()
          }}
        >
          <DepartmentFields
            organizationId={organizationId}
            exclude={version?.data.id}
            code={code}
            name={name}
            parentId={parentId}
            parentName={parentName}
            sort={sort}
            disabled={writer.blocked || disabled || reload.loading || reload.denied}
            onCode={(value) => {
              setCode(value)
              if (codeConflict) {
                writer.clear()
              }
            }}
            onName={setName}
            onParent={(id, label) => {
              setParentId(id)
              setParentName(label)
            }}
            onSort={setSort}
          />
          {invalid && (
            <p role="alert" className="text-destructive text-sm">
              {m.keylo_department_invalid()}
            </p>
          )}
          <ReloadNotice reload={reload} />
          {reloaded && !disabled && (
            <p role="status" className="text-muted-foreground text-sm">
              {m.keylo_department_reloaded()}
            </p>
          )}
          {disabled && <p role="alert">{m.keylo_department_edit_disabled()}</p>}
          <DialogActions
            writer={writer}
            stale={stale}
            recheck={() => void recheck()}
            disabled={disabled || Boolean(reload.error) || reload.loading}
            retryDisabled={reload.denied || Boolean(reload.seconds) || reload.loading}
            onClose={onClose}
            label={version ? m.keylo_department_save() : m.keylo_department_create_confirm()}
          />
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function DepartmentStatusDialog({
  organizationId,
  initial,
  intent,
  writer,
  onClose,
  onDone,
}: {
  organizationId: string
  initial: DepartmentVersion
  intent: DepartmentStatus
  writer: Writer
  onClose: () => void
  onDone: (id?: string) => void
}) {
  const [version, setVersion] = useState(initial)
  const [stale, setStale] = useState(false)
  const reload = useDepartmentReload(organizationId)
  async function recheck() {
    const latest = await reload.reload(version.data.id)
    if (!latest) {
      return
    }
    setVersion(latest)
    setStale(false)
    writer.clear()
  }
  function submit() {
    if (
      stale ||
      reload.error ||
      reload.loading ||
      writer.blocked ||
      writer.feedback.busy ||
      version.data.status === intent
    ) {
      return
    }
    writer.submit(
      (operation, proof) =>
        keyloClient.replaceOrganizationDepartmentStatus(
          organizationId,
          version.data.id,
          intent,
          version.etag,
          operation,
          proof,
        ),
      {
        onSuccess: (recovered) => onDone(recovered ?? version.data.id),
        onConflict: async () => setStale(true),
        onVerification: () => {},
      },
    )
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
      <DialogContent className="max-h-[calc(100dvh-2rem)] min-w-0 overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {intent === 'active' ? m.keylo_department_enable() : m.keylo_department_disable()}
          </DialogTitle>
          <DialogDescription>{m.keylo_department_status_description()}</DialogDescription>
        </DialogHeader>
        <form
          className="content-indent grid gap-3"
          onSubmit={(event) => {
            event.preventDefault()
            submit()
          }}
        >
          <p className="font-medium wrap-anywhere">{version.data.name}</p>
          <p className="text-sm">
            {m.keylo_department_children()} · {version.data.child_count}
          </p>
          <ReloadNotice reload={reload} />
          {version.data.status === intent && (
            <p role="status">{m.keylo_department_status_achieved()}</p>
          )}
          <DialogActions
            writer={writer}
            stale={stale}
            disabled={version.data.status === intent || Boolean(reload.error) || reload.loading}
            retryDisabled={reload.denied || Boolean(reload.seconds) || reload.loading}
            recheck={() => void recheck()}
            onClose={onClose}
            label={
              intent === 'active'
                ? m.keylo_department_confirm_enable()
                : m.keylo_department_confirm_disable()
            }
          />
        </form>
      </DialogContent>
    </Dialog>
  )
}
