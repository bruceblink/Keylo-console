import { Button } from '@/components/ui/button'
import { formatDateTime } from '@/lib/format-date'
import { m } from '@/paraglide/messages.js'
import { useEffect, useState } from 'react'

import { keyloClient } from './client'
import { ErrorNotice } from './feedback'

type Events = Awaited<ReturnType<typeof keyloClient.getAccountTotpNotifications>>['events']

function eventLabel(type: Events[number]['type']) {
  switch (type) {
    case 'totp_enabled':
      return m.keylo_totp_event_enabled()
    case 'totp_disabled':
      return m.keylo_totp_event_disabled()
    case 'totp_rebound':
      return m.keylo_totp_event_rebound()
    case 'recovery_codes_replaced':
      return m.keylo_totp_event_replaced()
  }
}

export function AccountTotpNotifications() {
  const [open, setOpen] = useState(false)
  const [events, setEvents] = useState<Events>()
  const [error, setError] = useState<unknown>()
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (!open) {
      return
    }
    const controller = new AbortController()
    void keyloClient.getAccountTotpNotifications(controller.signal).then(
      (result) => {
        if (!controller.signal.aborted) {
          setEvents(result.events)
        }
      },
      (failure) => {
        if (!controller.signal.aborted) {
          setError(failure)
        }
      },
    )
    return () => controller.abort()
  }, [open, attempt])
  return (
    <div className="grid gap-2">
      <Button
        type="button"
        variant="outline"
        className="justify-self-start"
        aria-expanded={open}
        onClick={() => {
          setOpen(!open)
          setEvents(undefined)
          setError(undefined)
        }}
      >
        {m.keylo_totp_notifications()}
      </Button>
      {open && (
        <div className="content-indent grid min-w-0 gap-2">
          <ErrorNotice error={error} />
          {error ? (
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setError(undefined)
                setAttempt(attempt + 1)
              }}
            >
              {m.keylo_retry()}
            </Button>
          ) : !events ? (
            <p role="status">{m.keylo_loading()}</p>
          ) : events.length === 0 ? (
            <p role="status">{m.keylo_totp_notifications_empty()}</p>
          ) : (
            <ul className="grid gap-1 text-sm">
              {events.map((event, index) => (
                <li key={index}>
                  {eventLabel(event.type)} ·{' '}
                  <time dateTime={event.created_at}>{formatDateTime(event.created_at)}</time>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}
