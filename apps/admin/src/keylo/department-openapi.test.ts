import { describe, expect, it } from 'vitest'

import type { Department } from './department-contracts'
import { dereference, example, located, request, scenario, specification } from './openapi-pairing'

describe.skipIf(!specification)('组织部门接口配对', () => {
  it('核对读取、写入权限和版本约定', () => {
    for (const [id, permission] of [
      ['listOrganizationDepartments', 'organization.departments.read'],
      ['getOrganizationDepartment', 'organization.departments.read'],
      ['createOrganizationDepartment', 'organization.departments.write'],
      ['replaceOrganizationDepartment', 'organization.departments.write'],
      ['replaceOrganizationDepartmentStatus', 'organization.departments.write'],
    ] as const) {
      const { operation } = located(id)
      expect(operation['x-access-scope']).toBe('organization')
      expect(operation['x-required-permission']).toBe(permission)
    }
    for (const [id, versioned] of [
      ['createOrganizationDepartment', false],
      ['replaceOrganizationDepartment', true],
      ['replaceOrganizationDepartmentStatus', true],
    ] as const) {
      const { operation } = located(id)
      const headers = operation.parameters?.map(dereference).map((p) => p.name)
      expect(headers).toContain('Idempotency-Key')
      expect(headers).toContain('Origin')
      expect(headers?.includes('If-Match')).toBe(versioned)
    }
    for (const [id, status] of [
      ['createOrganizationDepartment', '201'],
      ['getOrganizationDepartment', '200'],
      ['replaceOrganizationDepartment', '200'],
      ['replaceOrganizationDepartmentStatus', '200'],
    ] as const) {
      const response = dereference(located(id).operation.responses[status]!)
      expect(response.headers?.ETag).toMatchObject({ required: true })
    }
  })

  it('使用规格中的部门请求和响应直接调用客户端', async () => {
    const { operation } = located('createOrganizationDepartment')
    const department = example(operation.responses['201']!) as Department
    const input = request<{ code: string; name: string; parent_id: null; sort_order: number }>(
      'createOrganizationDepartment',
    )
    const etag = `"${'a'.repeat(64)}"`
    const operationId = crypto.randomUUID()
    const { client, verifyCalls } = scenario([
      { id: 'getBootstrap', status: 200 },
      {
        id: 'createOrganizationDepartment',
        status: 201,
        pathParams: { organization_id: 'org-1' },
        headers: { 'Idempotency-Key': operationId },
        responseHeaders: { ETag: etag },
        json: department,
      },
    ])
    await client.bootstrap()
    await expect(client.createOrganizationDepartment('org-1', input, operationId)).resolves.toEqual(
      { data: department, etag },
    )
    verifyCalls()
  })
})
