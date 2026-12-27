import { BusinessClient } from './business-client'
import {
  inputValue,
  localError,
  organizationPath,
  requireValue,
  segment,
  strongEtag,
  writeHeaders,
} from './business-client-support'
import { roleSchema, roleStatusRequestSchema, type RoleStatus } from './contracts'
import {
  createRoleSchema,
  roleEditContextSchema,
  rolePermissionsSchema,
  type CreateRoleInput,
} from './role-create-contracts'

function rolePath(org: string, role: string) {
  if (/[\p{Cc}]/u.test(org) || /[\p{Cc}]/u.test(role)) {
    throw localError('invalid_path')
  }
  return `${organizationPath(org)}/roles/${segment(role)}`
}

/** 组织角色创建和编辑只接受可委派权限，返回结果须匹配原请求。 */
export abstract class RoleClient extends BusinessClient {
  async getOrganizationRoleEditContext(org: string, role: string, signal?: AbortSignal) {
    const { data, headers } = await this.request(
      `${rolePath(org, role)}/edit-context`,
      roleEditContextSchema,
      'GET',
      undefined,
      45000,
      [200],
      { signal },
    )
    requireValue(
      data.role.id === role &&
        data.role.owner_organization_id === org &&
        ((data.role.status === 'active' && data.role.grantable && data.role.removable) ||
          (data.role.status === 'disabled' &&
            !data.role.grantable &&
            !data.role.removable &&
            data.role.restriction_reason === 'role_disabled')) &&
        data.role.permissions.every((permission) =>
          data.delegable_permissions.some((item) => item === permission),
        ),
    )
    return { data, etag: strongEtag(headers) }
  }

  async replaceOrganizationRole(
    org: string,
    role: string,
    input: CreateRoleInput,
    etag: string,
    operationId: string,
    proof?: string,
  ) {
    const body = inputValue(createRoleSchema, input)
    if (!etag) {
      throw localError('invalid_etag')
    }
    const sorted = [...body.permissions].sort()
    const { data, headers } = await this.request(
      rolePath(org, role),
      roleSchema,
      'PUT',
      { ...body, permissions: sorted },
      45000,
      [200],
      { headers: writeHeaders(operationId, proof, etag) },
    )
    requireValue(
      data.id === role &&
        data.owner_organization_id === org &&
        data.status === 'active' &&
        data.name === body.name &&
        data.permissions.length === sorted.length &&
        [...data.permissions].sort().every((permission, index) => permission === sorted[index]),
    )
    return { data, etag: strongEtag(headers) }
  }

  async replaceOrganizationRoleStatus(
    org: string,
    role: string,
    status: RoleStatus,
    etag: string,
    operationId: string,
    proof?: string,
  ) {
    const body = inputValue(roleStatusRequestSchema, { status })
    if (!etag) {
      throw localError('invalid_etag')
    }
    const { data, headers } = await this.request(
      `${rolePath(org, role)}/status`,
      roleSchema,
      'PUT',
      body,
      45000,
      [200],
      { headers: writeHeaders(operationId, proof, etag) },
    )
    requireValue(
      data.id === role && data.owner_organization_id === org && data.status === body.status,
    )
    return { data, etag: strongEtag(headers) }
  }

  async listOrganizationRolePermissions(org: string, signal?: AbortSignal) {
    if (/[\p{Cc}]/u.test(org)) {
      throw localError('invalid_path')
    }
    const { data } = await this.request(
      `${organizationPath(org)}/role-permissions`,
      rolePermissionsSchema,
      'GET',
      undefined,
      45000,
      [200],
      { signal },
    )
    return data
  }

  async createOrganizationRole(
    org: string,
    input: CreateRoleInput,
    operationId: string,
    proof?: string,
  ) {
    const body = inputValue(createRoleSchema, input)
    if (/[\p{Cc}]/u.test(org)) {
      throw localError('invalid_path')
    }
    const sorted = [...body.permissions].sort()
    const { data } = await this.request(
      `${organizationPath(org)}/roles`,
      roleSchema,
      'POST',
      { ...body, permissions: sorted },
      45000,
      [201],
      { headers: writeHeaders(operationId, proof) },
    )
    requireValue(
      data.owner_organization_id === org &&
        data.status === 'active' &&
        data.name === body.name &&
        data.permissions.length === sorted.length &&
        [...data.permissions].sort().every((permission, index) => permission === sorted[index]),
    )
    return data
  }
}
