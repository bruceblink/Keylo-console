import { useRef, useState } from 'react'

import type { useBusinessWrite } from './business-write'
import { keyloClient } from './client'
import { useFeedback } from './feedback'
import { useOrgAccess } from './org-access'
import { profileUpdateSchema, type PersonalProfile } from './profile-contracts'

export type ProfileWriter = ReturnType<typeof useBusinessWrite>
export type ProfileVersion = { data: PersonalProfile; etag: string }
export type ProfileIntent = 'edit' | 'reset'

function normalizeName(value: string) {
  if (/[\p{Cc}\p{Cs}]/u.test(value)) {
    return value
  }
  return value.replace(/^\p{White_Space}+|\p{White_Space}+$/gu, '')
}

/** 冲突后只读取最新资料并回填，用户须重新确认。 */
export function useProfileEditor(
  initial: ProfileVersion,
  intent: ProfileIntent,
  userId: string,
  writer: ProfileWriter,
  onSaved: () => void,
) {
  const [version, setVersion] = useState(initial)
  const [name, setName] = useState(initial.data.display_name ?? '')
  const [invalid, setInvalid] = useState(false)
  const [stale, setStale] = useState(false)
  const [reloaded, setReloaded] = useState(false)
  const [readError, setReadError] = useState<unknown>()
  const reload = useFeedback()
  const { handleError } = useOrgAccess()
  const input = useRef<HTMLInputElement>(null)
  const achieved = intent === 'reset' && version.data.display_name === null

  function recheck() {
    void reload.run(async () => {
      try {
        const latest = await keyloClient.getMyProfile(userId)
        setVersion(latest)
        setName(latest.data.display_name ?? '')
        setInvalid(false)
        setStale(false)
        setReloaded(true)
        setReadError(undefined)
        writer.clear()
      } catch (error) {
        setReadError(error)
        await handleError(error)
        throw error
      }
    })
  }

  function submit() {
    if (stale || achieved || readError || writer.blocked || writer.feedback.busy || reload.busy) {
      return
    }
    const value = intent === 'reset' ? null : normalizeName(name)
    const parsed = profileUpdateSchema.safeParse({ display_name: value })
    setInvalid(!parsed.success)
    if (!parsed.success) {
      input.current?.focus()
      return
    }
    if (value === version.data.display_name) {
      return
    }
    writer.submit(
      (operation, proof) =>
        keyloClient.replaceMyProfile(userId, parsed.data, version.etag, operation, proof),
      { onSuccess: onSaved, onConflict: async () => setStale(true), onVerification: () => {} },
    )
  }

  function changeName(value: string) {
    setName(value)
    setInvalid(false)
  }
  return {
    version,
    name,
    invalid,
    stale,
    reloaded,
    readError,
    reload,
    input,
    achieved,
    changeName,
    recheck,
    submit,
  }
}
