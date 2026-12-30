import { expect, it } from 'vitest'

import { auditPageSchema } from './contracts'

const event = {
  id: 'event-1',
  organization_id: 'org-1',
  actor_id: 'actor-1',
  action: 'role.replace',
  target_type: 'role',
  target_id: 'role-1',
  result: 'success',
  occurred_at: '2026-12-26T12:00:00Z',
  request_id: 'request-1',
  operation_id: 'operation-1234567890',
}

function page(items: unknown[]) {
  return { items, pagination: { page: 1, page_size: 20, total: items.length, total_pages: 1 } }
}

it('组织审计接受可选的角色权限快照和历史权限名', () => {
  const changed = {
    ...event,
    role_definition_change: {
      before: ['organization.parameters.read', 'historical.permission'],
      after: [],
    },
  }
  expect(auditPageSchema.parse(page([changed, event]))).toEqual(page([changed, event]))
})

it('拒绝格式错误的权限快照，成员角色快照仍独立解析', () => {
  const member = {
    ...event,
    action: 'member.roles.replace',
    role_change: {
      before: ['role-1'],
      after: ['role-2'],
    },
  }
  expect(auditPageSchema.parse(page([member]))).toEqual(page([member]))
  for (const change of [
    { before: [] },
    { before: [1], after: [] },
    { before: [], after: [], extra: true },
  ]) {
    expect(
      auditPageSchema.safeParse(page([{ ...event, role_definition_change: change }])).success,
    ).toBe(false)
  }
})
