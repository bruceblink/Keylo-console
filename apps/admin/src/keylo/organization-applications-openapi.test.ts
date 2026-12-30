import { describe, expect, it } from 'vitest'

import { dereference, example, located, spec, specification } from './openapi-pairing'
import { organizationApplicationPageSchema } from './organization-application-contracts'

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
})
