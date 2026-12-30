import { describe, expect, it } from 'vitest'

import {
  applicationOidcRead,
  applicationOidcSecret,
  oidcClientCreate,
  oidcClientUpdate,
} from './application-oidc-contracts'
import { dereference, example, located, spec, specification } from './openapi-pairing'

describe.skipIf(!specification)('应用 OIDC 配对规格', () => {
  it('核对权限、版本、写入保护和请求结构', () => {
    const base = '/organizations/{organization_id}/applications/{application_id}/oidc-client'
    for (const [id, method, suffix, status] of [
      ['getApplicationOidcClient', 'get', '', '200'],
      ['createApplicationOidcClient', 'post', '', '201'],
      ['replaceApplicationOidcClient', 'put', '', '200'],
      ['rotateApplicationOidcClientSecret', 'post', '/rotate-secret', '200'],
    ] as const) {
      const entry = located(id)
      const read = method === 'get'
      expect(entry).toMatchObject({ path: base + suffix, method })
      expect(entry.operation).toMatchObject({
        'x-access-scope': 'organization',
        'x-required-permission': `organization.oidc_clients.${read ? 'read' : 'write'}`,
        'x-additional-required-permissions': read
          ? ['organization.applications.read']
          : ['organization.applications.read', 'organization.oidc_clients.read'],
      })
      const response = dereference(entry.operation.responses[status]!)
      expect(response.headers?.ETag).toMatchObject({ required: true })
      expect(
        entry.operation.parameters?.map(dereference).map((parameter) => parameter.name) ?? [],
      ).toEqual(read ? [] : ['Origin', 'If-Match', 'Idempotency-Key', 'X-Step-Up-Proof'])
    }
    expect(spec().components.schemas.ApplicationOidcClient).toMatchObject({
      required: [
        'id',
        'client_id',
        'name',
        'description',
        'client_type',
        'redirect_uris',
        'grant_types',
        'scopes',
        'active',
        'scope_kind',
        'organization_id',
        'application_id',
      ],
    })
    expect(applicationOidcRead.safeParse({ client: null }).success).toBe(true)
    expect(applicationOidcSecret.safeParse({ client: null }).success).toBe(false)
  })
  it('解析创建和更新请求示例', () => {
    const create = located('createApplicationOidcClient').operation.requestBody!
    const update = located('replaceApplicationOidcClient').operation.requestBody!
    expect(oidcClientCreate.safeParse(example(create)).success).toBe(true)
    expect(oidcClientUpdate.safeParse(example(update)).success).toBe(true)
  })
})
