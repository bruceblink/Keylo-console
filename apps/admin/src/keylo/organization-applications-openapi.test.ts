import { describe, expect, it } from 'vitest'

import { dereference, example, located, spec, specification } from './openapi-pairing'
import {
  applicationCreateSchema,
  applicationDetailSchema,
  applicationStatusUpdateSchema,
  applicationUpdateSchema,
  organizationApplicationPageSchema,
} from './organization-application-contracts'

describe.skipIf(!specification)('组织应用目录配对规格', () => {
  it('核对组织权限、查询和响应字段', () => {
    const { path, method, operation } = located('listOrganizationApplications')
    expect({ path, method }).toEqual({
      path: '/organizations/{organization_id}/applications',
      method: 'get',
    })
    expect(operation).toMatchObject({
      'x-access-scope': 'organization',
      'x-required-permission': 'organization.applications.read',
      security: [{ sessionCookie: [] }],
    })
    const parameters = operation.parameters ?? []
    expect(parameters.slice(0, 2).map((p) => p.$ref)).toEqual([
      '#/components/parameters/Page',
      '#/components/parameters/PageSize',
    ])
    expect(parameters.slice(2)).toMatchObject([
      { name: 'q', in: 'query', schema: { 'x-trimmed-max-length': 100 } },
      {
        name: 'status',
        in: 'query',
        schema: { $ref: '#/components/schemas/OrganizationApplicationStatus' },
      },
    ])
    expect(spec().components.schemas.OrganizationApplication).toMatchObject({
      additionalProperties: false,
      required: ['id', 'name', 'slug', 'kind', 'status'],
      properties: { kind: { enum: ['web', 'api', 'worker'] } },
    })
    expect(spec().components.schemas.OrganizationApplicationStatus.enum).toEqual([
      'active',
      'disabled',
      'archived',
    ])
    for (const status of ['200', '400', '401', '403', '404', '429', '503']) {
      expect(dereference(operation.responses[status]!)).toBeDefined()
    }
    expect(
      organizationApplicationPageSchema.parse(example(operation.responses['200']!)),
    ).toBeDefined()
  })

  it('核对生命周期权限、强版本、写入保护和示例', () => {
    const base = '/organizations/{organization_id}/applications'
    for (const [id, path, method, permission, additional, status] of [
      ['createOrganizationApplication', base, 'post', 'write', 'read', '201'],
      ['getOrganizationApplication', `${base}/{application_id}`, 'get', 'read', 'write', '200'],
      ['replaceOrganizationApplication', `${base}/{application_id}`, 'put', 'write', 'read', '200'],
      [
        'replaceOrganizationApplicationStatus',
        `${base}/{application_id}/status`,
        'put',
        'write',
        'read',
        '200',
      ],
    ] as const) {
      const locatedOperation = located(id)
      const { operation } = locatedOperation
      expect(locatedOperation).toMatchObject({ path, method })
      expect(operation).toMatchObject({
        'x-access-scope': 'organization',
        'x-required-permission': `organization.applications.${permission}`,
        'x-additional-required-permissions': [`organization.applications.${additional}`],
        security: [{ sessionCookie: [] }],
      })
      expect(dereference(operation.responses[status]!).headers?.ETag).toMatchObject({
        required: true,
        schema: { type: 'string', pattern: '^"[0-9a-f]{64}"$' },
      })
      expect(applicationDetailSchema.parse(example(operation.responses[status]!))).toBeDefined()
      const headers = {
        get: undefined,
        post: ['Origin', 'Idempotency-Key', 'X-Step-Up-Proof'],
        put: ['Origin', 'If-Match', 'Idempotency-Key', 'X-Step-Up-Proof'],
      }
      const errors = {
        get: ['400', '401', '403', '404', '429', '503'],
        post: ['400', '401', '403', '404', '409', '410', '428', '429', '503'],
        put: ['400', '401', '403', '404', '409', '410', '412', '428', '429', '503'],
      }
      expect(operation.parameters?.map(dereference).map((parameter) => parameter.name)).toEqual(
        headers[method],
      )
      expect(Object.keys(operation.responses)).toEqual(expect.arrayContaining(errors[method]))
    }
    const body = (id: string) => example(located(id).operation.requestBody!)
    expect(applicationCreateSchema.parse(body('createOrganizationApplication'))).toBeDefined()
    expect(applicationUpdateSchema.parse(body('replaceOrganizationApplication'))).toBeDefined()
    expect(
      applicationStatusUpdateSchema.parse(body('replaceOrganizationApplicationStatus')),
    ).toBeDefined()
    expect(spec().components.schemas.OrganizationApplicationUpdate.required).toEqual([
      'name',
      'kind',
      'description',
      'contact_email',
      'api_base_url',
    ])
  })
})
