import { describe, expect, it, vi } from 'vitest'

import { KeyloClient } from './client'
import { departmentInputSchema, departmentSchema } from './department-contracts'

const etag = `"${'a'.repeat(64)}"`
const operation = 'operation-1234567890'
const bootstrap = {
  installation: 'ready',
  mode: 'standalone-admin',
  site_name: 'Keylo',
  public_url: null,
  mfa_setup_available: true,
  mfa_setup_required: false,
  modules: [],
  login_methods: ['password'],
  api_version: '1',
  csrf_token: 'csrf',
}
const input = { code: 'ENG', name: '研发部', parent_id: null, sort_order: 1 }
const department = { ...input, id: 'dept-1', parent_name: null, status: 'active', child_count: 0 }
const versioned = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { ETag: etag } })

describe('组织部门接口', () => {
  it('读取历史长文本并严格限制新写入', () => {
    const long = {
      ...department,
      code: 'C'.repeat(100),
      name: '名'.repeat(200),
      parent_name: '上'.repeat(200),
    }
    expect(departmentSchema.safeParse(long).success).toBe(true)
    expect(departmentInputSchema.safeParse({ ...input, code: long.code }).success).toBe(false)
    expect(departmentInputSchema.safeParse({ ...input, name: long.name }).success).toBe(false)
    for (const value of ['', ' ', 'A\nB', 'A\u0000B']) {
      expect(departmentInputSchema.safeParse({ ...input, name: value }).success).toBe(false)
    }
    expect(departmentInputSchema.safeParse({ ...input, sort_order: -1 }).success).toBe(false)
    expect(departmentInputSchema.safeParse({ ...input, sort_order: 2147483648 }).success).toBe(
      false,
    )
    expect(departmentInputSchema.safeParse({ ...input, parent_id: '' }).success).toBe(false)
  })

  it('直接调用组织部门查询、创建、替换和启停接口', async () => {
    const disabled = { ...department, status: 'disabled' }
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json(bootstrap))
      .mockResolvedValueOnce(
        Response.json({
          items: [department],
          pagination: { page: 1, page_size: 20, total: 1, total_pages: 1 },
        }),
      )
      .mockResolvedValueOnce(versioned(department))
      .mockResolvedValueOnce(versioned(department, 201))
      .mockResolvedValueOnce(versioned(department))
      .mockResolvedValueOnce(versioned(disabled))
    const client = new KeyloClient(fetcher)
    await client.bootstrap()
    await client.listOrganizationDepartments('org', {
      page: 1,
      page_size: 20,
      q: '研发',
      status: 'active',
      parent_id: 'parent',
    })
    expect(fetcher.mock.calls[1]![0]).toBe(
      '/api/v1/organizations/org/departments?page=1&page_size=20&q=%E7%A0%94%E5%8F%91&status=active&parent_id=parent',
    )
    await expect(client.getOrganizationDepartment('org', 'dept-1')).resolves.toEqual({
      data: department,
      etag,
    })
    await client.createOrganizationDepartment('org', input, operation, 'proof')
    await client.replaceOrganizationDepartment('org', 'dept-1', input, etag, operation, 'proof')
    await client.replaceOrganizationDepartmentStatus(
      'org',
      'dept-1',
      'disabled',
      etag,
      operation,
      'proof',
    )
    expect(fetcher.mock.calls[3]![0]).toBe('/api/v1/organizations/org/departments')
    expect(fetcher.mock.calls[4]![0]).toBe('/api/v1/organizations/org/departments/dept-1')
    expect(fetcher.mock.calls[5]![0]).toBe('/api/v1/organizations/org/departments/dept-1/status')
    const headers = new Headers(fetcher.mock.calls[5]![1]?.headers)
    expect(headers.get('If-Match')).toBe(etag)
    expect(headers.get('Idempotency-Key')).toBe(operation)
    expect(headers.get('X-Step-Up-Proof')).toBe('proof')
    expect(headers.get('X-CSRF-Token')).toBe('csrf')
    expect(fetcher.mock.calls[5]![1]?.body).toBe('{"status":"disabled"}')
  })

  it('拒绝空单项 ID、弱版本和不匹配的响应', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json(bootstrap))
      .mockResolvedValueOnce(versioned({ ...department, id: 'other' }))
      .mockResolvedValueOnce(Response.json(department))
    const client = new KeyloClient(fetcher)
    await client.bootstrap()
    await expect(client.getOrganizationDepartment('org', '')).rejects.toMatchObject({
      code: 'invalid_path',
    })
    await expect(client.getOrganizationDepartment('org', 'dept-1')).rejects.toMatchObject({
      code: 'invalid_response',
    })
    await expect(client.getOrganizationDepartment('org', 'dept-1')).rejects.toMatchObject({
      code: 'invalid_response',
    })
    await expect(
      client.replaceOrganizationDepartmentStatus(
        'org',
        'dept-1',
        'disabled',
        'W/"weak"',
        operation,
      ),
    ).rejects.toMatchObject({ code: 'invalid_etag' })
    expect(fetcher).toHaveBeenCalledTimes(3)
  })
})
