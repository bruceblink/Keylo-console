import { BusinessClient } from './business-client'
import {
  inputValue,
  localError,
  organizationPath,
  requireValue,
  writeHeaders,
} from './business-client-support'
import { roleSchema } from './contracts'
import {
  createRoleSchema,
  rolePermissionsSchema,
  type CreateRoleInput,
} from './role-create-contracts'

/** 组织角色创建只接受服务端目录中的权限，返回结果须匹配原请求。 */
export abstract class RoleClient extends BusinessClient {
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
        data.name === body.name &&
        data.permissions.length === sorted.length &&
        [...data.permissions].sort().every((permission, index) => permission === sorted[index]),
    )
    return data
  }
}
