import { describe, expect, it } from 'vitest'

import { activityAllowed, lifetimeState } from './session-lifetime'

const lifetime = { server_time: 1000, idle_expires_at: 1120, absolute_expires_at: 1300 }

describe('会话时限', () => {
  it('按服务端时间计算提醒和绝对期限', () => {
    expect(lifetimeState(lifetime, 10_000, 69_000)).toEqual({
      remaining: 61,
      warning: false,
      expired: false,
      canContinue: true,
    })
    expect(lifetimeState(lifetime, 10_000, 70_000)).toEqual({
      remaining: 60,
      warning: true,
      expired: false,
      canContinue: true,
    })
    expect(lifetimeState(lifetime, 10_000, 130_000).expired).toBe(true)
    expect(lifetimeState({ ...lifetime, idle_expires_at: 1400 }, 10_000, 310_000)).toMatchObject({
      expired: true,
      canContinue: false,
    })
  })

  it('仅允许前台可信输入，且限制请求频率', () => {
    const event = { isTrusted: true, type: 'click' }
    expect(activityAllowed(event, true, 30_000, 0)).toBe(true)
    expect(activityAllowed(event, true, 29_999, 0)).toBe(false)
    expect(activityAllowed(event, false, 30_000, 0)).toBe(false)
    expect(activityAllowed({ ...event, isTrusted: false }, true, 30_000, 0)).toBe(false)
    for (const type of ['focus', 'visibilitychange', 'storage', 'timer', 'mousemove']) {
      expect(activityAllowed({ ...event, type }, true, 30_000, 0)).toBe(false)
    }
    expect(
      activityAllowed({ ...event, type: 'keydown', key: 'Tab', ctrlKey: true }, true, 30_000, 0),
    ).toBe(false)
    expect(activityAllowed({ ...event, type: 'keydown', key: 'Control' }, true, 30_000, 0)).toBe(
      false,
    )
  })
})
