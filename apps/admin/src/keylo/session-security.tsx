import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { m } from '@/paraglide/messages.js'
import { useEffect, useRef, useState } from 'react'

import { KeyloError, keyloClient } from './client'
import { ErrorNotice } from './feedback'
import { logoutSession, reconcileSession } from './session-actions'
import { publishSessionEvent, sessionEventApplies, subscribeSessionEvents } from './session-events'
import { activityAllowed, lifetimeState } from './session-lifetime'
import { useKeylo } from './store'

/** 只在前台可信输入时续期。恢复前台和跨页通知只读取服务端会话。 */
export function useSessionSecurity() {
  const { session, sessionObservedAt, sessionLocked } = useKeylo()
  const [now, setNow] = useState(Date.now)
  const [error, setError] = useState<unknown>()
  const lastSent = useRef(Number.NEGATIVE_INFINITY)
  const pending = useRef(false)
  const id = session?.session_id
  const lifetime = session?.lifetime
  const state =
    lifetime && sessionObservedAt !== undefined
      ? lifetimeState(lifetime, sessionObservedAt, now)
      : undefined

  function check(background = false) {
    setError(undefined)
    void reconcileSession(background).catch(setError)
  }

  function sendActivity(event: Event, continuing = false) {
    const current = useKeylo.getState()
    const session = current.session
    if (
      !session?.session_id ||
      !session.lifetime ||
      current.sessionLocked ||
      current.transitioning ||
      current.sessionObservedAt === undefined ||
      pending.current
    ) {
      return
    }
    const time = Date.now()
    const status = lifetimeState(session.lifetime, current.sessionObservedAt, time)
    if (status.expired) {
      check()
      return
    }
    // 提醒期间只有明确点击继续按钮才可续期。
    if (
      (status.warning && (!continuing || !status.canContinue)) ||
      !activityAllowed(event, document.visibilityState === 'visible', time, lastSent.current)
    ) {
      return
    }
    const sessionId = session.session_id
    if (continuing) {
      setError(undefined)
    }
    lastSent.current = time
    pending.current = true
    void keyloClient
      .sessionActivity(sessionId)
      .then((next) => {
        const latest = useKeylo.getState()
        if (latest.session?.session_id !== sessionId || latest.sessionLocked) {
          return
        }
        latest.updateLifetime(sessionId, next)
        publishSessionEvent('activity', sessionId)
      })
      .catch((failure: unknown) => {
        if (continuing) {
          lastSent.current = Number.NEGATIVE_INFINITY
        }
        if (useKeylo.getState().session?.session_id !== sessionId) {
          return
        }
        if (failure instanceof KeyloError && [401, 403, 409].includes(failure.status)) {
          check()
        } else if (continuing) {
          setError(failure)
        }
      })
      .finally(() => {
        pending.current = false
      })
  }

  useEffect(() => {
    lastSent.current = Number.NEGATIVE_INFINITY
  }, [id])

  useEffect(() => {
    const receive = subscribeSessionEvents((event) => {
      if (sessionEventApplies(event, useKeylo.getState().session?.session_id)) {
        check(event.kind === 'activity')
      }
    })
    let hidden = document.visibilityState !== 'visible'
    function resume() {
      const current = useKeylo.getState()
      if (
        document.visibilityState !== 'visible' ||
        !current.session?.lifetime ||
        current.sessionObservedAt === undefined
      ) {
        return
      }
      if (lifetimeState(current.session.lifetime, current.sessionObservedAt, Date.now()).expired) {
        check()
      } else if (hidden) {
        check(true)
      }
      hidden = false
    }
    function visibility() {
      if (document.visibilityState !== 'visible') {
        hidden = true
      } else {
        resume()
      }
    }
    function activity(event: Event) {
      sendActivity(event)
    }
    for (const type of ['click', 'keydown', 'pointerdown']) {
      window.addEventListener(type, activity)
    }
    document.addEventListener('visibilitychange', visibility)
    window.addEventListener('pageshow', resume)
    window.addEventListener('focus', resume)
    return () => {
      receive()
      for (const type of ['click', 'keydown', 'pointerdown']) {
        window.removeEventListener(type, activity)
      }
      document.removeEventListener('visibilitychange', visibility)
      window.removeEventListener('pageshow', resume)
      window.removeEventListener('focus', resume)
    }
  }, [])

  useEffect(() => {
    if (!lifetime || sessionObservedAt === undefined || !id || sessionLocked) {
      return
    }
    function tick() {
      const time = Date.now()
      setNow(time)
      if (lifetimeState(lifetime!, sessionObservedAt!, time).expired) {
        check()
      }
    }
    const current = lifetimeState(lifetime, sessionObservedAt, Date.now())
    const delay = current.warning ? 1000 : Math.max(0, (current.remaining - 60) * 1000)
    const timer = window.setTimeout(tick, delay)
    return () => window.clearTimeout(timer)
  }, [id, lifetime, sessionObservedAt, now, sessionLocked])

  function exit() {
    setError(undefined)
    void logoutSession().catch(setError)
  }
  return {
    state,
    sessionLocked,
    error,
    check,
    exit,
    continueSession: (event: Event) => sendActivity(event, true),
  }
}

export function SessionSecurityDialog({
  security,
}: {
  security: ReturnType<typeof useSessionSecurity>
}) {
  const { state, error, exit } = security
  return (
    <Dialog open={Boolean(state?.warning)} onOpenChange={() => {}}>
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>{m.keylo_session_expiry_title()}</DialogTitle>
          <DialogDescription>
            {state?.canContinue ? m.keylo_session_expiry_hint() : m.keylo_session_absolute_hint()}
          </DialogDescription>
        </DialogHeader>
        <p className="content-indent tabular-nums" aria-live="off">
          {m.keylo_session_seconds({ seconds: state?.remaining ?? 0 })}
        </p>
        <ErrorNotice error={error} />
        <DialogFooter>
          <Button variant="outline" onClick={exit}>
            {m.keylo_logout()}
          </Button>
          {state?.canContinue && (
            <Button onClick={(event) => security.continueSession(event.nativeEvent)}>
              {m.keylo_session_continue()}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function SessionCheckPage({
  security,
}: {
  security: ReturnType<typeof useSessionSecurity>
}) {
  return (
    <main className="bg-background grid min-h-svh place-content-center gap-3 p-6">
      <p role="status">{m.keylo_session_checking()}</p>
      <ErrorNotice error={security.error} />
      <Button onClick={() => security.check()}>{m.keylo_retry()}</Button>
    </main>
  )
}
