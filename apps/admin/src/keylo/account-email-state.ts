import { m } from '@/paraglide/messages.js'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useRef, useState } from 'react'

import { type AccountEmail, type AccountEmailRequest } from './account-email-contracts'
import { type EmailIntent } from './account-email-form'
import { keyloClient } from './client'
import { useFeedback } from './feedback'
import { useKeylo } from './store'

/** 查询绑定账号和会话范围。写入返回后仅更新仍属于该会话的缓存。 */
export function useAccountEmail(userId: string, version: number) {
  const [intent, setIntent] = useState<EmailIntent>()
  const [notice, setNotice] = useState('')
  const pendingWrite = useRef(false)
  const feedback = useFeedback()
  const cache = useQueryClient()
  const queryKey = ['keylo', 'account-email', userId, version] as const
  const options = {
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    gcTime: 0,
  } as const
  const emailQuery = useQuery({
    ...options,
    queryKey,
    queryFn: ({ signal }) => keyloClient.getAccountEmail(signal),
  })
  const factorQuery = useQuery({
    ...options,
    queryKey: ['keylo', 'account-email-totp', userId, version],
    queryFn: ({ signal }) => keyloClient.getAccountTotp(signal),
  })

  function write(action: () => Promise<AccountEmail | void>, message: string) {
    if (pendingWrite.current || feedback.busy || feedback.seconds) {
      return
    }
    pendingWrite.current = true
    setNotice('')
    void feedback.run(async () => {
      try {
        const state = await action()
        const current = useKeylo.getState()
        if (current.scopeVersion !== version || current.session?.user.id !== userId) {
          return
        }
        if (state) {
          cache.setQueryData(queryKey, state)
        } else {
          await emailQuery.refetch()
        }
        setIntent(undefined)
        setNotice(message)
      } finally {
        pendingWrite.current = false
      }
    })
  }

  function submit(input: AccountEmailRequest) {
    const pending = emailQuery.data?.pending
    if (intent === 'resend' && pending) {
      write(
        () =>
          keyloClient.resendAccountEmail(pending.id, {
            password: input.password,
            ...(input.code ? { code: input.code } : {}),
          }),
        m.keylo_email_sent(),
      )
    } else if (intent === 'request') {
      write(() => keyloClient.requestAccountEmail(input), m.keylo_email_sent())
    }
  }

  function open(next?: EmailIntent) {
    setIntent(next)
    feedback.clear()
    setNotice('')
  }

  function cancel(id: string) {
    write(() => keyloClient.cancelAccountEmail(id), m.keylo_email_cancelled())
  }

  function retry() {
    void emailQuery.refetch()
    void factorQuery.refetch()
  }

  return { emailQuery, factorQuery, feedback, intent, notice, open, submit, cancel, retry }
}
