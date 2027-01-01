import { Button } from '@/components/ui/button'
import { m } from '@/paraglide/messages.js'
import { useEffect, useState } from 'react'

import { KeyloError, keyloClient } from './client'
import { ErrorNotice, Field } from './feedback'
import { scopedProtectedWrite, useOperationScope } from './member-write'
import { createOperationId } from './operation'
import { sessionPolicyInputSchema, type SessionPolicy } from './session-security-contracts'
import { useKeylo } from './store'

type PolicyVersion = { data: SessionPolicy; etag: string }
type PolicyFields = Record<
  'admin_idle_minutes' | 'admin_absolute_minutes' | 'user_idle_minutes' | 'user_absolute_minutes',
  string
>

function fieldsFrom(policy: SessionPolicy): PolicyFields {
  return {
    admin_idle_minutes: String(policy.admin_idle_minutes),
    admin_absolute_minutes: String(policy.admin_absolute_minutes),
    user_idle_minutes: String(policy.user_idle_minutes),
    user_absolute_minutes: String(policy.user_absolute_minutes),
  }
}

function parseFields(fields: PolicyFields) {
  return sessionPolicyInputSchema.safeParse({
    admin_idle_minutes: Number(fields.admin_idle_minutes),
    admin_absolute_minutes: Number(fields.admin_absolute_minutes),
    user_idle_minutes: Number(fields.user_idle_minutes),
    user_absolute_minutes: Number(fields.user_absolute_minutes),
  })
}

/** 仅具名平台管理员可查看。服务端仍逐次验证权限与版本。 */
export function SessionPolicySection() {
  const session = useKeylo((state) => state.session)
  const [open, setOpen] = useState(false)
  const allowed = Boolean(
    session?.is_platform_admin && session.platform_permissions.includes('platform.parameters.read'),
  )
  const writable = Boolean(
    allowed && session?.platform_permissions.includes('platform.parameters.write'),
  )
  if (!allowed) {
    return null
  }
  return (
    <section className="border-border grid gap-3 rounded-lg border p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold tracking-tight">{m.keylo_session_policy()}</h2>
        <Button variant="outline" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? m.common_close() : m.business_details()}
        </Button>
      </div>
      {open && (
        <div className="content-indent">
          <SessionPolicyEditor writable={writable} />
        </div>
      )}
    </section>
  )
}

function SessionPolicyEditor({ writable }: { writable: boolean }) {
  const begin = useOperationScope()
  const [current, setCurrent] = useState<PolicyVersion>()
  const [latest, setLatest] = useState<PolicyVersion>()
  const [fields, setFields] = useState<PolicyFields>()
  const [error, setError] = useState<unknown>()
  const [busy, setBusy] = useState(false)
  const [invalid, setInvalid] = useState(false)
  const [saved, setSaved] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    void keyloClient
      .sessionPolicy(controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) {
          setCurrent(value)
          setFields(fieldsFrom(value.data))
          setError(undefined)
        }
      })
      .catch((failure: unknown) => {
        if (!controller.signal.aborted) {
          setError(failure)
        }
      })
    return () => controller.abort()
  }, [attempt])

  async function save() {
    if (!fields || !current || !writable || busy || latest) {
      return
    }
    const parsed = parseFields(fields)
    setInvalid(!parsed.success)
    if (!parsed.success) {
      return
    }
    setBusy(true)
    setError(undefined)
    setSaved(false)
    const operation = createOperationId()
    const scope = begin()
    try {
      const result = await scopedProtectedWrite(
        scope,
        (proof) =>
          keyloClient.updateSessionPolicy(
            parsed.data,
            current.etag,
            operation,
            proof,
            scope.signal,
          ),
        () => {},
      )
      setCurrent(result)
      setFields(fieldsFrom(result.data))
      setSaved(true)
    } catch (failure) {
      if (scope.signal.aborted) {
        return
      }
      setError(failure)
      if (
        !(failure instanceof KeyloError) ||
        (failure.status === 0 &&
          ['timeout', 'network_error', 'invalid_response'].includes(failure.code)) ||
        failure.status >= 500 ||
        failure.status === 412 ||
        failure.status === 409
      ) {
        // 结果未知或版本冲突时，必须先读取并核对最新版本。
        try {
          const next = await keyloClient.sessionPolicy(scope.signal)
          scope.check()
          setLatest(next)
        } catch (readError) {
          if (scope.signal.reason !== undefined) {
            return
          }
          setCurrent(undefined)
          setError(readError)
        }
      }
    } finally {
      scope.end()
      setBusy(false)
    }
  }

  const labels: Record<keyof PolicyFields, string> = {
    admin_idle_minutes: m.keylo_session_policy_admin_idle(),
    admin_absolute_minutes: m.keylo_session_policy_admin_absolute(),
    user_idle_minutes: m.keylo_session_policy_user_idle(),
    user_absolute_minutes: m.keylo_session_policy_user_absolute(),
  }
  const changed = Boolean(
    fields &&
    current &&
    (Object.keys(labels) as (keyof PolicyFields)[]).some(
      (key) => Number(fields[key]) !== current.data[key],
    ),
  )
  return (
    <form
      className="grid gap-3"
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        void save()
      }}
    >
      <p className="text-muted-foreground text-sm">{m.keylo_session_policy_hint()}</p>
      <p className="text-muted-foreground text-sm">{m.keylo_session_policy_range()}</p>
      <ErrorNotice error={error} />
      {!current && Boolean(error) && (
        <Button type="button" variant="outline" onClick={() => setAttempt(attempt + 1)}>
          {m.keylo_retry()}
        </Button>
      )}
      {fields && current && (
        <div className="grid gap-3 sm:grid-cols-2">
          {(Object.keys(labels) as (keyof PolicyFields)[]).map((key) => (
            <Field
              key={key}
              name={key}
              label={labels[key]}
              type="number"
              min={key.includes('idle') ? 5 : 15}
              max={key.includes('idle') ? 120 : 1440}
              step={1}
              disabled={!writable || busy || Boolean(latest)}
              value={fields[key]}
              onChange={(event) => {
                setFields({ ...fields, [key]: event.target.value })
                setSaved(false)
                setInvalid(false)
              }}
            />
          ))}
        </div>
      )}
      {invalid && <p role="alert">{m.keylo_session_policy_invalid()}</p>}
      {saved && <p role="status">{m.keylo_session_policy_saved()}</p>}
      {latest && (
        <div className="grid gap-2">
          <p role="alert">{m.keylo_session_policy_latest()}</p>
          {(Object.keys(labels) as (keyof PolicyFields)[]).map((key) => (
            <p key={key} className="text-sm">
              {labels[key]} · {latest.data[key]}
            </p>
          ))}
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setCurrent(latest)
              setLatest(undefined)
              setError(undefined)
            }}
          >
            {m.keylo_session_policy_accept()}
          </Button>
        </div>
      )}
      {writable && current && (
        <div className="flex justify-end">
          <Button type="submit" disabled={busy || Boolean(latest) || !changed}>
            {m.business_save()}
          </Button>
        </div>
      )}
    </form>
  )
}
