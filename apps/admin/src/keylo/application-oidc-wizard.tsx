import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { m } from '@/paraglide/messages.js'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { createOidcActions } from './application-oidc-actions'
import {
  oidcClientCreate,
  oidcClientType,
  oidcClientUpdate,
  type ApplicationOidcClient,
} from './application-oidc-contracts'
import { BusinessWriteNotice, useBusinessWrite } from './business-write'
import { keyloClient } from './client'
import { ErrorNotice, useRetrySeconds } from './feedback'
import { organizationKey, readOrganization } from './member-queries'
import { useOrgAccess } from './org-access'
import { useKeylo } from './store'

type Version = Awaited<ReturnType<typeof keyloClient.getApplicationOidc>>

function OidcForm({
  client,
  disabled,
  onSave,
}: {
  client: ApplicationOidcClient | null
  disabled: boolean
  onSave: (input: {
    client_id: string
    client_type: 'public' | 'confidential'
    redirect_uris: string[]
    scopes: ('openid' | 'profile' | 'email')[]
    active: boolean
  }) => void
}) {
  const [id, setId] = useState(client?.client_id ?? '')
  const [type, setType] = useState<'public' | 'confidential'>(client?.client_type ?? 'confidential')
  const [redirects, setRedirects] = useState(client?.redirect_uris.join('\n') ?? '')
  const [scopes, setScopes] = useState<('openid' | 'profile' | 'email')[]>(
    client?.scopes ?? ['openid', 'profile', 'email'],
  )
  const [active, setActive] = useState(client?.active ?? true)
  const [invalid, setInvalid] = useState(false)
  function submit() {
    const input = {
      client_id: id,
      client_type: type,
      redirect_uris: redirects
        .split('\n')
        .map((v) => v.trim())
        .filter(Boolean),
      scopes,
      active,
    }
    const valid = client
      ? oidcClientUpdate.safeParse({ redirect_uris: input.redirect_uris, scopes, active }).success
      : oidcClientCreate.safeParse({
          client_id: id,
          client_type: type,
          redirect_uris: input.redirect_uris,
          scopes,
        }).success
    setInvalid(!valid)
    if (valid) {
      onSave(input)
    }
  }
  return (
    <form
      className="content-indent grid gap-3"
      onSubmit={(event) => {
        event.preventDefault()
        submit()
      }}
    >
      <fieldset className="grid gap-3" disabled={disabled}>
        <label className="grid gap-1">
          {m.keylo_oidc_client_id()}
          <Input
            value={id}
            disabled={Boolean(client)}
            onChange={(event) => setId(event.target.value)}
          />
        </label>
        <label className="grid gap-1">
          {m.keylo_oidc_client_type()}
          <select
            className="border-input bg-background rounded-md border p-2"
            value={type}
            disabled={Boolean(client)}
            onChange={(event) => setType(oidcClientType.parse(event.target.value))}
          >
            <option value="confidential">{m.keylo_oidc_confidential()}</option>
            <option value="public">{m.keylo_oidc_public()}</option>
          </select>
        </label>
        <label className="grid gap-1">
          {m.keylo_oidc_redirects()}
          <Textarea value={redirects} onChange={(event) => setRedirects(event.target.value)} />
        </label>
        <p className="text-muted-foreground text-sm">{m.keylo_oidc_redirect_hint()}</p>
        <fieldset className="flex flex-wrap gap-3">
          <legend>{m.keylo_oidc_scopes()}</legend>
          {(['openid', 'profile', 'email'] as const).map((scope) => (
            <label key={scope} className="flex items-center gap-1">
              <input
                type="checkbox"
                checked={scopes.includes(scope)}
                disabled={scope === 'openid'}
                onChange={(event) =>
                  setScopes((current) =>
                    event.target.checked ? [...current, scope] : current.filter((s) => s !== scope),
                  )
                }
              />
              {scope}
            </label>
          ))}
        </fieldset>
        {client && (
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={active}
              onChange={(event) => setActive(event.target.checked)}
            />
            {m.keylo_oidc_active()}
          </label>
        )}
        {invalid && (
          <p role="alert" className="text-destructive">
            {m.keylo_oidc_invalid()}
          </p>
        )}
        <Button type="submit">{client ? m.keylo_oidc_save() : m.keylo_oidc_create()}</Button>
      </fieldset>
    </form>
  )
}

function OidcInstructions() {
  return (
    <section className="grid gap-2 text-sm">
      <h3 className="text-base font-semibold">{m.keylo_oidc_steps()}</h3>
      <ol className="list-decimal space-y-1 ps-5">
        <li>{m.keylo_oidc_step_register()}</li>
        <li>{m.keylo_oidc_step_configure()}</li>
        <li>{m.keylo_oidc_step_verify()}</li>
      </ol>
    </section>
  )
}

/** 向导仅在打开期间保存一次性密钥。回执恢复不返回密钥。 */
function useOidcWizard(organizationId: string, applicationId: string) {
  const { can, handleError } = useOrgAccess()
  const queries = useQueryClient()
  const version = useKeylo((state) => state.scopeVersion)
  const [secret, setSecret] = useState<string>()
  const [lost, setLost] = useState(false)
  const [rotate, setRotate] = useState(false)
  const [stale, setStale] = useState(false)
  const [latest, setLatest] = useState<Version>()
  const [confirmed, setConfirmed] = useState<Version>()
  const queryKey = [...organizationKey(organizationId), 'application-oidc', applicationId, version]
  const query = useQuery({
    queryKey,
    queryFn: async ({ signal }) => {
      // StrictMode 重新订阅时，取消尚未发出的请求。
      await Promise.resolve()
      signal.throwIfAborted()
      return readOrganization(
        () => keyloClient.getApplicationOidc(organizationId, applicationId, signal),
        handleError,
      )
    },
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  })
  function recovered() {
    setRotate(false)
    void query.refetch()
  }
  function secretRecovered() {
    setLost(true)
    recovered()
  }
  const scope = { type: 'organization', organizationId } as const
  const confidential = useBusinessWrite(scope, 'oidc-create-confidential', secretRecovered)
  const publicClient = useBusinessWrite(scope, 'oidc-create-public', recovered)
  const update = useBusinessWrite(scope, 'oidc-update', recovered)
  const rotation = useBusinessWrite(scope, 'oidc-rotate', secretRecovered)
  const writers = [confidential, publicClient, update, rotation]
  const current = confirmed ?? query.data
  const busy = query.isFetching || writers.some((writer) => writer.blocked || writer.feedback.busy)
  function cacheResult(result: { client: ApplicationOidcClient; etag: string }) {
    // 缓存只保存公开配置，绝不保存一次性密钥。
    queries.setQueryData(queryKey, { client: result.client, etag: result.etag })
  }
  async function conflict() {
    setStale(true)
    setLatest(undefined)
    const result = await query.refetch()
    if (result.data && !result.isError) {
      setLatest(result.data)
    }
  }
  function success() {
    setStale(false)
    setConfirmed(undefined)
    setRotate(false)
    void query.refetch()
  }
  const actions = createOidcActions({
    organizationId,
    applicationId,
    current,
    stale,
    busy,
    confidential,
    publicClient,
    update,
    rotation,
    cacheResult,
    success,
    conflict,
    setSecret,
    setLost,
  })
  return {
    query,
    writers,
    busy,
    current,
    secret,
    clearSecret: () => setSecret(undefined),
    lost,
    rotate,
    setRotate,
    stale,
    latest,
    confirm: () => {
      setConfirmed(latest)
      setStale(false)
    },
    conflict,
    ...actions,
    canWrite: can('organization.oidc_clients.write'),
  }
}

export function ApplicationOidcWizard({
  organizationId,
  applicationId,
  onClose,
}: {
  organizationId: string
  applicationId: string
  onClose: () => void
}) {
  const wizard = useOidcWizard(organizationId, applicationId)
  const { query, writers, current, secret, stale, latest } = wizard
  const seconds = useRetrySeconds(query.error, query.errorUpdatedAt)
  const disabled = !wizard.canWrite || wizard.busy || stale || query.isError
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) {
          onClose()
        }
      }}
    >
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{m.keylo_oidc_wizard()}</DialogTitle>
          <DialogDescription>{m.keylo_oidc_description()}</DialogDescription>
        </DialogHeader>
        {writers.map((writer) => (
          <BusinessWriteNotice key={writer.resource} writer={writer} />
        ))}
        {query.isPending && <p role="status">{m.keylo_loading()}</p>}
        <ErrorNotice error={query.error} seconds={seconds} />
        {query.isError && (
          <Button
            variant="outline"
            disabled={Boolean(seconds)}
            onClick={() => void query.refetch()}
          >
            {m.keylo_retry()}
          </Button>
        )}
        {secret ? (
          <section className="grid gap-2">
            <p role="alert">{m.keylo_oidc_secret_warning()}</p>
            <code className="bg-muted rounded p-2 break-all">{secret}</code>
            <Button onClick={wizard.clearSecret}>{m.keylo_oidc_secret_saved()}</Button>
          </section>
        ) : (
          current && (
            <>
              {wizard.lost && <p role="alert">{m.keylo_oidc_secret_lost()}</p>}
              {stale && (
                <section className="grid gap-2">
                  <p role="alert">{m.keylo_oidc_conflict()}</p>
                  {latest?.client && (
                    <p className="break-all">
                      {latest.client.client_id} · {latest.client.redirect_uris.join(', ')}
                    </p>
                  )}
                  {latest ? (
                    <Button onClick={wizard.confirm}>{m.keylo_oidc_confirm_version()}</Button>
                  ) : (
                    <Button variant="outline" onClick={() => void wizard.conflict()}>
                      {m.keylo_retry()}
                    </Button>
                  )}
                </section>
              )}
              <OidcForm client={current.client} disabled={disabled} onSave={wizard.submit} />
              {current.client?.client_type === 'confidential' &&
                wizard.canWrite &&
                (wizard.rotate ? (
                  <section className="grid gap-2">
                    <p role="alert">{m.keylo_oidc_rotate_warning()}</p>
                    <Button disabled={disabled} onClick={wizard.rotateSecret}>
                      {m.keylo_oidc_rotate_confirm()}
                    </Button>
                    <Button variant="outline" onClick={() => wizard.setRotate(false)}>
                      {m.common_cancel()}
                    </Button>
                  </section>
                ) : (
                  <Button
                    variant="outline"
                    disabled={disabled}
                    onClick={() => wizard.setRotate(true)}
                  >
                    {m.keylo_oidc_rotate()}
                  </Button>
                ))}
            </>
          )
        )}
        <OidcInstructions />
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {m.common_close()}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
