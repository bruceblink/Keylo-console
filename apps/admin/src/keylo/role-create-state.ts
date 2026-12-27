import { useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'

import type { useBusinessWrite } from './business-write'
import { KeyloError, keyloClient } from './client'
import type { OrganizationPermission } from './contracts'
import { useFieldFocus, useRetrySeconds } from './feedback'
import { organizationKey, readOrganization } from './member-queries'
import { useOrgAccess } from './org-access'
import { createRoleSchema } from './role-create-contracts'
import { useKeylo } from './store'

export type RoleWriter = ReturnType<typeof useBusinessWrite>

export function useRoleCreate(
  organizationId: string,
  writer: RoleWriter,
  onCreated: (id: string) => void,
) {
  const { can, handleError } = useOrgAccess()
  const allowed = can('organization.roles.read') && can('organization.roles.create')
  const version = useKeylo((state) => state.scopeVersion)
  const query = useQuery({
    queryKey: [...organizationKey(organizationId), 'roles', 'permissions', version],
    queryFn: ({ signal }) =>
      readOrganization(
        () => keyloClient.listOrganizationRolePermissions(organizationId, signal),
        handleError,
      ),
    enabled: allowed,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })
  const seconds = useRetrySeconds(query.error, query.errorUpdatedAt)
  const [name, setName] = useState('')
  const [permissions, setPermissions] = useState<OrganizationPermission[]>([])
  const [invalidName, setInvalidName] = useState(false)
  const [invalidPermissions, setInvalidPermissions] = useState(false)
  const focusField = useFieldFocus()
  const conflict =
    (writer.feedback.error instanceof KeyloError &&
      writer.feedback.error.code === 'role_name_conflict') ||
    (writer.notice?.result.status === 'failed' &&
      writer.notice.result.operation.error.code === 'role_name_conflict')
  useEffect(() => {
    if (conflict) {
      document.getElementById('keylo-role_create_name')?.focus()
    }
  }, [conflict])
  const catalog: OrganizationPermission[] =
    allowed && !query.error ? (query.data?.permissions ?? []) : []
  const selected = permissions.filter((permission) => catalog.includes(permission))

  function changeName(value: string) {
    setName(value)
    setInvalidName(false)
    if (conflict) {
      writer.clear()
    }
  }

  function toggle(permission: OrganizationPermission) {
    setPermissions((current) =>
      current.includes(permission)
        ? current.filter((p) => p !== permission)
        : [...current, permission],
    )
    setInvalidPermissions(false)
  }

  function submit() {
    if (!allowed || !query.isSuccess || writer.blocked || writer.feedback.busy) {
      return
    }
    const validName = createRoleSchema.shape.name.safeParse(name).success
    setInvalidName(!validName)
    setInvalidPermissions(!selected.length)
    if (!validName || !selected.length) {
      focusField(!validName ? 'role_create_name' : 'role_create_permission_0')
      return
    }
    const parsed = createRoleSchema.safeParse({ name, permissions: selected })
    if (!parsed.success) {
      return
    }
    let createdId: string | undefined
    writer.submit(
      async (operation, proof) => {
        const role = await keyloClient.createOrganizationRole(
          organizationId,
          parsed.data,
          operation,
          proof,
        )
        createdId = role.id
        return role
      },
      {
        onSuccess: (resourceId) => {
          const id = resourceId ?? createdId
          if (id) {
            onCreated(id)
          }
        },
        onConflict: () => query.refetch(),
        onVerification: () => {},
      },
    )
  }
  return {
    allowed,
    query,
    seconds,
    name,
    changeName,
    selected,
    catalog,
    toggle,
    submit,
    invalidName,
    invalidPermissions,
    conflict,
  }
}
