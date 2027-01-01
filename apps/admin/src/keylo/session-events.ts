import { z } from 'zod'

export const sessionEventSchema = z.strictObject({
  kind: z.enum(['login', 'logout', 'activity', 'expired']),
  sessionId: z.string().min(1).max(128),
})
export type SessionEvent = z.infer<typeof sessionEventSchema>

const storageKey = 'keylo:session-event'

/** 登录可替换当前会话。其他事件仅适用于同一次登录。 */
export function sessionEventApplies(event: SessionEvent, currentId?: string) {
  return event.kind === 'login' ? event.sessionId !== currentId : event.sessionId === currentId
}

/** 仅广播非凭据的会话标识。接收方只核对服务端，不转发事件。 */
export function publishSessionEvent(kind: SessionEvent['kind'], sessionId?: string) {
  if (!sessionId) {
    return false
  }
  try {
    localStorage.setItem(storageKey, JSON.stringify({ kind, sessionId }))
    localStorage.removeItem(storageKey)
    return true
  } catch {
    // 存储不可用时，本标签页仍独立执行时限检查。
    return false
  }
}

function parseEvent(value: string) {
  try {
    const parsed = sessionEventSchema.safeParse(JSON.parse(value))
    return parsed.success ? parsed.data : undefined
  } catch {
    return undefined
  }
}

export function subscribeSessionEvents(receive: (event: SessionEvent) => void) {
  function handle(event: StorageEvent) {
    if (event.key !== storageKey || !event.newValue || event.storageArea !== localStorage) {
      return
    }
    const parsed = parseEvent(event.newValue)
    if (parsed) {
      receive(parsed)
    }
  }
  window.addEventListener('storage', handle)
  return () => window.removeEventListener('storage', handle)
}
