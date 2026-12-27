import { useEffect, useState } from 'react'

import { type useBusinessWrite } from './business-write'
import { KeyloError, keyloClient } from './client'
import type { OrganizationPermission } from './contracts'
import { useFieldFocus } from './feedback'
import { createRoleSchema, type RoleEditContext } from './role-create-contracts'

export type EditVersion = { data: RoleEditContext; etag: string }
export type RoleEditWriter = ReturnType<typeof useBusinessWrite>

function useRoleDraft(initial: EditVersion) {
  const [name, setName] = useState(initial.data.role.name)
  const [permissions, setPermissions] = useState(initial.data.role.permissions)
  const [invalidName, setInvalidName] = useState(false)
  const [invalidPermissions, setInvalidPermissions] = useState(false)
  const focusField = useFieldFocus()
  function toggle(permission: OrganizationPermission) {
    setPermissions((current) =>
      current.includes(permission)
        ? current.filter((p) => p !== permission)
        : [...current, permission],
    )
    setInvalidPermissions(false)
  }
  function validate(catalog: OrganizationPermission[]) {
    const validName = createRoleSchema.shape.name.safeParse(name).success
    const validPermissions = permissions.length > 0 && permissions.every((p) => catalog.includes(p))
    setInvalidName(!validName)
    setInvalidPermissions(!validPermissions)
    if (!validName || !validPermissions) {
      focusField(!validName ? 'role_edit_name' : 'role_edit_permission_0')
      return undefined
    }
    const parsed = createRoleSchema.safeParse({ name, permissions })
    return parsed.success ? parsed.data : undefined
  }
  return {
    name,
    permissions,
    invalidName,
    invalidPermissions,
    toggle,
    validate,
    focusName: () => focusField('role_edit_name'),
    changeName: (value: string) => {
      setName(value)
      setInvalidName(false)
    },
  }
}

/** 冲突时保留草稿；只有用户核对最新版本后才允许再次保存。 */
export function useRoleEditState({
  initial,
  reload,
  writer,
  organizationId,
  roleId,
  onEdited,
  readError,
}: {
  initial: EditVersion
  reload: () => Promise<EditVersion | undefined>
  writer: RoleEditWriter
  organizationId: string
  roleId: string
  onEdited: (id?: string) => void
  readError: unknown
}) {
  const draft = useRoleDraft(initial)
  const [base, setBase] = useState(initial)
  const [latest, setLatest] = useState<EditVersion>()
  const [stale, setStale] = useState(false)
  const [review, setReview] = useState(false)
  const nameConflict =
    (writer.feedback.error instanceof KeyloError &&
      writer.feedback.error.code === 'role_name_conflict') ||
    (writer.notice?.result.status === 'failed' &&
      writer.notice.result.operation.error.code === 'role_name_conflict')
  const denied =
    (readError instanceof KeyloError && [401, 403, 404].includes(readError.status)) ||
    (writer.feedback.error instanceof KeyloError &&
      [401, 403, 404].includes(writer.feedback.error.status))
  const catalog: OrganizationPermission[] = (latest ?? base).data.delegable_permissions
  const unavailable = draft.permissions.filter((p) => !catalog.includes(p))
  const busy = writer.feedback.busy || writer.blocked
  useEffect(() => {
    if (nameConflict) {
      document.getElementById('keylo-role_edit_name')?.focus()
    }
  }, [nameConflict])
  async function reloadConflict() {
    setReview(false)
    setStale(true)
    setLatest(await reload())
  }
  function recheck() {
    if (!latest || !draft.validate(catalog)) {
      return
    }
    setBase(latest)
    setLatest(undefined)
    setStale(false)
    writer.clear()
    setReview(true)
  }
  function startReview() {
    if (!busy && !stale && draft.validate(catalog)) {
      setReview(true)
    }
  }
  function save() {
    if (stale || busy || denied) {
      return
    }
    const input = draft.validate(catalog)
    if (!input) {
      setReview(false)
      return
    }
    writer.submit(
      (operation, proof) =>
        keyloClient.replaceOrganizationRole(
          organizationId,
          roleId,
          input,
          base.etag,
          operation,
          proof,
        ),
      { onSuccess: () => onEdited(roleId), onConflict: reloadConflict, onVerification: () => {} },
    )
  }
  return {
    draft,
    base,
    latest,
    stale,
    denied,
    catalog,
    unavailable,
    busy,
    nameConflict,
    reviewing: review && !nameConflict,
    back: () => {
      setReview(false)
      draft.focusName()
    },
    startReview,
    recheck,
    save,
    retryLatest: async () => setLatest(await reload()),
    changeName: (value: string) => {
      draft.changeName(value)
      if (nameConflict) {
        setReview(false)
        writer.clear()
      }
    },
  }
}
