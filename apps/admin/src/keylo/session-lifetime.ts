import type { SessionLifetime } from './session-security-contracts'

const activityTypes = new Set(['click', 'keydown', 'pointerdown'])
export const activityInterval = 30_000

/** 以服务端时间为起点。休眠后的墙钟经过时间也计入期限。 */
export function lifetimeState(lifetime: SessionLifetime, receivedAt: number, now: number) {
  const elapsed = Math.max(0, Math.floor((now - receivedAt) / 1000))
  const current = lifetime.server_time + elapsed
  const remaining = Math.max(
    0,
    Math.min(lifetime.idle_expires_at, lifetime.absolute_expires_at) - current,
  )
  return {
    remaining,
    warning: remaining > 0 && remaining <= 60,
    expired: remaining === 0,
    canContinue:
      current < lifetime.absolute_expires_at &&
      lifetime.idle_expires_at < lifetime.absolute_expires_at,
  }
}

/** 只有真实前台输入可以发起续期。定时器和页面生命周期事件均不满足条件。 */
export function activityAllowed(
  event: {
    isTrusted: boolean
    type: string
    key?: string
    ctrlKey?: boolean
    altKey?: boolean
    metaKey?: boolean
  },
  foreground: boolean,
  now: number,
  lastSent: number,
) {
  const browserShortcut =
    event.type === 'keydown' &&
    (event.ctrlKey ||
      event.altKey ||
      event.metaKey ||
      ['Tab', 'Escape', 'Control', 'Alt', 'Meta', 'Shift'].includes(event.key ?? ''))
  return (
    !browserShortcut &&
    event.isTrusted &&
    foreground &&
    activityTypes.has(event.type) &&
    now - lastSent >= activityInterval
  )
}
