import { expect, it } from 'vitest'

import { sessionEventApplies, sessionEventSchema } from './session-events'

it('旧会话的退出和活动不影响新登录', () => {
  expect(sessionEventApplies({ kind: 'logout', sessionId: 'old' }, 'new')).toBe(false)
  expect(sessionEventApplies({ kind: 'activity', sessionId: 'old' }, 'new')).toBe(false)
  expect(sessionEventApplies({ kind: 'logout', sessionId: 'new' }, 'new')).toBe(true)
  expect(sessionEventApplies({ kind: 'login', sessionId: 'new' }, 'old')).toBe(true)
  expect(
    sessionEventSchema.safeParse({ kind: 'activity', sessionId: 'x', token: 'secret' }).success,
  ).toBe(false)
})
