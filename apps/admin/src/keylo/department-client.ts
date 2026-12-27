import {
  inputValue,
  organizationPath,
  requireValue,
  segment,
  strongEtag,
  writeHeaders,
} from './business-client-support'
import {
  departmentInputSchema,
  departmentPageSchema,
  departmentQuerySchema,
  departmentSchema,
  departmentStatusSchema,
  type DepartmentInput,
  type DepartmentQuery,
  type DepartmentStatus,
} from './department-contracts'
import { RoleClient } from './role-client'

function departmentPath(org: string) {
  return `${organizationPath(org)}/departments`
}

function departmentItemPath(org: string, id: string) {
  return `${departmentPath(org)}/${segment(id)}`
}

function departmentQuery(params: DepartmentQuery) {
  const values = inputValue(departmentQuerySchema, params)
  const query = new URLSearchParams()
  for (const key of ['page', 'page_size', 'q', 'status', 'parent_id'] as const) {
    const value = values[key]
    if (value !== undefined) {
      query.set(key, String(value))
    }
  }
  return `?${query}`
}

/** 部门响应核对目标和写入内容，版本由服务端强 ETag 提供。 */
export abstract class DepartmentClient extends RoleClient {
  async listOrganizationDepartments(org: string, params: DepartmentQuery, signal?: AbortSignal) {
    const { data } = await this.request(
      departmentPath(org) + departmentQuery(params),
      departmentPageSchema,
      'GET',
      undefined,
      45000,
      [200],
      { signal },
    )
    return data
  }

  async getOrganizationDepartment(org: string, id: string, signal?: AbortSignal) {
    const { data, headers } = await this.request(
      departmentItemPath(org, id),
      departmentSchema,
      'GET',
      undefined,
      45000,
      [200],
      { signal },
    )
    requireValue(data.id === id)
    return { data, etag: strongEtag(headers) }
  }

  async createOrganizationDepartment(
    org: string,
    input: DepartmentInput,
    operation: string,
    proof?: string,
  ) {
    const body = inputValue(departmentInputSchema, input)
    const { data, headers } = await this.request(
      departmentPath(org),
      departmentSchema,
      'POST',
      body,
      45000,
      [201],
      { headers: writeHeaders(operation, proof) },
    )
    requireValue(
      data.code === body.code &&
        data.name === body.name &&
        data.parent_id === body.parent_id &&
        data.sort_order === body.sort_order &&
        data.status === 'active',
    )
    return { data, etag: strongEtag(headers) }
  }

  async replaceOrganizationDepartment(
    org: string,
    id: string,
    input: DepartmentInput,
    etag: string,
    operation: string,
    proof?: string,
  ) {
    const body = inputValue(departmentInputSchema, input)
    const { data, headers } = await this.request(
      departmentItemPath(org, id),
      departmentSchema,
      'PUT',
      body,
      45000,
      [200],
      { headers: writeHeaders(operation, proof, etag) },
    )
    requireValue(
      data.id === id &&
        data.code === body.code &&
        data.name === body.name &&
        data.parent_id === body.parent_id &&
        data.sort_order === body.sort_order,
    )
    return { data, etag: strongEtag(headers) }
  }

  async replaceOrganizationDepartmentStatus(
    org: string,
    id: string,
    status: DepartmentStatus,
    etag: string,
    operation: string,
    proof?: string,
  ) {
    const body = inputValue(departmentStatusSchema, { status })
    const { data, headers } = await this.request(
      `${departmentItemPath(org, id)}/status`,
      departmentSchema,
      'PUT',
      body,
      45000,
      [200],
      { headers: writeHeaders(operation, proof, etag) },
    )
    requireValue(data.id === id && data.status === status)
    return { data, etag: strongEtag(headers) }
  }
}
