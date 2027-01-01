import { describe, expect, it } from 'vitest'

import {
  invitationHistoryPageSchema,
  invitationHistoryStatusSchema,
} from './invitation-history-contracts'
import { located, spec, specification } from './openapi-pairing'

describe.skipIf(!specification)('本人邀请记录接口配对', () => {
  it('核对访问范围、查询参数和严格响应字段', () => {
    const { path, method, operation } = located('listOrganizationInvitations')
    expect(path).toBe('/organizations/{organization_id}/invitations')
    expect(method).toBe('get')
    expect(operation).toMatchObject({
      'x-access-scope': 'organization',
      'x-required-permission': 'organization.invitations.create',
      security: [{ sessionCookie: [] }],
    })
    expect(operation.parameters).toEqual([
      { $ref: '#/components/parameters/Page' },
      { $ref: '#/components/parameters/PageSize' },
      expect.objectContaining({ name: 'q', in: 'query' }),
      expect.objectContaining({ name: 'status', in: 'query' }),
    ])
    const schemas = spec().components.schemas
    expect(schemas.InvitationHistoryStatus!.enum).toEqual(invitationHistoryStatusSchema.options)
    expect(schemas.InvitationHistoryItem!.required).toEqual([
      'id',
      'recipient',
      'status',
      'created_at',
      'expires_at',
    ])
    expect(schemas.InvitationHistoryItem).toMatchObject({ additionalProperties: false })
    expect(schemas.InvitationHistoryPage).toMatchObject({
      additionalProperties: false,
      required: ['items', 'pagination'],
    })
    expect(
      invitationHistoryPageSchema.safeParse({
        items: [
          {
            id: 'i',
            recipient: 'member@example.com',
            status: 'accepted',
            created_at: '2026-12-27T12:00:00Z',
            expires_at: '2026-12-28T12:00:00Z',
          },
        ],
        pagination: { page: 1, page_size: 20, total: 1, total_pages: 1 },
      }).success,
    ).toBe(true)
  })
})
