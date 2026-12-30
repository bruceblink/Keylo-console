import { describe, expect, it } from 'vitest'

import { auditPageSchema } from './contracts'
import { dereference, example, located, spec, specification } from './openapi-pairing'

describe.skipIf(!specification)('角色权限审计接口配对', () => {
  it('核对可选权限快照、历史名称和平台审计边界', () => {
    const schemas = spec().components.schemas
    const event = schemas.AuditEvent!
    expect(event).toMatchObject({ type: 'object', additionalProperties: false })
    expect(event.required).not.toContain('role_definition_change')
    expect(event.properties!.role_definition_change!.$ref).toBe(
      '#/components/schemas/AuditRoleDefinitionChange',
    )
    const change = dereference(event.properties!.role_definition_change!)
    expect(change).toMatchObject({
      type: 'object',
      additionalProperties: false,
      required: ['before', 'after'],
      properties: {
        before: { type: 'array', uniqueItems: true, items: { type: 'string', minLength: 1 } },
        after: { type: 'array', uniqueItems: true, items: { type: 'string', minLength: 1 } },
      },
    })
    expect(schemas.PlatformAuditEvent!.properties).not.toHaveProperty('role_definition_change')
    const operation = located('listOrganizationAuditEvents').operation
    const page = example(operation.responses['200']!) as { items: Record<string, unknown>[] }
    const changed: Record<string, unknown> = {
      ...page.items[0],
      action: 'role.replace',
      target_type: 'role',
      role_change: undefined,
      role_definition_change: { before: ['historical.permission'], after: [] },
    }
    delete changed.role_change
    expect(auditPageSchema.safeParse({ ...page, items: [changed] }).success).toBe(true)
  })
})
